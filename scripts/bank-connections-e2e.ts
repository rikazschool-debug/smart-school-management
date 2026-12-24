import "./lib/user-pool.ts";
// Phase 8.5 — general bank connection infrastructure on the TEST database only (synthetic orgs, MOCK bank, no bank/Wafeq calls).
// Covers: owner-only access, secret store via one-time tickets, status/revision lifecycle, test/production separation, certificates,
// IP allow-lists, notification endpoint (real HTTP route on the dev server) with signature/replay/IP checks, suspension, halt, audit hygiene.
// Run: NODE_PATH=node_modules bun scripts/bank-connections-e2e.ts   (dev server must be running on :8080)
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { TestRun } from "./lib/test-run.ts";
import { mockSignature } from "../src/lib/banking/adapters.ts";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
if (
  env.VITE_SUPABASE_PROJECT_ID !== "czoaudsfbinpkwqsmhrd" ||
  !String(process.env.SUPABASE_URL).includes("czoaudsfbinpkwqsmhrd")
)
  throw new Error("refusing: not the Rikaz test project");
const URL = env.VITE_SUPABASE_URL,
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY,
  APP = process.env.P85_APP ?? "http://localhost:8080";
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const run = new TestRun(admin, "bank-conn"),
  stamp = Date.now(),
  pw = "Test-" + crypto.randomUUID();
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e));
};
const must = <T>(r: { data: T; error: unknown }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
const err = (r: { error: unknown }) => String(r.error?.message ?? "");
const client = () =>
  createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
async function user(tag: string) {
  const email = `bankconn-${tag}-${stamp}@rikaz.test`;
  const cu = await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: tag },
  });
  if (cu.error) throw cu.error;
  run.addUser(cu.data.user!.id);
  const c = client();
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  return { c, id: s.data.user!.id };
}
const orgs: string[] = [];
const conns: string[] = [];
const SECRET_VALUES = [
  `cid-${crypto.randomUUID()}`,
  `csec-${crypto.randomUUID()}`,
  `nkey-${crypto.randomUUID()}`,
];
try {
  const owner = await user("owner"),
    teacher = await user("teacher"),
    outsider = await user("outsider");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار اتصال بنكي ${stamp}`,
      _school_name: "فرع اتصال",
    }),
    "org",
  ) as string;
  orgs.push(org);
  const org2 = must(
    await outsider.c.rpc("create_organization", {
      _org_name: `اختبار اتصال خارجي ${stamp}`,
      _school_name: "فرع خارجي",
    }),
    "org2",
  ) as string;
  orgs.push(org2);
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school")!
    .id as string;
  run.addSchool(S);
  const SX = must(await admin.from("schools").select("id").eq("org_id", org2).single(), "schoolx")!
    .id as string;
  run.addSchool(SX);
  must(
    await admin.from("memberships").insert({
      user_id: teacher.id,
      org_id: org,
      school_id: S,
      role: "teacher",
    }),
    "membership",
  );
  const banks = must(await admin.from("banks").select("id,code").is("org_id", null), "banks") as {
    id: string;
    code: string;
  }[];
  const MOCK = banks.find((b) => b.code === "MOCK")!.id,
    SNB = banks.find((b) => b.code === "SNB")!.id;
  const A = { _org: org };
  const list = async (c = owner.c) =>
    (await c.rpc("bank_connections_list", A)).data?.connections as unknown[];
  const one = async (id: string) => (await list()).find((x) => x.id === id);
  const ticket = async (c: unknown, conn: string, purpose: string, kind?: string) =>
    c.rpc("bank_connection_ticket", {
      _conn: conn,
      _purpose: purpose,
      _kind: kind ?? null,
    });
  const put = async (conn: string, kind: string, value: string, meta: unknown = {}) => {
    const t = must(await ticket(owner.c, conn, "secret", kind), "ticket");
    return admin.rpc("_bank_conn_secret_put", {
      _ticket: t.ticket,
      _value: value,
      _meta: meta,
    });
  };
  const record = async (conn: string, ok: boolean, code = ok ? "ok" : "auth_failed") => {
    const c = await one(conn);
    return admin.rpc("_bank_conn_test_record", {
      _conn: conn,
      _revision: c.config_revision,
      _ok: ok,
      _code: code,
      _actor: owner.id,
    });
  };

  // 1. create + completeness
  const id = must(
    await owner.c.rpc("bank_connection_save", {
      ...A,
      _p: {
        bank_id: MOCK,
        name: "محاكاة OAuth",
        kind: "mock",
        auth_method: "oauth2_client_credentials",
        api_url: "https://mock.invalid/api",
        token_url: "https://mock.invalid/token",
        scopes: "read",
      },
    }),
    "save",
  ) as string;
  conns.push(id);
  let c = await one(id);
  check(
    "new connection: awaiting bank data, revision 1, disabled, missing exactly client_id + client_secret",
    c.status === "awaiting_bank" &&
      c.config_revision === 1 &&
      c.enabled === false &&
      JSON.stringify(c.missing) === JSON.stringify(["secret:client_id", "secret:client_secret"]),
    c,
  );
  // 2. access isolation
  check(
    "teacher in the group cannot list connections",
    !!(await teacher.c.rpc("bank_connections_list", A)).error,
  );
  check(
    "another group's owner cannot list this group's connections",
    !!(await outsider.c.rpc("bank_connections_list", A)).error,
  );
  check(
    "another group's owner cannot get a secret ticket",
    !!(await ticket(outsider.c, id, "secret", "client_id")).error,
  );
  check("teacher cannot get a test ticket", !!(await ticket(teacher.c, id, "test")).error);
  for (const t of [
    "bank_connection_secrets",
    "bank_secret_tickets",
    "bank_connection_ips",
    "bank_notification_deliveries",
    "bank_runtime",
  ])
    check(
      `signed-in owner cannot read table ${t} directly`,
      !!(await owner.c.from(t).select("*").limit(1)).error,
    );
  for (const [fn, args] of [
    ["_bank_conn_secret_put", { _ticket: crypto.randomUUID(), _value: "x" }],
    ["_bank_conn_runtime", { _ticket: crypto.randomUUID() }],
    ["_bank_notify_lookup", { _token: crypto.randomUUID() }],
    [
      "_bank_conn_test_record",
      { _conn: id, _revision: 1, _ok: true, _code: "ok", _actor: owner.id },
    ],
  ] as const)
    check(
      `signed-in owner cannot call service-only ${fn}`,
      /permission denied/i.test(err(await owner.c.rpc(fn, args))),
      err(await owner.c.rpc(fn, args)),
    );
  // 3. test/production separation
  check(
    "production connection refused on the test backend",
    /production connections are configured only/.test(
      err(
        await owner.c.rpc("bank_connection_save", {
          ...A,
          _p: {
            bank_id: MOCK,
            name: "إنتاج",
            kind: "mock",
            environment: "production",
          },
        }),
      ),
    ),
  );
  check(
    "existing connection cannot be moved to production",
    /production connections|keeps its bank/.test(
      err(
        await owner.c.rpc("bank_connection_save", {
          ...A,
          _p: {
            id,
            bank_id: MOCK,
            name: "محاكاة OAuth",
            kind: "mock",
            auth_method: "oauth2_client_credentials",
            api_url: "https://mock.invalid/api",
            token_url: "https://mock.invalid/token",
            scopes: "read",
            environment: "production",
          },
        }),
      ),
    ),
  );
  check(
    "list reports production not allowed here",
    (await owner.c.rpc("bank_connections_list", A)).data.production_allowed === false,
  );
  // 4. secrets via ticket into the secret store
  const p1 = await put(id, "client_id", SECRET_VALUES[0]!),
    p2 = await put(id, "client_secret", SECRET_VALUES[1]!);
  c = await one(id);
  check(
    "secrets stored: status configured, revision bumped, versions shown, no values in the list",
    !p1.error &&
      !p2.error &&
      c.status === "configured" &&
      c.config_revision === 3 &&
      c.secrets.length === 2 &&
      !JSON.stringify(await list()).includes(SECRET_VALUES[0]!) &&
      !JSON.stringify(await list()).includes(SECRET_VALUES[1]!),
    [p1.error, p2.error, c],
  );
  const tt = must(await ticket(owner.c, id, "test"), "test ticket");
  const rt = must(await admin.rpc("_bank_conn_runtime", { _ticket: tt.ticket }), "runtime");
  check(
    "server runtime decrypts exactly the stored values from the secret store",
    rt.secrets.client_id === SECRET_VALUES[0] &&
      rt.secrets.client_secret === SECRET_VALUES[1] &&
      rt.revision === c.config_revision,
  );
  check(
    "a ticket is single-use",
    /ticket invalid or expired/.test(
      err(await admin.rpc("_bank_conn_runtime", { _ticket: tt.ticket })),
    ),
  );
  const tx = must(await ticket(owner.c, id, "secret", "client_id"), "t");
  await admin
    .from("bank_secret_tickets")
    .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", tx.ticket);
  check(
    "an expired ticket is refused",
    /ticket invalid or expired/.test(
      err(
        await admin.rpc("_bank_conn_secret_put", {
          _ticket: tx.ticket,
          _value: "zzz",
        }),
      ),
    ),
  );
  const tp = must(await ticket(owner.c, id, "secret", "client_id"), "t");
  check(
    "a secret ticket cannot be used to read secrets",
    /ticket invalid or expired/.test(
      err(await admin.rpc("_bank_conn_runtime", { _ticket: tp.ticket })),
    ),
  );
  const ev = JSON.stringify(
    must(
      await admin.from("bank_events").select("action,after_data,before_data").eq("org_id", org),
      "events",
    ),
  );
  check(
    "audit records secret changes without any secret value",
    ev.includes("secret_set") && !SECRET_VALUES.some((v) => ev.includes(v)),
  );
  // 5. lifecycle
  check(
    "enabling before a passed test is refused",
    /enabled only after a passed test/.test(
      err(
        await owner.c.rpc("bank_connection_set_enabled", {
          _conn: id,
          _on: true,
        }),
      ),
    ),
  );
  must(await record(id, false), "rec fail");
  c = await one(id);
  check(
    "failed test → status error with code",
    c.status === "error" && c.last_test_code === "auth_failed",
  );
  must(await record(id, true), "rec ok");
  c = await one(id);
  check(
    "passed test on current revision → verified",
    c.status === "verified" && c.tested_revision === c.config_revision,
  );
  check(
    "verified MOCK connection can be enabled → active",
    !(await owner.c.rpc("bank_connection_set_enabled", { _conn: id, _on: true })).error &&
      (await one(id)).status === "active",
  );
  must(await record(id, false, "unavailable"), "rec fail active");
  c = await one(id);
  check(
    "an active connection that fails a later test is switched off and shown as failed",
    c.enabled === false && c.status === "error" && c.last_test_code === "unavailable",
    c,
  );
  must(await record(id, true), "rec ok again");
  const stale = await admin.rpc("_bank_conn_test_record", {
    _conn: id,
    _revision: 1,
    _ok: true,
    _code: "ok",
    _actor: owner.id,
  });
  check("a test result for an old revision is not recorded", stale.data === false);
  must(
    await owner.c.rpc("bank_connection_save", {
      ...A,
      _p: {
        id,
        bank_id: MOCK,
        name: "محاكاة OAuth",
        kind: "mock",
        auth_method: "oauth2_client_credentials",
        api_url: "https://mock.invalid/api",
        token_url: "https://mock.invalid/token",
        scopes: "read write",
      },
    }),
    "edit",
  );
  c = await one(id);
  check(
    "changing a setting bumps the revision, switches the connection off and requires a new test",
    c.enabled === false && c.status === "configured" && c.config_revision > c.tested_revision,
  );
  // 6. real banks wait for their official adapter
  const snb = must(
    await owner.c.rpc("bank_connection_save", {
      ...A,
      _p: {
        bank_id: SNB,
        name: "الأهلي — اختبار",
        kind: "api",
        auth_method: "api_key",
        api_url: "https://bank.invalid/api",
      },
    }),
    "snb",
  ) as string;
  conns.push(snb);
  must(await put(snb, "api_key", `ak-${crypto.randomUUID()}`), "snb key");
  must(await record(snb, true), "snb rec");
  check(
    "a non-MOCK bank cannot be activated without its official adapter, even if a test result exists",
    /official bank adapter/.test(
      err(
        await owner.c.rpc("bank_connection_set_enabled", {
          _conn: snb,
          _on: true,
        }),
      ),
    ),
  );
  // 7. certificates / mTLS
  must(
    await owner.c.rpc("bank_connection_save", {
      ...A,
      _p: {
        id: snb,
        bank_id: SNB,
        name: "الأهلي — اختبار",
        kind: "api",
        auth_method: "api_key",
        api_url: "https://bank.invalid/api",
        mtls_required: true,
      },
    }),
    "mtls on",
  );
  c = await one(snb);
  check(
    "mTLS required → certificate and private key become missing",
    c.missing.includes("secret:certificate") && c.missing.includes("secret:private_key"),
  );
  must(
    await put(
      snb,
      "certificate",
      "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n",
      {
        subject: "CN=t",
        issuer: "CN=t",
        serial: "01",
        fingerprint: Array(32).fill("AB").join(":"),
        not_before: "2026-01-01T00:00:00Z",
        not_after: "2026-01-02T00:00:00Z",
      },
    ),
    "cert",
  );
  must(
    await put(snb, "private_key", "-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n"),
    "key",
  );
  c = await one(snb);
  check(
    "certificate metadata stored; an expired certificate keeps the connection incomplete",
    c.cert_subject === "CN=t" &&
      c.cert_expires_at === "2026-01-02" &&
      c.missing.includes("certificate_expired") &&
      c.status === "awaiting_bank",
    c,
  );
  // 8. IP allow-lists
  const ipSave = (ips: unknown[]) =>
    owner.c.rpc("bank_connection_save", {
      ...A,
      _p: {
        id,
        bank_id: MOCK,
        name: "محاكاة OAuth",
        kind: "mock",
        auth_method: "oauth2_client_credentials",
        api_url: "https://mock.invalid/api",
        token_url: "https://mock.invalid/token",
        scopes: "read write",
        ips,
      },
    });
  check(
    "private IP range refused",
    /private or too broad/.test(
      err(await ipSave([{ direction: "outbound", cidr: "10.0.0.0/24" }])),
    ),
  );
  check(
    "too broad IP range refused",
    /private or too broad/.test(err(await ipSave([{ direction: "inbound", cidr: "8.0.0.0/8" }]))),
  );
  check(
    "invalid IP refused",
    /invalid IP address/.test(err(await ipSave([{ direction: "inbound", cidr: "999.1.1.1" }]))),
  );
  check(
    "public outbound/inbound IPs saved",
    !(
      await ipSave([
        { direction: "outbound", cidr: "203.0.113.10/32", label: "VPS" },
        { direction: "inbound", cidr: "2001:db8::/48" },
      ])
    ).error && (await one(id)).ips.length === 2,
  );
  must(
    await ipSave([{ direction: "outbound", cidr: "203.0.113.10/32", label: "VPS" }]),
    "ips reset",
  );
  // 9. notifications through the real HTTP route
  const nid = must(
    await owner.c.rpc("bank_connection_save", {
      ...A,
      _p: {
        bank_id: MOCK,
        name: "إشعارات محاكاة",
        kind: "mock",
        auth_method: "api_key",
        api_url: "https://mock.invalid/api",
        notify_enabled: true,
      },
    }),
    "notify conn",
  ) as string;
  conns.push(nid);
  must(await put(nid, "api_key", `ak-${crypto.randomUUID()}`), "api key");
  c = await one(nid);
  check(
    "notifications on → verification key required, no address yet",
    c.missing.includes("secret:notify_key") && !c.notify_token,
  );
  must(await put(nid, "notify_key", SECRET_VALUES[2]!, { source: "generated" }), "nkey");
  c = await one(nid);
  check(
    "verification key set → notification address token issued",
    !!c.notify_token && c.notify_key_source === "generated" && c.missing.length === 0,
  );
  // 8.6: a notification transaction must name an account of this group; a synthetic MOCK account receives it.
  const bban = `99${String(stamp).slice(-13)}00001`;
  let rem = 0;
  for (const d of `${bban}281000`) rem = (rem * 10 + Number(d)) % 97;
  const IBAN = `SA${String(98 - rem).padStart(2, "0")}${bban}`;
  must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "MOCK",
        iban: IBAN,
        beneficiary: "حساب محاكاة",
        synthetic: true,
      },
    }),
    "mock account",
  );
  const body = JSON.stringify({
    transactions: [
      {
        direction: "in",
        amount: "100.00",
        currency: "SAR",
        bankTxnId: `N-${stamp}`,
        valueDate: "2026-12-10",
        account: { iban: IBAN },
      },
    ],
  });
  const post = async (
    token: string,
    opts: { key?: string; ts?: number; delivery?: string; raw?: string } = {},
  ) => {
    const ts = opts.ts ?? Math.floor(Date.now() / 1000);
    const raw = opts.raw ?? body;
    const r = await fetch(`${APP}/api/public/bank/notify/${token}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Rikaz-Delivery": opts.delivery ?? `d-${stamp}`,
        "X-Rikaz-Timestamp": String(ts),
        "X-Rikaz-Signature": await mockSignature(opts.key ?? SECRET_VALUES[2]!, ts, body),
      },
      body: raw,
    });
    return {
      status: r.status,
      body: await r.json().catch(() => null),
    };
  };
  const n1 = await post(c.notify_token),
    n2 = await post(c.notify_token);
  check(
    "signed notification accepted once; the same delivery again is a duplicate",
    n1.status === 200 &&
      n1.body?.status === "accepted" &&
      n2.status === 200 &&
      n2.body?.status === "duplicate",
    [n1, n2],
  );
  check(
    "wrong key refused",
    (await post(c.notify_token, { key: "wrong", delivery: `d2-${stamp}` })).status === 401,
  );
  check(
    "tampered body refused",
    (await post(c.notify_token, { raw: body + " ", delivery: `d3-${stamp}` })).status === 401,
  );
  check(
    "stale timestamp refused",
    (
      await post(c.notify_token, {
        ts: Math.floor(Date.now() / 1000) - 900,
        delivery: `d4-${stamp}`,
      })
    ).status === 401,
  );
  check(
    "unknown address refused with the same answer",
    (await post(crypto.randomUUID())).status === 401,
  );
  const del = must(
    await admin
      .from("bank_notification_deliveries")
      .select("delivery_id,txn_count,payload_sha256")
      .eq("connection_id", nid),
    "deliveries",
  ) as unknown[];
  check(
    "exactly one delivery recorded with its hash and transaction count, no raw body",
    del.length === 1 && del[0].txn_count === 1 && /^[0-9a-f]{64}$/.test(del[0].payload_sha256),
  );
  check(
    "delivery records are append-only",
    /append-only/.test(
      err(await admin.from("bank_notification_deliveries").delete().eq("connection_id", nid)),
    ),
  );
  must(
    await owner.c.rpc("bank_connection_save", {
      ...A,
      _p: {
        id: nid,
        bank_id: MOCK,
        name: "إشعارات محاكاة",
        kind: "mock",
        auth_method: "api_key",
        api_url: "https://mock.invalid/api",
        notify_enabled: true,
        ips: [{ direction: "inbound", cidr: "198.51.100.0/24" }],
      },
    }),
    "inbound",
  );
  check(
    "inbound IP list enforced: a caller outside it is refused",
    (await post(c.notify_token, { delivery: `d5-${stamp}` })).status === 403,
  );
  must(
    await owner.c.rpc("bank_connection_save", {
      ...A,
      _p: {
        id: nid,
        bank_id: MOCK,
        name: "إشعارات محاكاة",
        kind: "mock",
        auth_method: "api_key",
        api_url: "https://mock.invalid/api",
        notify_enabled: true,
        ips: [],
      },
    }),
    "inbound clear",
  );
  // 10. emergency stops
  check(
    "suspension needs a reason",
    /suspension reason/.test(
      err(
        await owner.c.rpc("bank_connection_suspend", {
          _conn: nid,
          _on: true,
          _reason: "",
        }),
      ),
    ),
  );
  must(
    await owner.c.rpc("bank_connection_suspend", {
      _conn: nid,
      _on: true,
      _reason: "اختبار إيقاف طارئ",
    }),
    "suspend",
  );
  check(
    "suspended: status suspended, notifications deferred with 503 (bank retries, nothing lost), test ticket refused",
    (await one(nid)).status === "suspended" &&
      (await post(c.notify_token, { delivery: `d6-${stamp}` })).status === 503 &&
      /halted/.test(err(await ticket(owner.c, nid, "test"))),
  );
  must(await owner.c.rpc("bank_connection_suspend", { _conn: nid, _on: false }), "resume");
  check(
    "resumed: notifications accepted again",
    (await post(c.notify_token, { delivery: `d7-${stamp}` })).body?.status === "accepted",
  );
  check(
    "only a platform admin can halt all connections",
    /not allowed/.test(err(await owner.c.rpc("bank_platform_halt", { _on: true }))),
  );
  must(
    await admin.from("bank_runtime").insert({ key: "connections_halted", value: true }),
    "halt on",
  );
  try {
    check(
      "platform halt: notifications deferred with 503 and test tickets refused",
      (await post(c.notify_token, { delivery: `d8-${stamp}` })).status === 503 &&
        /halted/.test(err(await ticket(owner.c, id, "test"))),
    );
  } finally {
    await admin.from("bank_runtime").delete().eq("key", "connections_halted");
  }
  // 11. clearing a secret removes it from the secret store
  const before = must(
    await admin
      .from("bank_connection_secrets")
      .select("vault_id")
      .eq("connection_id", id)
      .eq("kind", "client_secret")
      .single(),
    "vid",
  ).vault_id;
  must(
    await owner.c.rpc("bank_connection_secret_clear", {
      _conn: id,
      _kind: "client_secret",
    }),
    "clear",
  );
  c = await one(id);
  const tt2 = must(await ticket(owner.c, id, "test"), "tt2");
  const rt2 = must(await admin.rpc("_bank_conn_runtime", { _ticket: tt2.ticket }), "rt2");
  check(
    "cleared secret: back to awaiting bank data, value gone from the secret store",
    c.status === "awaiting_bank" &&
      c.missing.includes("secret:client_secret") &&
      !rt2.secrets.client_secret &&
      !!before,
  );
  console.log(`\n${ok} passed, ${bad} failed`);
} finally {
  for (const id of conns) {
    const r = ((
      await admin.from("bank_connection_secrets").select("kind,vault_id").eq("connection_id", id)
    ).data ?? []) as unknown[];
    for (const s of r) {
      await admin
        .from("bank_connection_secrets")
        .delete()
        .eq("connection_id", id)
        .eq("kind", s.kind);
      await admin
        .schema("vault")
        .from("secrets")
        .delete()
        .eq("id", s.vault_id)
        .then(
          () => undefined,
          () => undefined,
        );
    }
    for (const t of ["bank_connection_ips", "bank_secret_tickets", "bank_connection_accounts"])
      await admin.from(t).delete().eq("connection_id", id);
    await admin.from("bank_connections").delete().eq("id", id);
  }
  for (const o of orgs) await run.purgeOrg(o).catch((e) => console.log("purge", o, e.message));
  for (const u of run.users) await admin.auth.admin.deleteUser(u).catch(() => undefined);
}
if (bad) process.exitCode = 1;
