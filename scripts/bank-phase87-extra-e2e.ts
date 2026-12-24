import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "fs";
import { runSyncTurn, type SyncRpc } from "../src/lib/banking/sync.server";
import { assertTestUrl } from "./lib/cleanup-policy";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!url || !key) throw new Error("missing test credentials");
const f = JSON.parse(readFileSync("/tmp/browser/bank87/fixture.json", "utf8"));
const a = createClient(url, key, { auth: { persistSession: false } });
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
const c = createClient(url, pk, {
  auth: { persistSession: false },
  global: {
    fetch: (i, n) => {
      const h = new Headers(n?.headers);
      if (h.get("Authorization") === `Bearer ${pk}`) h.delete("Authorization");
      h.set("apikey", pk);
      return fetch(i, { ...n, headers: h });
    },
  },
});
const login = await c.auth.signInWithPassword({
  email: f.email,
  password: f.pw,
});
if (login.error) throw login.error;
const must = (r: unknown) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};
const rpc: SyncRpc = async <T>(fn: string, args: Record<string, unknown>) =>
  must(await a.rpc(fn, args)) as T;
const results: unknown[] = [];
const check = (id: string, name: string, pass: boolean) => {
  results.push({ id, name, pass });
  console.log(pass ? "PASS" : "FAIL", id, name);
};
const request = () =>
  c
    .rpc("bank_sync_request", {
      _conn: f.conn,
      _account: f.acc,
      _from: "2026-12-01",
      _to: "2026-12-10",
    })
    .then(must);
const row = (id: string) => a.from("bank_sync_jobs").select("*").eq("id", id).single().then(must);
const fix = (extra: unknown) =>
  a
    .from("bank_sync_mock_fixtures")
    .update({ failure_code: null, fail_attempts: 0, delay_ms: 0, ...extra })
    .eq("connection_id", f.conn)
    .then(must);
await fix({ failure_code: "unavailable", fail_attempts: 10 });
const job = await request();
const turns = [];
for (let i = 0; i < 5; i++) {
  turns.push(await runSyncTurn("test", job, rpc));
  if (i < 4)
    must(
      await a
        .from("bank_sync_jobs")
        .update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() })
        .eq("id", job),
    );
}
const final = await row(job);
check(
  "RETRY-CAP",
  "five transient attempts maximum; final failure is not claimed again",
  final.attempt === 5 &&
    final.state === "failed" &&
    (await runSyncTurn("test", job, rpc)).state === "idle",
);
await fix({});
must(await c.rpc("bank_sync_resume", { _job: job }));
await runSyncTurn("test", job, rpc);
await fix({ delay_ms: 1800 });
const stopJob = await request();
const work = runSyncTurn("test", stopJob, rpc);
await new Promise((r) => setTimeout(r, 500));
must(
  await c.rpc("bank_connection_suspend", {
    _conn: f.conn,
    _on: true,
    _reason: "اختبار إيقاف عامل جارٍ",
  }),
);
const stopped = await work;
check(
  "STOP-IN-FLIGHT",
  "individual stop while actual worker is running fences its result; page and cursor remain untouched",
  (await row(stopJob)).state === "paused" &&
    (await row(stopJob)).page_no === 0 &&
    stopped.state === "lease_lost",
);
must(await c.rpc("bank_connection_suspend", { _conn: f.conn, _on: false }));
must(await c.rpc("bank_connection_set_enabled", { _conn: f.conn, _on: true }));
await fix({});
must(await c.rpc("bank_sync_resume", { _job: stopJob }));
await runSyncTurn("test", stopJob, rpc);
const conn = must(await c.rpc("bank_connections_list", { _org: f.org })).connections.find(
  (x) => x.id === f.conn,
);
const ib = (n: number) => {
  const bb = `99${String(Date.now()).slice(-13)}${String(n).padStart(5, "0")}`;
  let r = 0;
  for (const d of `${bb}281000`) r = (r * 10 + Number(d)) % 97;
  return `SA${String(98 - r).padStart(2, "0")}${bb}`;
};
const account = must(
  await c.rpc("bank_account_save", {
    _p: {
      school_id: f.schools[0],
      bank: "MOCK",
      iban: ib(9),
      beneficiary: "حساب غير مرتبط",
      synthetic: true,
    },
  }),
);
check(
  "UNLINKED-ACCOUNT",
  "same bank and same group do not authorize pulling an account absent from this connection",
  !!(
    await c.rpc("bank_sync_request", {
      _conn: f.conn,
      _account: account,
      _from: "2026-12-01",
      _to: "2026-12-10",
    })
  ).error,
);
const cx = must(
  await c.rpc("bank_connection_save", {
    _org: f.org,
    _p: {
      bank_id: conn.bank_id,
      name: "اتصال ثانٍ لنفس الحساب",
      kind: "mock",
      auth_method: "api_key",
      api_url: "https://mock.invalid",
      accounts: [f.acc],
    },
  }),
);
f.conns.push(cx);
writeFileSync("/tmp/browser/bank87/fixture.json", JSON.stringify(f));
const ticket = must(
  await c.rpc("bank_connection_ticket", {
    _conn: cx,
    _purpose: "secret",
    _kind: "api_key",
  }),
);
await rpc("_bank_conn_secret_put", {
  _ticket: ticket.ticket,
  _value: "synthetic-extra",
  _meta: {},
});
const t = must(await c.rpc("bank_connection_ticket", { _conn: cx, _purpose: "test" }));
const runtime = await rpc<unknown>("_bank_conn_runtime", { _ticket: t.ticket });
await rpc("_bank_conn_test_record", {
  _conn: cx,
  _revision: runtime.revision,
  _ok: true,
  _code: "ok",
  _actor: f.users[0],
});
must(await c.rpc("bank_connection_set_enabled", { _conn: cx, _on: true }));
const original = await request();
check(
  "CROSS-CONNECTION-LOCK",
  "two different active connections cannot hold the same account/environment job",
  !!(
    await c.rpc("bank_sync_request", {
      _conn: cx,
      _account: f.acc,
      _from: "2026-12-01",
      _to: "2026-12-10",
    })
  ).error,
);
await runSyncTurn("test", original, rpc);
const central = must(await c.rpc("bank_sync_log", { _org: f.org }));
check(
  "CENTRAL-LOG",
  "central synchronization tab reads worker jobs alongside existing import history",
  central.some((x) => x.kind === "sync" && x.id === original),
);
writeFileSync(
  "/tmp/bank87/extra.json",
  JSON.stringify(
    {
      passed: results.filter((x) => x.pass).length,
      failed: results.filter((x) => !x.pass).length,
      results,
    },
    null,
    2,
  ),
);
if (results.some((x) => !x.pass)) process.exitCode = 1;
