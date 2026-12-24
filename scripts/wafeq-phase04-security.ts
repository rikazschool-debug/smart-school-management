import "./lib/user-pool";
import { createClient, type Session } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const client = createClient(url!, process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!, {
  auth: { persistSession: false },
});
const dir = "/tmp/browser/wafeq-v4-v2",
  file = `${dir}/fixture.json`;
mkdirSync(dir, { recursive: true });
type Fixture = {
  org: string;
  schools: string[];
  owner: string;
  other: string;
  connection: string;
  session: Session;
};
const run = new TestRun(admin, "wafeq-v4-v2-security");
async function must<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const r = await p;
  if (r.error) {
    console.error("MUST_ERR", JSON.stringify(r.error));
    throw new Error("isolated_security_action_failed");
  }
  return r.data;
}
async function cleanup(f: Fixture) {
  for (const school of f.schools) run.addSchool(school);
  run.addUser(f.owner);
  run.addUser(f.other);
  const connections = await must(admin.from("wf_connections").select("id").eq("org_id", f.org));
  for (const connection of connections)
    await must(
      admin.rpc("_wf_clear_credentials", {
        _actor: f.owner,
        _connection: connection.id,
      }),
    );
  await run.deleteNotifications();
  await run.purgeOrg(f.org);
  for (const id of [f.owner, f.other]) {
    const r = await admin.auth.admin.deleteUser(id);
    if (r.error) await must(admin.auth.admin.updateUserById(id, { ban_duration: "87600h" }));
  }
}
if (process.argv.includes("teardown") || process.argv.includes("--teardown")) {
  if (existsSync(file)) await cleanup(JSON.parse(readFileSync(file, "utf8")) as Fixture);
  process.exit(0);
}
const checks: string[] = [];
function check(name: string, value: boolean) {
  if (!value) throw new Error(`FAIL ${name}`);
  checks.push(name);
  console.log(`PASS ${name}`);
}
const ownerPassword = `Wf-${crypto.randomUUID()}`;
const owner = await must(
  admin.auth.admin.createUser({
    email: `wf04v2-${crypto.randomUUID()}@rikaz.test`,
    password: ownerPassword,
    email_confirm: true,
  }),
);
const other = await must(
  admin.auth.admin.createUser({
    email: `wf04v2-${crypto.randomUUID()}@rikaz.test`,
    password: `Wf-${crypto.randomUUID()}`,
    email_confirm: true,
  }),
);
if (!owner.user || !other.user) throw new Error("fixture_users_required");
run.addUser(owner.user.id);
run.addUser(other.user.id);
const login = await must(
  client.auth.signInWithPassword({
    email: owner.user.email!,
    password: ownerPassword,
  }),
);
if (!login.session) throw new Error("fixture_session_required");
const org = (await must(
  client.rpc("create_organization", {
    _org_name: "اختبار أمان وافق v2",
    _school_name: "مدرسة وافق v2",
  }),
)) as string;
const externalOrg = `synthetic-demo-${org}`;
const schools = await must(admin.from("schools").select("id").eq("org_id", org));
for (const school of schools) run.addSchool(school.id);
const connection = (await must(
  admin.rpc("_wf_connection_save", {
    _actor: owner.user.id,
    _org: org,
    _id: null,
    _p: {
      name: "اتصال اختبار أمان وافق",
      environment: "demo",
      auth_method: "api_key",
    },
    _api_key: "synthetic-never-sent",
    _webhook_secret: "whsec_c3ludGhldGlj",
  }),
)) as string;
const f: Fixture = {
  org,
  schools: schools.map((s) => s.id),
  owner: owner.user.id,
  other: other.user.id,
  connection,
  session: login.session,
};
writeFileSync(file, JSON.stringify(f));
const base = { _actor: f.owner, _org: org, _connection: connection };
const expiry = () => new Date(Date.now() + 3600000).toISOString();
const grant = (organization: string | null, resources: string[], revision = 1) =>
  admin.rpc("_wf_read_approve", {
    ...base,
    _revision: revision,
    _organization: organization,
    _resources: resources,
    _expires_at: expiry(),
    _origin: "https://rikaz.test",
  });
const page = (approval: Record<string, unknown>, revision = 1) =>
  admin.rpc("_wf_reference_page", {
    _actor: f.owner,
    _connection: connection,
    _revision: revision,
    _organization: externalOrg,
    _approval_id: approval["id"],
    _approval_resource: "accounts",
    _resource: "accounts",
    _rows: [
      {
        id: "synthetic-account",
        organization_id: externalOrg,
        name: "حساب اصطناعي",
      },
    ],
    _checkpoint: "2026-12-13T00:00:00Z",
  });
try {
  check(
    "privileged approval RPC denied to authenticated browser",
    !!(
      await client.rpc("_wf_read_approve", {
        ...base,
        _revision: 1,
        _organization: null,
        _resources: ["organizations"],
        _expires_at: expiry(),
        _origin: "https://rikaz.test",
      })
    ).error,
  );
  check(
    "nonowner service action cannot approve read",
    !!(
      await admin.rpc("_wf_read_approve", {
        ...base,
        _actor: f.other,
        _revision: 1,
        _organization: null,
        _resources: ["organizations"],
        _expires_at: expiry(),
        _origin: "https://rikaz.test",
      })
    ).error,
  );
  check(
    "discovery cannot authorize accounts without organization",
    !!(await grant(null, ["accounts"])).error,
  );
  const discovery = await must(grant(null, ["organizations", "oauth"]));
  check("approval has database identity", !!(discovery as Record<string, unknown>)["id"]);
  check(
    "discovery check succeeds for organization list",
    !(
      await admin.rpc("_wf_read_check", {
        _actor: f.owner,
        _connection: connection,
        _revision: 1,
        _organization: "",
        _resource: "organizations",
        _action: "manage",
      })
    ).error,
  );
  check(
    "discovery denies scoped import",
    !!(
      await admin.rpc("_wf_read_check", {
        _actor: f.owner,
        _connection: connection,
        _revision: 1,
        _organization: "",
        _resource: "accounts",
        _action: "sync",
      })
    ).error,
  );
  await must(
    admin.rpc("_wf_record_test", {
      _actor: f.owner,
      _connection: connection,
      _revision: 1,
      _ok: true,
      _state: "connected",
      _error: null,
      _organization: { id: externalOrg, name: "منشأة اصطناعية" },
    }),
  );
  const approval = (await must(
    grant(externalOrg, ["organizations", "accounts", "oauth", "webhooks"]),
  )) as Record<string, unknown>;
  check("atomic reference page commits", !(await page(approval)).error);
  check(
    "unchecked reference writer cannot be called by service role",
    !!(
      await admin.rpc("_wf_reference_sync", {
        _actor: f.owner,
        _connection: connection,
        _resource: "accounts",
        _rows: [],
        _checkpoint: null,
      })
    ).error,
  );
  check("stale revision rejects reference page", !!(await page(approval, 2)).error);
  check(
    "wrong organization rejects reference page",
    !!(
      await admin.rpc("_wf_reference_page", {
        _actor: f.owner,
        _connection: connection,
        _revision: 1,
        _organization: "other",
        _approval_id: approval["id"],
        _approval_resource: "accounts",
        _resource: "accounts",
        _rows: [],
        _checkpoint: null,
      })
    ).error,
  );
  check(
    "cross-organization payload rejects whole page",
    !!(
      await admin.rpc("_wf_reference_page", {
        _actor: f.owner,
        _connection: connection,
        _revision: 1,
        _organization: externalOrg,
        _approval_id: approval["id"],
        _approval_resource: "accounts",
        _resource: "accounts",
        _rows: [{ id: "wrong", organization_id: "other" }],
        _checkpoint: "2099-01-01",
      })
    ).error,
  );
  const checkpoint = await must(
    admin
      .from("wf_checkpoints")
      .select("high_water_mark")
      .eq("connection_id", connection)
      .eq("resource", "accounts")
      .single(),
  );
  check(
    "rejected page cannot advance checkpoint",
    checkpoint.high_water_mark?.startsWith("2026-12-13") === true,
  );
  const replacement = (await must(grant(externalOrg, ["accounts", "oauth", "webhooks"]))) as Record<
    string,
    unknown
  >;
  check(
    "same-revision replacement invalidates earlier approval identity",
    !!(await page(approval)).error,
  );
  const signing = (await must(
    admin.rpc("_wf_webhook_context", { _connection: connection }),
  )) as Record<string, unknown>;
  check(
    "webhook context returns only signing secret and identity",
    Object.keys(signing).sort().join(",") === "organization,revision,signing_secret",
  );
  const leases = await Promise.all(
    [1, 2, 3].map(() =>
      admin.rpc("_wf_webhook_claim", {
        _actor: f.owner,
        _connection: connection,
        _revision: 1,
      }),
    ),
  );
  check(
    "concurrent webhook setup has one lease winner",
    leases.filter((r) => !r.error).length === 1,
  );
  const lease = leases.find((r) => !r.error)?.data;
  await must(
    admin.rpc("_wf_webhook_finish", {
      _actor: f.owner,
      _connection: connection,
      _revision: 1,
      _lease: lease,
      _metadata: {
        id: "synthetic-endpoint",
        url: "https://rikaz.test/api/public/wafeq/webhook",
        topics: ["invoice.updated"],
        signing_secret: "must-not-leak",
      },
      _secret: "whsec_c3ludGhldGlj",
    }),
  );
  const security = await must(admin.rpc("_wf_connection_security", base));
  check(
    "public metadata never includes signing secret",
    !JSON.stringify(security).includes("must-not-leak") &&
      !JSON.stringify(security).includes("whsec_"),
  );
  await must(admin.from("wf_connections").update({ auth_method: "oauth" }).eq("id", connection));
  const tokens = (await must(admin.rpc("_wf_secret", { _connection: connection }))) as Record<
    string,
    unknown
  >;
  const generation = tokens["token_generation"];
  const refreshes = await Promise.all(
    [1, 2, 3, 4].map(() =>
      admin.rpc("_wf_refresh_claim", {
        _actor: f.owner,
        _connection: connection,
        _revision: 1,
        _generation: generation,
      }),
    ),
  );
  check(
    "four concurrent OAuth claims make one refresh winner",
    refreshes.filter((r) => !r.error).length === 1,
  );
  const refresh = refreshes.find((r) => !r.error)?.data as Record<string, unknown>;
  check(
    "wrong generation cannot finish refresh",
    !!(
      await admin.rpc("_wf_refresh_finish", {
        _actor: f.owner,
        _connection: connection,
        _revision: 1,
        _generation: Number(generation) + 1,
        _lease: refresh["lease"],
        _tokens: {
          access_token: "synthetic-new",
          refresh_token: "synthetic-rotated",
        },
      })
    ).error,
  );
  await must(
    admin.rpc("_wf_refresh_finish", {
      _actor: f.owner,
      _connection: connection,
      _revision: 1,
      _generation: generation,
      _lease: refresh["lease"],
      _tokens: {
        access_token: "synthetic-new",
        refresh_token: "synthetic-rotated",
      },
    }),
  );
  const after = (await must(admin.rpc("_wf_secret", { _connection: connection }))) as Record<
    string,
    unknown
  >;
  check(
    "rotation increments generation once",
    Number(after["token_generation"]) === Number(generation) + 1,
  );
  await must(
    admin.rpc("_wf_connection_disabled", {
      _actor: f.owner,
      _connection: connection,
      _disabled: true,
      _reason: "اختبار رفض الطلب المتأخر",
    }),
  );
  check(
    "disabled webhook refuses signing context",
    !!(await admin.rpc("_wf_webhook_context", { _connection: connection })).error,
  );
  check(
    "disabled connection cannot be reopened by late test result",
    !!(
      await admin.rpc("_wf_record_test", {
        _actor: f.owner,
        _connection: connection,
        _revision: 1,
        _ok: true,
        _state: "connected",
        _organization: { id: externalOrg },
        _error: null,
      })
    ).error,
  );
  check("expired revision rejects old page after disable", !!(await page(replacement)).error);
  check(
    "financial switch remains hard false",
    !!(
      await admin
        .from("wf_connections")
        .update({ financial_posting_enabled: true })
        .eq("id", connection)
    ).error,
  );
  check(
    "real worker cannot claim under disabled posting",
    !!(await admin.rpc("_wf_fin_claim", { ...base, _id: crypto.randomUUID() })).error,
  );
  await must(
    admin.rpc("_wf_connection_disabled", {
      _actor: f.owner,
      _connection: connection,
      _disabled: false,
      _reason: "واجهة الاختبار",
    }),
  );
  const current = await must(
    admin.from("wf_connections").select("revision,read_approval").eq("id", connection).single(),
  );
  check(
    "disable-enable invalidates approval and advances revision",
    current.revision === 3 && current.read_approval === null,
  );
  for (const days of [1, 7, 30, 90, 180, 365]) {
    const fixed = (await must(
      admin.rpc("_wf_read_approve", {
        ...base,
        _revision: 3,
        _organization: externalOrg,
        _resources: ["organizations", "organization", "accounts", "oauth"],
        _expires_at: new Date(Date.now() + days * 86400000).toISOString(),
        _origin: "https://rikaz.test",
      }),
    )) as Record<string, unknown>;
    check(
      `${days}-day owner approval is stored without changing connection revision`,
      fixed["duration"] === "fixed" &&
        fixed["revision"] === 3 &&
        (await must(admin.from("wf_connections").select("revision").eq("id", connection).single()))
          .revision === 3,
    );
  }
  check(
    "approval longer than one year is refused",
    !!(
      await admin.rpc("_wf_read_approve", {
        ...base,
        _revision: 3,
        _organization: externalOrg,
        _resources: ["accounts"],
        _expires_at: new Date(Date.now() + 366 * 86400000).toISOString(),
        _origin: "https://rikaz.test",
      })
    ).error,
  );
  await must(admin.from("wf_connections").update({ status: "connected" }).eq("id", connection)); // fixture only: sync can be enabled only on a connected connection
  const expiring = (await must(
    admin.rpc("_wf_read_approve", {
      ...base,
      _revision: 3,
      _organization: externalOrg,
      _resources: ["organizations", "organization", "accounts", "oauth"],
      _expires_at: new Date(Date.now() + 12 * 3600000).toISOString(),
      _origin: "https://rikaz.test",
    }),
  )) as Record<string, unknown>;
  await must(
    admin.rpc("_wf_sync_set_enabled", {
      _actor: f.owner,
      _org: org,
      _connection: connection,
      _enabled: true,
    }),
  );
  await must(admin.rpc("_wf_sync_schedule"));
  await must(admin.rpc("_wf_sync_schedule"));
  const expiringAlerts = await must(
    admin
      .from("notifications")
      .select("dedupe_key")
      .eq("user_id", f.owner)
      .like("dedupe_key", `wf-approval-exp-%${connection}%`),
  );
  check(
    "7-day and 24-hour alerts are emitted once each on repeated scheduler runs",
    expiringAlerts.length === 2 &&
      expiringAlerts.some((n) => n.dedupe_key.includes("-7d-")) &&
      expiringAlerts.some((n) => n.dedupe_key.includes("-24h-")),
  );
  check(
    "nonowner cannot revoke even with service-executed identity input",
    !!(await admin.rpc("_wf_read_revoke", { ...base, _actor: f.other })).error,
  );
  await must(
    admin
      .from("wf_connections")
      .update({
        read_approval: {
          ...expiring,
          expiresAt: new Date(Date.now() - 1000).toISOString(),
        },
      })
      .eq("id", connection),
  );
  await must(admin.rpc("_wf_sync_schedule"));
  check(
    "expired approval alerts once and cannot authorize a resource read",
    (
      await must(
        admin
          .from("notifications")
          .select("dedupe_key")
          .eq("user_id", f.owner)
          .like("dedupe_key", `wf-approval-expired-${connection}-%`),
      )
    ).length === 1 &&
      !!(
        await admin.rpc("_wf_read_check", {
          _actor: f.owner,
          _connection: connection,
          _revision: 3,
          _organization: externalOrg,
          _resource: "accounts",
          _action: "sync",
        })
      ).error,
  );
  await must(admin.from("wf_sync_queue").delete().eq("connection_id", connection));
  const continuous = (await must(
    admin.rpc("_wf_read_approve", {
      ...base,
      _revision: 3,
      _organization: externalOrg,
      _resources: ["organizations", "organization", "accounts", "oauth"],
      _expires_at: null,
      _origin: "https://rikaz.test",
    }),
  )) as Record<string, unknown>;
  await must(admin.rpc("_wf_sync_schedule"));
  const continuousAlerts = await must(
    admin
      .from("notifications")
      .select("dedupe_key")
      .eq("user_id", f.owner)
      .like("dedupe_key", `wf-approval-exp-%${connection}-${continuous["id"]}%`),
  );
  check(
    "until-revoked approval queues reads without any expiry alert",
    continuous["duration"] === "until_revoked" &&
      continuous["expiresAt"] === null &&
      continuousAlerts.length === 0 &&
      (
        await must(
          admin.from("wf_sync_queue").select("connection_id").eq("connection_id", connection),
        )
      ).length === 1,
  );
  check(
    "until-revoked approval still enforces revision organization and resource",
    !(
      await admin.rpc("_wf_read_check", {
        _actor: f.owner,
        _connection: connection,
        _revision: 3,
        _organization: externalOrg,
        _resource: "accounts",
        _action: "sync",
      })
    ).error &&
      !!(
        await admin.rpc("_wf_read_check", {
          _actor: f.owner,
          _connection: connection,
          _revision: 3,
          _organization: externalOrg,
          _resource: "customers",
          _action: "sync",
        })
      ).error &&
      !!(
        await admin.rpc("_wf_read_check", {
          _actor: f.owner,
          _connection: connection,
          _revision: 2,
          _organization: externalOrg,
          _resource: "accounts",
          _action: "sync",
        })
      ).error,
  );
  await must(admin.rpc("_wf_read_revoke", base));
  check(
    "owner revocation ends continuous reads and is audited",
    (await must(admin.from("wf_connections").select("read_approval").eq("id", connection).single()))
      .read_approval === null &&
      !!(
        await admin.rpc("_wf_read_check", {
          _actor: f.owner,
          _connection: connection,
          _revision: 3,
          _organization: externalOrg,
          _resource: "accounts",
          _action: "sync",
        })
      ).error,
  );
  const audit = await must(client.rpc("wf_audit_list", { _org: org, _connection: connection }));
  check(
    "owner approval and revocation are in immutable audit",
    JSON.stringify(audit).includes("read.approve") && JSON.stringify(audit).includes("read.revoke"),
  );
  mkdirSync("/tmp/wafeq-v4-v2/evidence", { recursive: true });
  writeFileSync(
    "/tmp/wafeq-v4-v2/evidence/database-security.json",
    JSON.stringify({ passed: checks.length, checks, externalWafeqRequests: 0 }, null, 2),
  );
  console.log(`DATABASE SECURITY ${checks.length}/${checks.length}`);
  if (!process.argv.includes("--keep")) await cleanup(f);
} catch (error) {
  await cleanup(f);
  throw error;
}
