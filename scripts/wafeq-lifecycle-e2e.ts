import "./lib/user-pool";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";

const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const pub = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!;
const dir = "/tmp/browser/wafeq-lifecycle";
mkdirSync(dir, { recursive: true });
const fixturePath = `${dir}/fixture.json`;
let passed = 0,
  failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(detail));
  if (ok) {
    passed++;
  } else {
    failed++;
  }
}
async function must<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const r = await p;
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
}
type Actor = {
  id: string;
  email: string;
  client: SupabaseClient;
  session: unknown;
};
async function user(run: TestRun, prefix: string): Promise<Actor> {
  const email = `${prefix}-${crypto.randomUUID()}@rikaz.test`,
    password = `Wf-${crypto.randomUUID()}`;
  const created = await must(admin.auth.admin.createUser({ email, password, email_confirm: true }));
  if (!created.user) throw new Error("user");
  run.addUser(created.user.id);
  const client = createClient(url!, pub, { auth: { persistSession: false } });
  const signed = await must(client.auth.signInWithPassword({ email, password }));
  return { id: created.user.id, email, client, session: signed.session };
}
async function save(
  actor: string,
  org: string,
  id: string | null,
  name: string,
  method: "api_key" | "oauth" = "api_key",
  secret = "synthetic-lifecycle",
) {
  return must(
    admin.rpc("_wf_connection_save", {
      _actor: actor,
      _org: org,
      _id: id,
      _p: {
        name,
        environment: "demo",
        auth_method: method,
        ...(method === "oauth" ? { oauth_client_id: `client-${id ?? "new"}` } : {}),
      },
      _api_key: method === "api_key" ? secret : null,
      _client_secret: method === "oauth" ? secret : null,
    }),
  ) as string;
}
async function state(id: string) {
  return must(admin.from("wf_connections").select("*").eq("id", id).single());
}
async function cleanup(fixture: unknown) {
  const run = new TestRun(admin, "wafeq-lifecycle-cleanup");
  run.addSchool(fixture.school);
  for (const id of fixture.users) run.addUser(id);
  const connections = await must(
    admin.from("wf_connections").select("id,status,created_by").eq("org_id", fixture.org),
  );
  for (const c of connections)
    if (c.status !== "archived")
      await admin.rpc("_wf_clear_credentials", {
        _actor: c.created_by,
        _connection: c.id,
      });
  await run.deleteNotifications();
  await run.purgeOrg(fixture.org);
  if (fixture.otherOrg) {
    const other = new TestRun(admin, "wafeq-lifecycle-other-cleanup");
    other.addSchool(fixture.otherSchool);
    await other.purgeOrg(fixture.otherOrg);
  }
  for (const id of fixture.users) {
    const r = await admin.auth.admin.deleteUser(id);
    if (r.error) await admin.auth.admin.updateUserById(id, { ban_duration: "87600h" });
  }
}

if (process.argv.includes("--teardown")) {
  await cleanup(JSON.parse(readFileSync(fixturePath, "utf8")));
  console.log("TEARDOWN_COMPLETE");
} else {
  const beforeFinance = execSync("bun scripts/fin-sha-fingerprints.ts live", {
    encoding: "utf8",
  });
  const existingBefore = await must(
    admin.from("wf_connections").select("id,status,revision,updated_at"),
  );
  const run = new TestRun(admin, "wafeq-lifecycle");
  let fixture = null;
  try {
    const owner = await user(run, "wf-life-owner"),
      staff = await user(run, "wf-life-staff"),
      outsider = await user(run, "wf-life-outsider");
    const org = (await must(
      owner.client.rpc("create_organization", {
        _org_name: "اختبار دورة اتصالات وافق",
        _school_name: "مدرسة دورة وافق",
      }),
    )) as string;
    const school = (await must(admin.from("schools").select("id").eq("org_id", org).single())).id;
    run.addSchool(school);
    const otherOrg = (await must(
      outsider.client.rpc("create_organization", {
        _org_name: "اختبار عزل اتصالات وافق",
        _school_name: "مدرسة العزل",
      }),
    )) as string;
    const otherSchool = (
      await must(admin.from("schools").select("id").eq("org_id", otherOrg).single())
    ).id;
    fixture = {
      org,
      school,
      otherOrg,
      otherSchool,
      users: [owner.id, staff.id, outsider.id],
      owner: owner.id,
      ownerEmail: owner.email,
      ownerSession: owner.session,
    };
    await must(
      admin.from("memberships").insert({
        org_id: org,
        school_id: school,
        user_id: staff.id,
        role: "teacher",
        is_active: true,
      }),
    );
    await must(
      admin.from("perm_overrides").insert({
        org_id: org,
        user_id: staff.id,
        section: "wafeq",
        action: "view",
        effect: "grant",
        scope: "branch",
        reason: "اختبار قراءة فقط",
        created_by: owner.id,
      }),
    );

    const removeId = await save(owner.id, org, null, "اتصال يحذف");
    const keepId = await save(owner.id, org, null, "اتصال مستقل");
    const archiveId = await save(owner.id, org, null, "اتصال مؤرشف");
    const oauthId = await save(owner.id, org, null, "اتصال تفويض", "oauth");
    fixture.connections = { removeId, keepId, archiveId, oauthId };
    check(
      "01 multiple independent connections created",
      new Set([removeId, keepId, archiveId, oauthId]).size === 4,
    );
    const initial = await must(owner.client.rpc("wf_overview", { _org: org }));
    check(
      "02 overview exposes unused deletion eligibility",
      initial.connections.length === 4 && initial.connections.every((c) => c.can_delete === true),
    );

    await save(owner.id, org, keepId, "اتصال مستقل معدل");
    check(
      "03 edit changes only its own connection",
      (await state(keepId)).name === "اتصال مستقل معدل" &&
        (await state(removeId)).name === "اتصال يحذف",
    );
    await must(
      admin.rpc("_wf_connection_save", {
        _actor: owner.id,
        _org: org,
        _id: oauthId,
        _p: {
          name: "اتصال تفويض معدل",
          environment: "demo",
          auth_method: "oauth",
          oauth_client_id: `client-${oauthId}`,
        },
      }),
    );
    const oauthSecret = await must(admin.rpc("_wf_secret", { _connection: oauthId }));
    check(
      "04 OAuth edit retains saved client credentials when secret is blank",
      oauthSecret.oauth_client_id === `client-${oauthId}` &&
        oauthSecret.client_secret === "synthetic-lifecycle",
    );

    await must(
      admin.rpc("_wf_connection_disabled", {
        _actor: owner.id,
        _connection: keepId,
        _disabled: true,
        _reason: "إيقاف اختباري",
      }),
    );
    check("05 temporary disable is recorded", (await state(keepId)).status === "disabled");
    await must(
      admin.rpc("_wf_connection_disabled", {
        _actor: owner.id,
        _connection: keepId,
        _disabled: false,
        _reason: "إعادة اختبارية",
      }),
    );
    check(
      "06 re-enable returns to pending verification",
      (await state(keepId)).status === "pending" && (await state(removeId)).status === "pending",
    );
    check(
      "07 read-only staff cannot archive",
      !!(
        await admin.rpc("_wf_connection_archive", {
          _actor: staff.id,
          _connection: keepId,
          _reason: "محاولة غير مصرح بها",
        })
      ).error,
    );
    check(
      "08 read-only staff cannot delete",
      !!(
        await admin.rpc("_wf_connection_delete", {
          _actor: staff.id,
          _connection: keepId,
          _reason: "محاولة غير مصرح بها",
        })
      ).error,
    );
    check(
      "08b read-only staff can still view",
      !(await staff.client.rpc("wf_overview", { _org: org })).error,
    );
    check(
      "09 other organization owner cannot manage connection",
      !!(
        await admin.rpc("_wf_connection_archive", {
          _actor: outsider.id,
          _connection: keepId,
          _reason: "عزل",
        })
      ).error,
    );

    await must(
      admin.rpc("_wf_clear_credentials", {
        _actor: owner.id,
        _connection: oauthId,
      }),
    );
    const revoked = await state(oauthId);
    check(
      "10 OAuth revoke clears secrets and disables only that connection",
      revoked.status === "disabled" &&
        !revoked.oauth_client_secret_cipher &&
        (await state(keepId)).status === "pending",
    );
    await must(
      admin.rpc("_wf_connection_save", {
        _actor: owner.id,
        _org: org,
        _id: oauthId,
        _p: {
          name: "إعادة تفويض",
          environment: "demo",
          auth_method: "oauth",
          oauth_client_id: "client-reauthorized",
        },
        _client_secret: "synthetic-reauthorized",
      }),
    );
    const currentOauth = await state(oauthId);
    await must(
      admin.rpc("_wf_read_approve", {
        _actor: owner.id,
        _org: org,
        _connection: oauthId,
        _revision: currentOauth.revision,
        _organization: "",
        _resources: ["oauth"],
        _expires_at: new Date(Date.now() + 3600000).toISOString(),
        _origin: "https://rikaz.test",
      }),
    );
    const stateHash = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    await must(
      admin.rpc("_wf_oauth_begin", {
        _actor: owner.id,
        _connection: oauthId,
        _state_hash: stateHash,
        _verifier: "v".repeat(43),
      }),
    );
    check(
      "11 reauthorization starts after new credentials and read approval",
      !(await admin.rpc("_wf_oauth_consume", { _state_hash: stateHash })).error,
    );

    await must(
      admin.rpc("_wf_record_test", {
        _actor: owner.id,
        _connection: archiveId,
        _revision: 1,
        _ok: true,
        _state: "connected",
        _error: null,
        _organization: { id: `synthetic-${org}`, name: "منشأة اختبار الأرشفة" },
      }),
    );
    await must(
      admin.from("wf_reference").insert({
        connection_id: archiveId,
        resource: "accounts",
        external_id: "archive-account",
        payload: { id: "archive-account", name: "حساب محفوظ" },
      }),
    );
    const operationId = (await must(
      admin.rpc("_wf_operation_create", {
        _actor: owner.id,
        _connection: archiveId,
        _p: {
          source_type: "synthetic_lifecycle",
          source_id: "one",
          operation: "invoice.create",
          external_id: "synthetic:lifecycle:one",
          request_hash: "hash",
          state: "blocked",
        },
      }),
    )) as string;
    check(
      "12 financially referenced connection cannot be deleted",
      !!(
        await admin.rpc("_wf_connection_delete", {
          _actor: owner.id,
          _connection: archiveId,
          _reason: "يجب الرفض",
        })
      ).error,
    );
    await must(
      admin.rpc("_wf_connection_archive", {
        _actor: owner.id,
        _connection: archiveId,
        _reason: "حفظ التاريخ المحاسبي الاختباري",
      }),
    );
    const archived = await state(archiveId);
    check(
      "13 archive disables and clears credentials",
      archived.status === "archived" &&
        !!archived.archived_at &&
        !archived.api_key_cipher &&
        !archived.read_approval &&
        archived.financial_posting_enabled === false,
    );
    check(
      "14 archive preserves operation, reference and organization identity",
      (await state(archiveId)).wafeq_organization_id === `synthetic-${org}` &&
        (await must(admin.from("wf_operations").select("id").eq("id", operationId))).length === 1 &&
        (await must(admin.from("wf_reference").select("id").eq("connection_id", archiveId)))
          .length === 1,
    );
    check(
      "15 archive does not change sibling connection",
      (await state(keepId)).status === "pending" && !!(await state(keepId)).api_key_cipher,
    );
    check(
      "16 archived connection cannot be edited",
      !!(
        await admin.rpc("_wf_connection_save", {
          _actor: owner.id,
          _org: org,
          _id: archiveId,
          _p: {
            name: "تعديل مرفوض",
            environment: "demo",
            auth_method: "api_key",
          },
        })
      ).error,
    );
    check(
      "17 archived connection cannot be disabled or re-enabled",
      !!(
        await admin.rpc("_wf_connection_disabled", {
          _actor: owner.id,
          _connection: archiveId,
          _disabled: false,
          _reason: "مرفوض",
        })
      ).error,
    );
    check(
      "18 archived connection cannot be deleted",
      !!(
        await admin.rpc("_wf_connection_delete", {
          _actor: owner.id,
          _connection: archiveId,
          _reason: "مرفوض",
        })
      ).error,
    );
    check(
      "19 archived connection rejects new financial operations",
      !!(
        await admin.rpc("_wf_operation_create", {
          _actor: owner.id,
          _connection: archiveId,
          _p: {
            source_type: "synthetic_lifecycle",
            source_id: "two",
            operation: "invoice.create",
            external_id: "synthetic:lifecycle:two",
            request_hash: "hash",
          },
        })
      ).error,
    );
    check(
      "20 archived connection rejects mapping writes",
      !!(
        await owner.client.rpc("wf_mapping_save", {
          _org: org,
          _id: null,
          _p: {
            connection_id: archiveId,
            category: "policy",
            key: "D01",
            value: { organization_model: "single" },
          },
        })
      ).error,
    );
    check(
      "21 archived connection rejects school-link writes",
      !!(
        await owner.client.rpc("wf_school_link_save", {
          _org: org,
          _id: null,
          _p: { connection_id: archiveId, school_id: school },
        })
      ).error,
    );
    check(
      "22 archived connection rejects webhooks",
      !!(
        await admin.rpc("_wf_webhook_receive", {
          _connection: archiveId,
          _event_id: "archived-event",
          _organization_id: `synthetic-${org}`,
          _event_type: "invoice.updated",
          _occurred_at: new Date().toISOString(),
          _payload: {},
          _payload_hash: "x",
        })
      ).error,
    );
    const archivedView = (
      await must(owner.client.rpc("wf_overview", { _org: org }))
    ).connections.find((c) => c.id === archiveId);
    check(
      "23 archived state and no-delete action are visible",
      archivedView.status === "archived" &&
        archivedView.can_delete === false &&
        !!archivedView.archive_reason,
    );

    await must(
      admin.rpc("_wf_connection_delete", {
        _actor: owner.id,
        _connection: removeId,
        _reason: "حذف اختباري مؤكد",
      }),
    );
    check(
      "24 unused connection is physically deleted",
      (await must(admin.from("wf_connections").select("id").eq("id", removeId))).length === 0,
    );
    const deletedAudit = (await must(
      owner.client.rpc("wf_audit_list", { _org: org, _connection: removeId }),
    )) as unknown[];
    check(
      "25 deletion and earlier audit survive with connection identity",
      deletedAudit.some((a) => a.action === "connection.delete") &&
        deletedAudit.some((a) => a.action === "connection.save") &&
        deletedAudit.every((a) => a.connection_id === removeId),
    );
    check(
      "26 deleting one connection leaves sibling intact",
      !!(await state(keepId)).id && !!(await state(oauthId)).id,
    );
    const audit = (await must(
      owner.client.rpc("wf_audit_list", { _org: org, _connection: archiveId }),
    )) as unknown[];
    check(
      "27 archive action and reason are audited",
      audit.some(
        (a) => a.action === "connection.archive" && a.reason === "حفظ التاريخ المحاسبي الاختباري",
      ),
    );
    const keepAudit = (await must(
      owner.client.rpc("wf_audit_list", { _org: org, _connection: keepId }),
    )) as unknown[];
    check(
      "28 save, disable and enable actions are audited",
      ["connection.save", "connection.disable", "connection.enable"].every((action) =>
        keepAudit.some((a) => a.action === action),
      ),
    );
    const oauthAudit = (await must(
      owner.client.rpc("wf_audit_list", { _org: org, _connection: oauthId }),
    )) as unknown[];
    check(
      "29 revoke and renewed OAuth beginning are audited",
      oauthAudit.some((a) => a.action === "credentials.revoke") &&
        oauthAudit.some((a) => a.action === "oauth.begin"),
    );
    check(
      "30 financial posting remains disabled on every fixture",
      (
        await must(
          admin
            .from("wf_connections")
            .select("id")
            .eq("org_id", org)
            .eq("financial_posting_enabled", true),
        )
      ).length === 0,
    );

    const existingAfter = await must(
      admin.from("wf_connections").select("id,status,revision,updated_at"),
    );
    const beforeMap = new Map(existingBefore.map((c) => [c.id, c]));
    check(
      "31 pre-existing connections are untouched",
      existingAfter
        .filter((c) => beforeMap.has(c.id))
        .every((c) => JSON.stringify(c) === JSON.stringify(beforeMap.get(c.id))) &&
        existingAfter.filter((c) => beforeMap.has(c.id)).length === existingBefore.length,
    );
    check(
      "32 original financial fingerprints unchanged",
      execSync("bun scripts/fin-sha-fingerprints.ts live", {
        encoding: "utf8",
      }) === beforeFinance,
    );
    writeFileSync(fixturePath, JSON.stringify(fixture));
    console.log(`LIFECYCLE_E2E ${passed}/${passed + failed}`);
    if (failed) throw new Error(`${failed} lifecycle checks failed`);
    if (process.argv.includes("--keep")) console.log("FIXTURE_KEPT", fixturePath);
  } finally {
    if (fixture && !process.argv.includes("--keep")) await cleanup(fixture);
  }
}
