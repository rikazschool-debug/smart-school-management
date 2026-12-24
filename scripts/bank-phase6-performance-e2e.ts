import "./lib/user-pool.ts";
// Phase 06 performance/resume acceptance on the TEST project. Synthetic non-financial fixture only.
// A deliberately interrupted two-batch run resumes by cursor; all runs are measured, including competing candidates.
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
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
const client = () =>
  createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(env.VITE_SUPABASE_PUBLISHABLE_KEY) },
  });
const F = "/tmp/p7/phase6-performance/fixture.json";
const must = <T>(r: { data: T; error: unknown }, w: string) => {
  if (r.error) throw new Error(`${w}: ${r.error.message}`);
  return r.data;
};
function iban(stamp: number) {
  const bban = `10${String(stamp).slice(-13)}00088`;
  let rem = 0;
  for (const d of `${bban}281000`) rem = (rem * 10 + Number(d)) % 97;
  return `SA${String(98 - rem).padStart(2, "0")}${bban}`;
}
async function retire(f: unknown) {
  await admin.from("organizations").update({ is_active: false }).eq("id", f.org);
  await admin.from("schools").update({ is_active: false }).eq("org_id", f.org);
  for (const id of f.users) await admin.auth.admin.deleteUser(id).catch(() => undefined);
}
if (process.argv[2] === "--teardown") {
  if (!existsSync(F)) throw new Error("no performance fixture");
  await retire(JSON.parse(readFileSync(F, "utf8")));
  console.log("performance fixture retired; sealed audit retained");
  process.exit(0);
}
const mode = process.argv[2] ?? "";
const stamp = Date.now(),
  pw = "Test-" + crypto.randomUUID();
let org = "",
  S = "",
  A = "";
const ids: string[] = [];
let runner: unknown;
async function user(tag: string) {
  const email = `bank6perf-${tag}-${stamp}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
    }),
    tag,
  );
  ids.push(u.user.id);
  const c = client();
  must(await c.auth.signInWithPassword({ email, password: pw }), "signin");
  return { id: u.user.id as string, c };
}
async function setup() {
  const owner = await user("owner");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار أداء المطابقة ${stamp}`,
      _school_name: "مدرسة الأداء",
    }),
    "org",
  ) as string;
  S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school")!
    .id as string;
  A = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "SNB",
        iban: iban(stamp),
        beneficiary: "مستفيد الأداء",
      },
    }),
    "account",
  ) as string;
  const G = must(
    await admin
      .from("guardians")
      .insert({ school_id: S, full_name: "ولي الأداء" })
      .select("id")
      .single(),
    "guardian",
  )!.id as string;
  must(
    await owner.c.rpc("bank_match_settings_save", {
      _org: org,
      _p: { auto_run: false },
    }),
    "auto off",
  );
  runner = owner.c;
  const today = new Date().toISOString().slice(0, 10);
  const claims = Array.from({ length: 1000 }, (_, i) => ({
    guardian_id: G,
    school_id: S,
    account_id: A,
    request_key: crypto.randomUUID(),
    transfer_date: today,
    amount: 100,
    claimed_ref: `PERF-${Math.floor(i / 2)}`,
    payer_name: "محول الأداء",
    status: "submitted",
  }));
  must(await admin.from("bank_transfer_claims").insert(claims), "1000 claims");
  const txns = Array.from({ length: 1000 }, (_, i) => ({
    account_id: A,
    direction: "in",
    source: "statement",
    currency: "SAR",
    bank_txn_id: `PERF-${stamp}-${i}`,
    bank_ref: `PERF-${Math.floor(i / 2)}`,
    amount: 100,
    value_date: today,
    payer_name: "محول الأداء",
  }));
  must(await admin.from("bank_transactions").insert(txns), "1000 txns");
  mkdirSync("/tmp/p7/phase6-performance", { recursive: true });
  writeFileSync(F, JSON.stringify({ org, S, A, users: ids }));
}
if (mode === "--run-existing") {
  if (!existsSync(F)) throw new Error("no existing performance fixture");
  const f = JSON.parse(readFileSync(F, "utf8"));
  org = f.org;
  S = f.S;
  A = f.A;
  ids.push(...f.users);
  runner = admin;
} else {
  try {
    await setup();
  } catch (error) {
    if (org) await retire({ org, users: ids });
    throw error;
  }
}
async function matchCounts() {
  let total = 0,
    conflicts = 0;
  for (let offset = 0; ; offset += 1000) {
    const r = await admin
      .from("bank_transaction_matches")
      .select("id,classification,bank_transactions!inner(org_id)")
      .eq("bank_transactions.org_id", org)
      .order("id")
      .range(offset, offset + 999);
    if (r.error) throw new Error(`match counts: ${r.error.message}`);
    total += r.data.length;
    conflicts += r.data.filter((m) => m.classification === "conflict").length;
    if (r.data.length < 1000) return { total, conflicts };
  }
}
const existingMatches = (await matchCounts()).total;
const call = (scope: unknown) =>
  runner === admin
    ? admin.rpc("_bank_match_engine", {
        _org: org,
        _school: S,
        _scope: scope,
        _trigger: "manual",
        _actor: null,
      })
    : runner.rpc("bank_match_run", { _school: S, _scope: scope });
const wall = () => Number(process.hrtime.bigint() / 1000000n);
async function batch(cursor: string) {
  const w = wall();
  const r = must(await call({ batch_size: 10, ...(cursor ? { after_txn: cursor } : {}) }), "batch");
  return { r, ms: wall() - w };
}
try {
  const started = wall();
  let cursor = "",
    processed = 0,
    suggestions = 0;
  const batches: unknown[] = [];
  // Deliberate interruption after forty committed batches (400 transactions).
  for (let i = 0; i < 40; i++) {
    const { r, ms } = await batch(cursor);
    if (r.txns !== 10 || !r.has_more || !r.next_txn || r.claims !== 1000 || r.errors?.length)
      throw new Error("initial batch failed");
    cursor = r.next_txn;
    processed += r.txns;
    suggestions += r.new_suggestions;
    batches.push({ txns: r.txns, ms, run_id: r.id, new: r.new_suggestions });
  }
  const unfinishedAfterStop = (
    await admin
      .from("bank_match_runs")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org)
      .is("finished_at", null)
  ).count;
  // Resume from the cursor returned before the interruption; no batch is replayed.
  while (cursor) {
    const { r, ms } = await batch(cursor);
    if (!r.next_txn || r.errors?.length) throw new Error("resume batch failed");
    processed += r.txns;
    suggestions += r.new_suggestions;
    batches.push({ txns: r.txns, ms, run_id: r.id, new: r.new_suggestions });
    cursor = r.has_more ? r.next_txn : "";
  }
  const totalMs = wall() - started;
  const counts = await matchCounts();
  const count1 = counts.total,
    conflicts = counts.conflicts;
  const unfinished = (
    await admin
      .from("bank_match_runs")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org)
      .is("finished_at", null)
  ).count;
  console.log(
    "FULL_BATCHED",
    JSON.stringify({
      transactions: 1000,
      claims: 1000,
      stopped_after: 400,
      processed,
      batch_count: batches.length,
      batches,
      total_wall_ms: totalMs,
      suggestions,
      conflicts,
      unfinishedAfterStop,
      unfinished,
    }),
  );
  if (
    processed !== 1000 ||
    batches.length !== 100 ||
    existingMatches + suggestions !== 2000 ||
    count1 !== 2000 ||
    conflicts !== 2000 ||
    unfinishedAfterStop !== 0 ||
    unfinished !== 0
  )
    throw new Error("performance/resume assertion failed");
  cursor = "";
  let rerunSuggestions = 0,
    rerunBatches = 0;
  const rerunStart = wall();
  do {
    const { r } = await batch(cursor);
    rerunSuggestions += r.new_suggestions;
    rerunBatches++;
    cursor = r.has_more ? r.next_txn : "";
  } while (cursor);
  const rerunMs = wall() - rerunStart;
  const finalCount = (await matchCounts()).total;
  console.log(
    "RERUN_BATCHED",
    JSON.stringify({
      batches: rerunBatches,
      total_wall_ms: rerunMs,
      new_suggestions: rerunSuggestions,
      finalCount,
    }),
  );
  if (rerunBatches !== 100 || rerunSuggestions !== 0 || finalCount !== 2000)
    throw new Error("idempotent rerun assertion failed");
  console.log(
    "PASS performance 1000x1000 with competing candidates, measured batched total, idempotent rerun, interruption/resume and no pending operations",
  );
} finally {
  if (org && mode !== "--keep" && mode !== "--run-existing") await retire({ org, users: ids });
}
