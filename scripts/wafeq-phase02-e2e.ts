import "./lib/user-pool";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHmac, createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";
const URL = process.env.SUPABASE_URL!;
assertTestUrl(URL);
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const pub = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const tr = new TestRun(admin, "wafeq-phase02-e2e");
let pass = 0,
  fail = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(detail));
  if (ok) {
    pass++;
  } else {
    fail++;
  }
};
const fingerprint = () =>
  execSync("bun scripts/fin-sha-fingerprints.ts live", { encoding: "utf8" });
async function user(prefix: string) {
  const email = `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 6)}@rikaz.test`,
    password = `Wf-${crypto.randomUUID()}`;
  const u = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "اختبار وافق" },
  });
  if (u.error) throw u.error;
  const c = createClient(process.env.VITE_SUPABASE_URL!, pub, {
    auth: { persistSession: false },
  });
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  tr.addUser(u.data.user!.id);
  return { id: u.data.user!.id, c };
}
async function org(c: SupabaseClient, name: string) {
  const r = await c.rpc("create_organization", {
    _org_name: name,
    _school_name: "مدرسة وافق الأولى",
  });
  if (r.error) throw r.error;
  const id = r.data as string;
  const school = (await admin.from("schools").select("id").eq("org_id", id).single()).data!
    .id as string;
  tr.addSchool(school);
  return { id, school };
}
const before = fingerprint();
let o1 = "",
  o2 = "",
  c1 = "",
  c2 = "";
try {
  const owner = await user("wf-owner"),
    other = await user("wf-other"),
    staff = await user("wf-staff");
  const a = await org(owner.c, "اختبار وافق الأول"),
    b = await org(other.c, "اختبار وافق الثاني");
  o1 = a.id;
  o2 = b.id;
  await admin.from("memberships").insert({
    org_id: o1,
    user_id: staff.id,
    school_id: a.school,
    role: "teacher",
    is_active: true,
  });
  c1 = (
    await admin.rpc("_wf_connection_save", {
      _actor: owner.id,
      _org: o1,
      _id: null,
      _p: { name: "Demo API", environment: "demo", auth_method: "api_key" },
      _api_key: "synthetic-api-key",
      _webhook_secret: `whsec_${Buffer.from("synthetic-webhook-key").toString("base64")}`,
    })
  ).data as string;
  check("01 API connection saved", !!c1);
  const cipher = await admin
    .from("wf_connections")
    .select("api_key_cipher,webhook_cipher")
    .eq("id", c1)
    .single();
  check(
    "02 credentials encrypted at rest",
    JSON.stringify(cipher.data).includes("secret-key") === false &&
      !!cipher.data?.api_key_cipher &&
      !!cipher.data?.webhook_cipher,
  );
  const decrypted = await admin.rpc("_wf_secret", { _connection: c1 });
  check(
    "03 service-only decrypt recovers exact credentials",
    decrypted.data?.api_key === "synthetic-api-key" &&
      String(decrypted.data?.webhook_secret).startsWith("whsec_"),
  );
  const overview = await owner.c.rpc("wf_overview", { _org: o1 });
  check(
    "04 owner overview has no secret or ciphertext",
    !overview.error &&
      !JSON.stringify(overview.data).includes("synthetic") &&
      !JSON.stringify(overview.data).includes("cipher"),
  );
  check(
    "05 other group owner cannot read first group",
    !!(await other.c.rpc("wf_overview", { _org: o1 })).error,
  );
  check(
    "06 anonymous direct table read denied",
    !!(
      await createClient(process.env.VITE_SUPABASE_URL!, pub, {
        auth: { persistSession: false },
      })
        .from("wf_connections")
        .select("*")
        .limit(1)
    ).error,
  );
  check(
    "07 connected requires verified organization",
    !!(
      await admin.rpc("_wf_record_test", {
        _actor: owner.id,
        _connection: c1,
        _revision: 1,
        _ok: true,
        _state: "connected",
        _error: null,
        _organization: {},
      })
    ).error,
  );
  await admin.rpc("_wf_record_test", {
    _actor: owner.id,
    _connection: c1,
    _revision: 1,
    _ok: true,
    _state: "connected",
    _error: null,
    _organization: { id: "demo-org-1", name: "Demo One" },
  });
  check(
    "08 verified organization connects",
    (
      await admin
        .from("wf_connections")
        .select("status,wafeq_organization_id")
        .eq("id", c1)
        .single()
    ).data?.status === "connected",
  );
  c2 = (
    await admin.rpc("_wf_connection_save", {
      _actor: other.id,
      _org: o2,
      _id: null,
      _p: {
        name: "Demo OAuth",
        environment: "demo",
        auth_method: "oauth",
        oauth_client_id: "demo-client",
      },
      _client_secret: "synthetic-client-secret",
    })
  ).data as string;
  check("09 OAuth client saved", !!c2);
  await admin.rpc("_wf_record_test", {
    _actor: other.id,
    _connection: c2,
    _revision: 1,
    _ok: true,
    _state: "connected",
    _error: null,
    _organization: { id: "demo-org-1" },
  });
  const duplicateOrg = await admin
    .from("wf_connections")
    .select("status,wafeq_organization_id")
    .eq("id", c2)
    .single();
  check(
    "10 one Wafeq org cannot bind two Rikaz groups",
    duplicateOrg.data?.status === "invalid" && duplicateOrg.data?.wafeq_organization_id === null,
  );
  const sync = await admin.rpc("_wf_reference_sync", {
    _actor: owner.id,
    _connection: c1,
    _resource: "branches",
    _rows: [{ id: "branch-1", name: { en: "One" } }],
    _checkpoint: new Date().toISOString(),
  });
  await admin.rpc("_wf_reference_sync", {
    _actor: owner.id,
    _connection: c1,
    _resource: "cost_centers",
    _rows: [{ id: "cost-1", name_en: "One" }],
    _checkpoint: new Date().toISOString(),
  });
  await admin.rpc("_wf_reference_sync", {
    _actor: owner.id,
    _connection: c1,
    _resource: "accounts",
    _rows: [{ id: "account-1", name_en: "Cash" }],
    _checkpoint: new Date().toISOString(),
  });
  await admin.rpc("_wf_reference_sync", {
    _actor: owner.id,
    _connection: c1,
    _resource: "tax_rates",
    _rows: [{ id: "tax-1", rate: 15 }],
    _checkpoint: new Date().toISOString(),
  });
  check("11 read-only reference sync persists official IDs", sync.data === 1);
  const link = await owner.c.rpc("wf_school_link_save", {
    _org: o1,
    _id: null,
    _p: {
      connection_id: c1,
      school_id: a.school,
      branch_id: "branch-1",
      cost_center_id: "cost-1",
      approved: false,
    },
  });
  check("12 school mapping saved unapproved", !link.error);
  check(
    "13 conflicting school mapping refused",
    !!(
      await owner.c.rpc("wf_school_link_save", {
        _org: o1,
        _id: null,
        _p: { connection_id: c1, school_id: a.school, branch_id: "branch-1" },
      })
    ).error,
  );
  check(
    "14 external account mapping refused",
    !!(
      await owner.c.rpc("wf_mapping_save", {
        _org: o1,
        _id: null,
        _p: {
          connection_id: c1,
          category: "payment",
          key: "cash",
          value: { account_id: "other" },
        },
      })
    ).error,
  );
  check(
    "15 secret mapping refused",
    !!(
      await owner.c.rpc("wf_mapping_save", {
        _org: o1,
        _id: null,
        _p: {
          connection_id: c1,
          category: "policy",
          key: "D01",
          value: { api_key: "no" },
        },
      })
    ).error,
  );
  const mapping = await owner.c.rpc("wf_mapping_save", {
    _org: o1,
    _id: null,
    _p: {
      connection_id: c1,
      category: "payment",
      key: "cash",
      value: { account_id: "account-1" },
      approved: true,
    },
  });
  check("16 valid account mapping saved", !mapping.error);
  const ready = await owner.c.rpc("wf_readiness", {
    _org: o1,
    _connection: c1,
  });
  check(
    "17 all D01–D23 remain unapproved by default",
    ready.data?.missing_policies?.length === 23 && ready.data?.complete === false,
  );
  check("18 worker hard-disabled", (await admin.rpc("_wf_worker_tick")).data?.enabled === false);
  check(
    "19 financial posting column locked false",
    (await admin.from("wf_connections").select("financial_posting_enabled").eq("id", c1).single())
      .data?.financial_posting_enabled === false,
  );
  check(
    "20 nonblocked financial operation refused",
    !!(
      await admin.rpc("_wf_operation_create", {
        _actor: owner.id,
        _connection: c1,
        _p: {
          source_type: "test",
          source_id: "1",
          operation: "invoice.create",
          external_id: "x",
          request_hash: "x",
          state: "pending",
        },
      })
    ).error,
  );
  const stateHash = createHash("sha256").update("synthetic-state").digest("hex");
  await admin.rpc("_wf_oauth_begin", {
    _actor: other.id,
    _connection: c2,
    _state_hash: stateHash,
    _verifier: "x".repeat(43),
  });
  const consumed = await admin.rpc("_wf_oauth_consume", {
    _state_hash: stateHash,
  });
  check(
    "21 OAuth state consumes once with encrypted verifier",
    !consumed.error && consumed.data?.code_verifier === "x".repeat(43),
  );
  check(
    "22 OAuth replay refused",
    !!(await admin.rpc("_wf_oauth_consume", { _state_hash: stateHash })).error,
  );
  await admin.from("perm_overrides").insert([
    {
      org_id: o1,
      user_id: staff.id,
      section: "wafeq",
      action: "view",
      effect: "grant",
      scope: "branch",
      reason: "اختبار",
      created_by: owner.id,
    },
    {
      org_id: o1,
      user_id: staff.id,
      section: "wafeq",
      action: "sync",
      effect: "grant",
      scope: "branch",
      reason: "اختبار",
      created_by: owner.id,
    },
    {
      org_id: o1,
      user_id: staff.id,
      section: "wafeq",
      action: "reconcile",
      effect: "grant",
      scope: "branch",
      reason: "اختبار",
      created_by: owner.id,
    },
  ]);
  check(
    "23 delegated accountant can view",
    !(await staff.c.rpc("wf_overview", { _org: o1 })).error,
  );
  check(
    "24 delegated accountant cannot manage mappings",
    !!(
      await staff.c.rpc("wf_mapping_save", {
        _org: o1,
        _id: null,
        _p: {
          connection_id: c1,
          category: "policy",
          key: "D02",
          value: "student",
        },
      })
    ).error,
  );
  const finding = (
    await admin
      .from("wf_findings")
      .insert({
        connection_id: c1,
        school_id: a.school,
        kind: "synthetic",
        difference: { amount: 0 },
      })
      .select("id")
      .single()
  ).data!.id;
  check(
    "25 delegated reconciliation resolves with reason",
    !(
      await staff.c.rpc("wf_finding_resolve", {
        _org: o1,
        _finding: finding,
        _resolution: "معالجة اختبارية",
      })
    ).error,
  );
  const raw = JSON.stringify({
    id: "evt-local-1",
    event_type: "branches.updated",
    created_at: new Date().toISOString(),
    organization_id: "demo-org-1",
    payload: { id: "branch-1" },
  });
  const secret = `whsec_${Buffer.from("synthetic-webhook-key").toString("base64")}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = `v1,${createHmac("sha256", Buffer.from("synthetic-webhook-key")).update(`evt-local-1.${timestamp}.${raw}`).digest("base64")}`;
  const hook = (sig: string, body = raw, ts = timestamp) =>
    fetch(`http://localhost:8080/api/public/wafeq/webhook?connection=${c1}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": "evt-local-1",
        "webhook-timestamp": ts,
        "webhook-signature": sig,
      },
      body,
    });
  const first = await hook(signature);
  check("26 signed local webhook accepted", first.status === 204, first.status);
  const replay = await hook(signature);
  check(
    "27 webhook replay acknowledged without duplicate",
    replay.status === 204 &&
      (
        await admin
          .from("wf_webhook_events")
          .select("id", { count: "exact", head: true })
          .eq("connection_id", c1)
      ).count === 1,
  );
  check("28 bad signature refused", (await hook("v1,AAAA")).status === 401);
  check("29 stale webhook refused", (await hook(signature, raw, "1")).status === 401);
  check("30 webhook does not alter finance", fingerprint() === before);
  const audit = await owner.c.rpc("wf_audit_list", {
    _org: o1,
    _connection: c1,
  });
  check(
    "31 audit exists without credentials",
    !audit.error &&
      JSON.stringify(audit.data).includes("connection.save") &&
      !JSON.stringify(audit.data).includes("synthetic-api-key"),
  );
  await admin.rpc("_wf_clear_credentials", {
    _actor: owner.id,
    _connection: c1,
  });
  const cleared = await admin
    .from("wf_connections")
    .select("api_key_cipher,oauth_access_cipher,webhook_cipher,status")
    .eq("id", c1)
    .single();
  check(
    "32 revoke clears local secrets and disables",
    !cleared.data?.api_key_cipher &&
      !cleared.data?.webhook_cipher &&
      cleared.data?.status === "disabled",
  );
  check("33 original financial fingerprints unchanged", fingerprint() === before);
  console.log(`E2E ${pass}/${pass + fail}`);
} finally {
  try {
    if (c1)
      await admin.rpc("_wf_clear_credentials", {
        _actor: (await admin.from("wf_connections").select("created_by").eq("id", c1).single()).data
          ?.created_by,
        _connection: c1,
      });
  } catch {
    fail++;
    console.error("synthetic_credential_cleanup_failed");
  }
  if (o1) await tr.purgeOrg(o1);
  if (o2) await tr.purgeOrg(o2);
}
if (fail) process.exit(1);
