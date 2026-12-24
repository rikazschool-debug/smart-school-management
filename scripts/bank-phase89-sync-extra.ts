import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { readFileSync, writeFileSync } from "node:fs";
import { runSyncTurn, type SyncRpc } from "../src/lib/banking/sync.server";
import { assertTestUrl } from "./lib/cleanup-policy";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const db = process.env["RIKAZ_TEST_DB_URL"];
if (!url || !key || !db?.includes("czoaudsfbinpkwqsmhrd"))
  throw new Error("test_credentials_required");
const F = "/tmp/browser/bank87/fixture.json";
const f = JSON.parse(readFileSync(F, "utf8"));
const e = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const pk = e["VITE_SUPABASE_PUBLISHABLE_KEY"];
const a = createClient(url, key, { auth: { persistSession: false } });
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
const must = (r: unknown) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};
must(await c.auth.signInWithPassword({ email: f.email, password: f.pw }));
const sql = postgres(db, { max: 2, prepare: false });
const results: { id: string; name: string; pass: boolean }[] = [];
const check = (id: string, name: string, pass: boolean) => {
  results.push({ id, name, pass });
  if (!pass) throw new Error(id);
};
try {
  const bb = `99${String(Date.now()).slice(-13)}00989`;
  let rem = 0;
  for (const ch of `${bb}281000`) rem = (rem * 10 + Number(ch)) % 97;
  const iban = `SA${String(98 - rem).padStart(2, "0")}${bb}`;
  const acc = must(
    await c.rpc("bank_account_save", {
      _p: {
        school_id: f.schools[0],
        bank: "MOCK",
        iban,
        beneficiary: "حساب قبول نهائي مستقل",
        synthetic: true,
      },
    }),
  );
  const m = must(await a.from("banks").select("id").eq("code", "MOCK").is("org_id", null).single());
  const conn = must(
    await c.rpc("bank_connection_save", {
      _org: f.org,
      _p: {
        bank_id: m.id,
        name: "حساب مستقل 8.9 " + Date.now(),
        kind: "mock",
        auth_method: "api_key",
        api_url: "https://mock.invalid",
        accounts: [acc],
      },
    }),
  );
  f.conns.push(conn);
  writeFileSync(F, JSON.stringify(f));
  const tk = must(
    await c.rpc("bank_connection_ticket", {
      _conn: conn,
      _purpose: "secret",
      _kind: "api_key",
    }),
  );
  must(
    await a.rpc("_bank_conn_secret_put", {
      _ticket: tk.ticket,
      _value: "synthetic-only-8.9",
      _meta: {},
    }),
  );
  const tt = must(await c.rpc("bank_connection_ticket", { _conn: conn, _purpose: "test" }));
  const rt = must(await a.rpc("_bank_conn_runtime", { _ticket: tt.ticket }));
  must(
    await a.rpc("_bank_conn_test_record", {
      _conn: conn,
      _revision: rt.revision,
      _ok: true,
      _code: "ok",
      _actor: f.users[0],
    }),
  );
  must(await c.rpc("bank_connection_set_enabled", { _conn: conn, _on: true }));
  const stamp = Date.now();
  for (const x of [
    { conn: f.conn, acc: f.acc, iban: f.iban },
    { conn, acc, iban },
  ]) {
    const transactions = Array.from({ length: 50 }, (_, i) => ({
      bankTxnId: `P89-parallel-${x.acc}-${stamp}-${i}`,
      amount: "10.01",
      currency: "SAR",
      direction: "in",
      valueDate: new Date().toISOString().slice(0, 10),
      account: { iban: x.iban },
      source: "mock",
      raw: {},
    }));
    must(
      await a.from("bank_sync_mock_fixtures").upsert({
        connection_id: x.conn,
        account_id: x.acc,
        transactions,
        page_size: 500,
        failure_code: null,
        fail_attempts: 0,
        delay_ms: 0,
      }),
    );
  }
  const jobs = await Promise.all(
    [
      { conn: f.conn, acc: f.acc },
      { conn, acc },
    ].map((x) =>
      c
        .rpc("bank_sync_request", {
          _conn: x.conn,
          _account: x.acc,
          _from: "2026-12-01",
          _to: "2026-12-10",
        })
        .then(must),
    ),
  );
  // Test authority as the restricted role on real PostgreSQL, without provisioning or disclosing any login password.
  const signatures: Record<string, [string, string][]> = {
    _bank_sync_claim: [
      ["_environment", "text"],
      ["_job", "uuid"],
    ],
    _bank_sync_runtime: [
      ["_job", "uuid"],
      ["_lease", "uuid"],
    ],
    _bank_sync_commit: [
      ["_job", "uuid"],
      ["_lease", "uuid"],
      ["_page", "integer"],
      ["_txns", "jsonb"],
      ["_next", "text"],
    ],
    _bank_sync_fail: [
      ["_job", "uuid"],
      ["_lease", "uuid"],
      ["_code", "text"],
      ["_retryable", "boolean"],
    ],
  };
  const rpc: SyncRpc = async <T>(name, args) => {
    const fields = signatures[name];
    if (!fields) throw new Error("function_refused");
    return sql.begin(async (tx) => {
      await tx.unsafe("set local role rikaz_bank_worker");
      const q = `select public.${name}(${fields.map(([k, t], i) => `${k}=>$${i + 1}::${t}`).join(",")}) result`;
      const values = fields.map(([k, t]) =>
        args[k] === null || args[k] === undefined
          ? null
          : t === "jsonb"
            ? tx.json(JSON.parse(JSON.stringify(args[k])))
            : String(args[k]),
      );
      let rows;
      try {
        rows = await tx.unsafe(q, values);
      } catch (e) {
        console.log("RPC_DIAG", name, e instanceof Error ? e.message : "unknown");
        throw e;
      }
      return rows[0]?.["result"] as T;
    }) as Promise<T>;
  };
  const started = performance.now();
  const turns = await Promise.all(jobs.map((j) => runSyncTurn("test", j, rpc)));
  console.log(JSON.stringify({ turns }));
  check(
    "A080",
    "two independent accounts execute concurrently through the restricted role",
    turns.length === 2 && turns.every((r) => r.state === "completed" && r.created === 50),
  );
  const repeated = await Promise.all(jobs.map((j) => runSyncTurn("test", j, rpc)));
  check(
    "A081",
    "completed parallel jobs cannot be claimed again",
    repeated.every((r) => r.state === "idle"),
  );
  check(
    "A057-live",
    "real runtime and atomic commits work under the restricted role",
    turns.every((r) => r.created === 50),
  );
  writeFileSync(
    "/tmp/bank89/sync-extra.json",
    JSON.stringify(
      {
        passed: results.length,
        failed: 0,
        milliseconds: performance.now() - started,
        results,
      },
      null,
      2,
    ),
  );
  console.log("SYNC_EXTRA_PASS", results.length);
} finally {
  await sql.end();
}
