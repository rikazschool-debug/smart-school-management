import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "fs";
import { spawn, execFileSync } from "child_process";
import { TestRun } from "./lib/test-run";
import { runSyncTurn, type SyncRpc } from "../src/lib/banking/sync.server";
import { adapterFor, mockSignature } from "../src/lib/banking/adapters";
import { parseCertificatePem } from "../src/lib/banking/connection-crypto";
import { assertTestUrl } from "./lib/cleanup-policy";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const sk = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!url || !sk) throw new Error("test credentials missing");
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const pk = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const a = createClient(url, sk, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = new TestRun(a, "bank-87");
const rpc: SyncRpc = async <T>(fn: string, args: Record<string, unknown>) => {
  const r = await a.rpc(fn, args);
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};
const must = (r: unknown, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
const results: { id: string; name: string; pass: boolean; detail?: unknown }[] = [];
const check = (id: string, name: string, pass: boolean, detail?: unknown) => {
  results.push({ id, name, pass, ...(!pass ? { detail } : {}) });
  console.log(pass ? "PASS" : "FAIL", id, name, ...(!pass ? [JSON.stringify(detail)] : []));
  if (process.env["P87_OUT"])
    writeFileSync(
      process.env["P87_OUT"],
      JSON.stringify({ at: new Date().toISOString(), partial: true, results }, null, 2),
    );
};
const F = "/tmp/browser/bank87/fixture.json";
const stamp = Date.now();
const pw = "Test-" + crypto.randomUUID();
const conns: string[] = [],
  orgs: string[] = [];
let retained = false;
const client = () =>
  createClient(url, pk, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (h.get("Authorization") === `Bearer ${pk}`) h.delete("Authorization");
        h.set("apikey", pk);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
async function cleanup() {
  for (const c of conns) {
    await a.from("bank_sync_mock_fixtures").delete().eq("connection_id", c);
    await a.from("bank_sync_schedules").delete().eq("connection_id", c);
    const ss = must(
      await a.from("bank_connection_secrets").select("kind,vault_id").eq("connection_id", c),
      "secrets",
    );
    for (const s of ss) {
      if (!/^[0-9a-f-]{36}$/.test(s.vault_id)) throw new Error("invalid synthetic vault reference");
      execFileSync(
        "psql",
        [
          process.env["RIKAZ_TEST_DB_URL"] ?? "",
          "-X",
          "-v",
          "ON_ERROR_STOP=1",
          "-q",
          "-c",
          `begin;delete from bank_connection_secrets where connection_id='${c}' and vault_id='${s.vault_id}';delete from vault.secrets where id='${s.vault_id}';commit;`,
        ],
        { stdio: "ignore" },
      );
    }
    for (const t of ["bank_connection_ips", "bank_secret_tickets"])
      await a.from(t).delete().eq("connection_id", c);
  }
  for (const o of orgs) await run.purgeOrg(o);
  for (const u of run.users) await a.auth.admin.deleteUser(u);
}
if (process.argv.includes("--teardown")) {
  if (!existsSync(F)) throw new Error("no fixture");
  const f = JSON.parse(readFileSync(F, "utf8"));
  conns.push(...f.conns);
  orgs.push(...f.orgs);
  for (const s of f.schools) run.addSchool(s);
  for (const u of f.users) run.addUser(u);
  await cleanup();
  rmSync(F);
  console.log("teardown complete");
  process.exit(0);
}
async function user(tag: string) {
  const email = `bank87-${tag}-${stamp}@rikaz.test`;
  const u = must(
    await a.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: tag },
    }),
    "create user",
  ).user;
  if (!u) throw new Error("missing user");
  run.addUser(u.id);
  const c = client();
  must(await c.auth.signInWithPassword({ email, password: pw }), "login");
  return { id: u.id, email, c };
}
function iban(n: number) {
  const bb = `99${String(stamp).slice(-13)}${String(n).padStart(5, "0")}`;
  let r = 0;
  for (const d of `${bb}281000`) r = (r * 10 + Number(d)) % 97;
  return `SA${String(98 - r).padStart(2, "0")}${bb}`;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
try {
  const owner = await user("owner"),
    other = await user("outsider");
  const o = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار مزامنة 8.7 ${stamp}`,
      _school_name: "فرع مزامنة اصطناعي",
    }),
    "org",
  ) as string;
  orgs.push(o);
  const ox = must(
    await other.c.rpc("create_organization", {
      _org_name: `اختبار عزل مزامنة ${stamp}`,
      _school_name: "فرع خارجي",
    }),
    "orgx",
  ) as string;
  orgs.push(ox);
  const school = must(await a.from("schools").select("id").eq("org_id", o).single(), "school").id;
  const sx = must(await a.from("schools").select("id").eq("org_id", ox).single(), "schoolx").id;
  run.addSchool(school);
  run.addSchool(sx);
  const banks = must(await a.from("banks").select("id,code").is("org_id", null), "banks");
  const mock = banks.find((b) => b.code === "MOCK");
  const pending = banks.find((b) => b.code === "SNB");
  if (!mock || !pending) throw new Error("banks missing");
  const IB = iban(1),
    IBX = iban(2);
  const acc = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: school,
        bank: "MOCK",
        iban: IB,
        beneficiary: "مزامنة تجريبية",
        synthetic: true,
      },
    }),
    "account",
  ) as string;
  const ax = must(
    await other.c.rpc("bank_account_save", {
      _p: {
        school_id: sx,
        bank: "MOCK",
        iban: IBX,
        beneficiary: "حساب خارجي",
        synthetic: true,
      },
    }),
    "accountx",
  ) as string;
  const key = "synthetic-" + crypto.randomUUID();
  const conn = must(
    await owner.c.rpc("bank_connection_save", {
      _org: o,
      _p: {
        bank_id: mock.id,
        name: "اتصال مزامنة 8.7",
        kind: "mock",
        auth_method: "api_key",
        api_url: "https://mock.invalid",
        notify_enabled: true,
        accounts: [acc],
      },
    }),
    "connection",
  ) as string;
  conns.push(conn);
  async function put(kind: string, value: string, meta: unknown = {}) {
    const t = must(
      await owner.c.rpc("bank_connection_ticket", {
        _conn: conn,
        _purpose: "secret",
        _kind: kind,
      }),
      "ticket",
    );
    return rpc("_bank_conn_secret_put", {
      _ticket: t.ticket,
      _value: value,
      _meta: meta,
    });
  }
  await put("api_key", "synthetic-ak-" + crypto.randomUUID());
  await put("notify_key", key, { source: "bank_issued" });
  const ticket = must(
    await owner.c.rpc("bank_connection_ticket", {
      _conn: conn,
      _purpose: "test",
    }),
    "test ticket",
  );
  const rt = await rpc<unknown>("_bank_conn_runtime", { _ticket: ticket.ticket });
  const { loadRuntime: _unused } = await import("../src/lib/banking/connections.server");
  const runtime = {
    connectionId: conn,
    bankCode: "MOCK",
    kind: "mock" as const,
    environment: "test" as const,
    authMethod: "api_key" as const,
    mtlsRequired: false,
    apiUrl: "https://mock.invalid",
    tokenUrl: null,
    sftpHost: null,
    sftpPort: null,
    scopes: null,
    certExpiresAt: null,
    missing: rt.missing,
    secrets: rt.secrets,
  };
  const test = await adapterFor("MOCK").testConnection(runtime);
  const recorded = await rpc<boolean>("_bank_conn_test_record", {
    _conn: conn,
    _revision: rt.revision,
    _ok: test.ok,
    _code: test.code,
    _actor: owner.id,
  });
  check(
    "A031",
    "MOCK runtime loaded through a one-time owner ticket; actual adapter connection test recorded on the current revision",
    test.ok && recorded,
  );
  const no = await adapterFor("SNB").testConnection({
    ...runtime,
    bankCode: "SNB",
  });
  check(
    "A032",
    "unimplemented bank adapter fails closed (no network call)",
    !no.ok && no.code === "adapter_pending",
  );
  must(
    await owner.c.rpc("bank_connection_set_enabled", {
      _conn: conn,
      _on: true,
    }),
    "enable",
  );
  const tx = (id: string, extra: Record<string, unknown> = {}) => ({
    bankTxnId: `${id}-${stamp}`,
    source: "mock",
    amount: "10.01",
    currency: "SAR",
    direction: "in",
    valueDate: new Date().toISOString().slice(0, 10),
    account: { iban: IB },
    raw: {},
    ...extra,
  });
  const fixture = async (transactions: unknown[], extra: Record<string, unknown> = {}) =>
    must(
      await a.from("bank_sync_mock_fixtures").upsert({
        connection_id: conn,
        account_id: acc,
        transactions,
        page_size: 2,
        failure_code: null,
        fail_attempts: 0,
        delay_ms: 0,
        ...extra,
      }),
      "fixture",
    );
  const job = async () =>
    must(
      await owner.c.rpc("bank_sync_request", {
        _conn: conn,
        _account: acc,
        _from: "2026-12-01",
        _to: "2026-12-10",
      }),
      "request",
    ) as string;
  const row = async (id: string) =>
    must(await a.from("bank_sync_jobs").select("*").eq("id", id).single(), "job");
  const rows = async () =>
    must(
      await a
        .from("bank_transactions")
        .select("id,bank_txn_id,amount,needs_review")
        .eq("account_id", acc),
      "transactions",
    );
  await fixture([tx("manual1"), tx("manual2"), tx("manual3")]);
  const j33 = await job();
  const s33a = await runSyncTurn("test", j33, rpc),
    s33b = await runSyncTurn("test", j33, rpc);
  const r33 = await row(j33);
  check(
    "A033",
    "manual read-only pull saves three exact-decimal movements through the existing engine over two pages",
    s33a.state === "queued" &&
      s33b.state === "completed" &&
      r33.created_count === 3 &&
      r33.received === 3 &&
      (await rows()).length === 3,
    { s33a, s33b, r33 },
  );
  await fixture([tx("scheduled")]);
  must(
    await owner.c.rpc("bank_sync_schedule_save", {
      _conn: conn,
      _enabled: true,
      _minutes: 1,
      _warning_days: 30,
    }),
    "schedule",
  );
  const child = spawn("bun", ["scripts/bank-sync-worker.ts"], {
    env: { ...process.env, BANK_SYNC_TICKS: "2" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "",
    errors = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (errors += x));
  const exit = await new Promise<number | null>((resolve) => child.on("exit", resolve));
  const scheduled = must(
    await a
      .from("bank_sync_jobs")
      .select("id,state,origin")
      .eq("connection_id", conn)
      .eq("origin", "scheduled"),
    "scheduled",
  );
  check(
    "A034",
    "a real two-tick local scheduler process claims scheduled work and completes it (not just saved schedule fields)",
    exit === 0 && scheduled.some((j) => j.state === "completed") && out.includes('"tick":2'),
    { exit, out, errors },
  );
  must(
    await owner.c.rpc("bank_sync_schedule_save", {
      _conn: conn,
      _enabled: false,
    }),
    "schedule off",
  );
  await fixture([tx("parallel")], { delay_ms: 1000 });
  const requests = await Promise.all(
    Array.from({ length: 10 }, () =>
      owner.c.rpc("bank_sync_request", {
        _conn: conn,
        _account: acc,
        _from: "2026-12-01",
        _to: "2026-12-10",
      }),
    ),
  );
  const successes = requests.filter((r) => !r.error);
  const j35 = successes[0]?.data;
  if (!j35) throw new Error("no concurrent job");
  const turns = await Promise.all(
    Array.from({ length: 10 }, () => runSyncTurn("test", j35 as string, rpc)),
  );
  check(
    "A035",
    "10 concurrent requests give one account job; 10 workers produce one completed page and one bank movement",
    successes.length === 1 &&
      turns.filter((r) => r.state === "completed").length === 1 &&
      (await rows()).filter((t) => t.bank_txn_id === `parallel-${stamp}`).length === 1,
    turns,
  );
  const connRow = must(
    await owner.c.rpc("bank_connections_list", { _org: o }),
    "list",
  ).connections.find((c) => c.id === conn);
  const raw = JSON.stringify({ transactions: [tx("cross-source")] });
  const ts = Math.floor(Date.now() / 1000);
  const response = await fetch(
    `http://localhost:8080/api/public/bank/notify/${connRow.notify_token}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Rikaz-Delivery": `sync-${stamp}`,
        "X-Rikaz-Timestamp": String(ts),
        "X-Rikaz-Signature": await mockSignature(key, ts, raw),
      },
      body: raw,
    },
  );
  const inbound = await response.json();
  const csv = await rpc<unknown>("_bank_txn_ingest", {
    _account: acc,
    _p: {
      source: "csv",
      source_key: `csv-${stamp}`,
      bank_txn_id: `cross-source-${stamp}`,
      direction: "in",
      amount: "10.01",
      currency: "SAR",
    },
  });
  await fixture([tx("cross-source")]);
  const j36 = await job();
  const s36 = await runSyncTurn("test", j36, rpc);
  const t36 = (await rows()).find((t) => t.bank_txn_id === `cross-source-${stamp}`);
  const sources = must(
    await a
      .from("bank_transaction_sources")
      .select("source,source_key")
      .eq("transaction_id", t36.id),
    "sources",
  );
  check(
    "A036",
    "signed notification + CSV + pulled movement share one transaction with three linked sources",
    response.status === 200 &&
      inbound.created === 1 &&
      csv.duplicate &&
      s36.duplicates === 1 &&
      (await rows()).filter((t) => t.bank_txn_id === `cross-source-${stamp}`).length === 1 &&
      sources.length === 3,
    { s36, sources },
  );
  await fixture([tx("atomic1"), tx("atomic2")]);
  const j37 = await job();
  const claim37 = await rpc<unknown>("_bank_sync_claim", {
    _environment: "test",
    _job: j37,
  });
  const before = (await rows()).length;
  let refusal = "";
  try {
    await rpc("_bank_sync_commit", {
      _job: j37,
      _lease: claim37.lease_token,
      _page: 0,
      _next: "2",
      _txns: [
        {
          bank_txn_id: `atomic1-${stamp}`,
          direction: "in",
          amount: "10.01",
          currency: "SAR",
          account: { iban: IB },
        },
        {
          bank_txn_id: `bad-${stamp}`,
          direction: "in",
          amount: "10.01",
          currency: "USD",
          account: { iban: IB },
        },
      ],
    });
  } catch (e) {
    refusal = (e as Error).message;
  }
  const after37 = await row(j37);
  check(
    "A037",
    "a bad second movement rolls back the first, counters and cursor; checkpoint remains unchanged",
    refusal.includes("invalid_payload") &&
      after37.cursor === null &&
      after37.page_no === 0 &&
      after37.received === 0 &&
      (await rows()).length === before,
    { refusal, page: after37.page_no },
  );
  must(
    await a
      .from("bank_sync_jobs")
      .update({ lease_until: new Date(Date.now() - 1000).toISOString() })
      .eq("id", j37),
    "expire failed attempt",
  );
  await runSyncTurn("test", j37, rpc);
  await fixture([tx("resume1"), tx("resume2"), tx("resume3"), tx("resume4")]);
  const j38 = await job();
  await runSyncTurn("test", j38, rpc);
  const cp = await row(j38);
  const old = await rpc<unknown>("_bank_sync_claim", {
    _environment: "test",
    _job: j38,
  });
  must(
    await a
      .from("bank_sync_jobs")
      .update({ lease_until: new Date(Date.now() - 1000).toISOString() })
      .eq("id", j38),
    "simulate death",
  );
  const resumed = await runSyncTurn("test", j38, rpc);
  let stale = "";
  try {
    await rpc("_bank_sync_commit", {
      _job: j38,
      _lease: old.lease_token,
      _page: 1,
      _txns: [],
      _next: null,
    });
  } catch (e) {
    stale = (e as Error).message;
  }
  const rr38 = await row(j38);
  check(
    "A038",
    "worker dies after a persisted page; next worker resumes the same cursor; old worker fenced; four movements exactly once",
    cp.cursor === "2" &&
      cp.page_no === 1 &&
      resumed.state === "completed" &&
      rr38.received === 4 &&
      rr38.created_count === 4 &&
      stale.includes("lease_lost"),
    { cp: cp.page_no, resumed, stale },
  );
  await fixture([tx("retry")], {
    failure_code: "unavailable",
    fail_attempts: 1,
  });
  const j39 = await job();
  const retry = await runSyncTurn("test", j39, rpc);
  const r39 = await row(j39);
  const early = await runSyncTurn("test", j39, rpc);
  const ms = new Date(r39.next_attempt_at).getTime() - Date.now();
  await wait(Math.max(0, ms) + 200);
  const recovered = await runSyncTurn("test", j39, rpc);
  check(
    "A039",
    "temporary failure schedules bounded jittered backoff; early worker does nothing; actual due-time retry recovers",
    retry.state === "retry" &&
      early.state === "idle" &&
      ms >= 28000 &&
      ms <= 40000 &&
      recovered.state === "completed" &&
      (await row(j39)).created_count === 1,
    { retry, early, waitMs: ms, recovered },
  );
  await fixture([tx("authfix")], {
    failure_code: "auth_failed",
    fail_attempts: 10,
  });
  const j40 = await job();
  const permanent = await runSyncTurn("test", j40, rpc);
  const again = await runSyncTurn("test", j40, rpc);
  check(
    "A040",
    "permanent authentication failure stops automatically after one attempt, without retry",
    permanent.state === "failed" && again.state === "idle" && (await row(j40)).attempt === 1,
    { permanent, again },
  );
  const monitor = must(await owner.c.rpc("bank_sync_monitor", { _conn: conn }), "monitor");
  check(
    "A041",
    "owner monitor reads per-run counts, attempts, safe errors and append-only page/claim/failure events",
    monitor.jobs.some((j) => j.id === j38 && j.created_count === 4) &&
      monitor.events.some((e) => e.action === "claimed") &&
      monitor.events.some((e) => e.code === "auth_failed") &&
      !JSON.stringify(monitor).includes(key) &&
      !JSON.stringify(monitor).includes("lease_token"),
    { jobs: monitor.jobs.length, events: monitor.events.length },
  );
  check(
    "A042",
    "temporary and permanent sync failures create local deduplicated alerts with categorical codes",
    monitor.alerts.some((x) => x.code === "unavailable") &&
      monitor.alerts.some((x) => x.code === "auth_failed"),
    monitor.alerts,
  );
  mkdirSync("/tmp/bank87/cert", { recursive: true });
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-nodes",
      "-newkey",
      "rsa:2048",
      "-keyout",
      "/tmp/bank87/cert/key.pem",
      "-out",
      "/tmp/bank87/cert/cert.pem",
      "-days",
      "10",
      "-subj",
      "/CN=rikaz-87-test",
    ],
    { stdio: "ignore" },
  );
  const pem = readFileSync("/tmp/bank87/cert/cert.pem", "utf8"),
    ci = await parseCertificatePem(pem);
  await put("certificate", pem, {
    subject: ci.subject,
    issuer: ci.issuer,
    serial: ci.serial,
    fingerprint: ci.fingerprint,
    not_before: ci.notBefore,
    not_after: ci.notAfter,
  });
  rmSync("/tmp/bank87/cert", { recursive: true });
  await rpc("_bank_sync_tick", { _environment: "test" });
  await rpc("_bank_sync_tick", { _environment: "test" });
  const alerts43 = must(
    await a
      .from("bank_sync_alerts")
      .select("id,code")
      .eq("connection_id", conn)
      .eq("kind", "certificate"),
    "cert alerts",
  );
  check(
    "A043",
    "a valid certificate expiring in 10 days triggers the default 30-day local warning once across two ticks",
    alerts43.length === 1 && alerts43[0].code === "certificate_expiring",
    alerts43,
  );
  // Secret change invalidates activation by existing 8.5 rules; retest before operation.
  async function activate() {
    const t = must(
      await owner.c.rpc("bank_connection_ticket", {
        _conn: conn,
        _purpose: "test",
      }),
      "retest ticket",
    );
    const r = await rpc<unknown>("_bank_conn_runtime", { _ticket: t.ticket });
    await rpc("_bank_conn_test_record", {
      _conn: conn,
      _revision: r.revision,
      _ok: true,
      _code: "ok",
      _actor: owner.id,
    });
    must(
      await owner.c.rpc("bank_connection_set_enabled", {
        _conn: conn,
        _on: true,
      }),
      "reenable",
    );
  }
  await activate();
  await fixture([tx("stopped")]);
  const j44 = await job();
  const claim = await rpc<unknown>("_bank_sync_claim", {
    _environment: "test",
    _job: j44,
  });
  must(
    await owner.c.rpc("bank_connection_suspend", {
      _conn: conn,
      _on: true,
      _reason: "اختبار طوارئ 8.7",
    }),
    "suspend",
  );
  let stopped = "";
  try {
    await rpc("_bank_sync_commit", {
      _job: j44,
      _lease: claim.lease_token,
      _page: 0,
      _txns: [],
      _next: null,
    });
  } catch (e) {
    stopped = (e as Error).message;
  }
  const denied = await owner.c.rpc("bank_sync_request", {
    _conn: conn,
    _account: acc,
    _from: "2026-12-01",
    _to: "2026-12-10",
  });
  const paused = await row(j44);
  must(await owner.c.rpc("bank_connection_suspend", { _conn: conn, _on: false }), "resume conn");
  await activate();
  const centralSQL = `begin;insert into platform_admins(user_id) values('${owner.id}') on conflict do nothing;select set_config('request.jwt.claim.sub','${owner.id}',true);select bank_platform_halt(true);do $$begin if not _bank_halted() then raise exception 'central not halted';end if;if _bank_sync_tick('test')<>0 then raise exception 'scheduler not halted';end if;begin perform bank_sync_resume('${j44}');raise exception 'resume bypass';exception when insufficient_privilege then null;end;end$$;select bank_platform_halt(false);rollback;`;
  let central = false;
  try {
    execFileSync(
      "psql",
      [
        process.env["RIKAZ_TEST_DB_URL"] ?? "",
        "-X",
        "-v",
        "ON_ERROR_STOP=1",
        "-q",
        "-c",
        centralSQL,
      ],
      { stdio: "pipe" },
    );
    central = true;
  } catch {
    central = false;
  }
  check(
    "A044",
    "individual stop fences in-flight lease and new work; central-stop RPC blocks scheduler/resume in a rolled-back administrative test",
    paused.state === "paused" && stopped.includes("lease_lost") && !!denied.error && central,
    { state: paused.state, stopped, central },
  );
  const unauth = await other.c.rpc("bank_sync_resume", { _job: j44 });
  must(await owner.c.rpc("bank_sync_resume", { _job: j44 }), "resume job");
  const ok45 = await runSyncTurn("test", j44, rpc);
  await fixture([tx("auth-current")], {
    failure_code: "auth_failed",
    fail_attempts: 10,
  });
  const freshFailure = await job();
  await runSyncTurn("test", freshFailure, rpc);
  await fixture([tx("auth-current")]);
  must(await owner.c.rpc("bank_sync_resume", { _job: freshFailure }), "fix auth");
  await runSyncTurn("test", freshFailure, rpc);
  const ev = must(await a.from("bank_events").select("action,actor").eq("entity_id", j44), "audit");
  check(
    "A045",
    "only owner resumes retained jobs after connection enable; resume is audited; permanent-failure reprocessing is explicit",
    !!unauth.error &&
      ok45.state === "completed" &&
      ev.some((e) => e.action === "sync_resume" && e.actor === owner.id) &&
      (await row(freshFailure)).state === "completed",
    { ok45, audit: ev },
  );
  check(
    "SEC-ACCOUNT",
    "cannot request a linked-account pull for another group",
    !!(
      await owner.c.rpc("bank_sync_request", {
        _conn: conn,
        _account: ax,
        _from: "2026-12-01",
        _to: "2026-12-10",
      })
    ).error,
  );
  check(
    "SEC-ORG",
    "other group cannot read monitoring or edit schedules",
    !!(await other.c.rpc("bank_sync_monitor", { _conn: conn })).error &&
      !!(
        await other.c.rpc("bank_sync_schedule_save", {
          _conn: conn,
          _enabled: true,
        })
      ).error,
  );
  check(
    "SEC-SERVICE",
    "signed-in owner cannot call internal worker RPC or read/write queue tables",
    !!(await owner.c.rpc("_bank_sync_claim", { _environment: "test" })).error &&
      !!(await owner.c.from("bank_sync_jobs").select("*").limit(1)).error &&
      !!(await owner.c.from("bank_sync_schedules").insert({ connection_id: conn })).error,
  );
  check(
    "SEC-AUDIT",
    "service-role modification of append-only worker events is refused",
    !!(await a.from("bank_sync_events").update({ action: "rewrite" }).eq("job_id", j44)).error &&
      !!(await a.from("bank_sync_alerts").delete().eq("connection_id", conn)).error,
  );
  const collect = await a
    .from("sf_collections")
    .select("id", { count: "exact", head: true })
    .eq("org_id", o);
  check(
    "NO-PAYMENT",
    "sync worker never creates a collection, receipt or automatic financial settlement",
    collect.count === 0 &&
      !(
        await a
          .from("bank_collection_links")
          .select("id", { count: "exact", head: true })
          .in(
            "transaction_id",
            (await rows()).map((t) => t.id),
          )
      ).count,
  );
  if (process.argv.includes("--keep")) {
    mkdirSync("/tmp/browser/bank87", { recursive: true });
    const session = (await owner.c.auth.getSession()).data.session;
    writeFileSync(
      F,
      JSON.stringify({
        org: o,
        orgs,
        conns,
        conn,
        acc,
        schools: [school, sx],
        users: [owner.id, other.id],
        email: owner.email,
        pw,
        session,
        iban: IB,
      }),
    );
    retained = true;
    console.log("isolated browser fixture retained");
  }
} finally {
  if (!retained) await cleanup();
}
const passed = results.filter((r) => r.pass).length;
console.log(`${passed}/${results.length} passed`);
if (process.env["P87_OUT"])
  writeFileSync(
    process.env["P87_OUT"],
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passed,
        failed: results.length - passed,
        results,
      },
      null,
      2,
    ),
  );
if (passed !== results.length) process.exitCode = 1;
