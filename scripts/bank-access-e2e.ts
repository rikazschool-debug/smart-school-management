import "./lib/user-pool.ts";
// Banking phase 02 access checks on the TEST database only (synthetic orgs «اختبار بنكي …», fake IBANs). No payments, no bank/Wafeq calls.
// Run: NODE_PATH=node_modules bun scripts/bank-access-e2e.ts
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { TestRun } from "./lib/test-run.ts";
const env = Object.fromEntries(readFileSync("/dev-server/.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
if (env.VITE_SUPABASE_PROJECT_ID !== "czoaudsfbinpkwqsmhrd" || !String(process.env.SUPABASE_URL).includes("czoaudsfbinpkwqsmhrd")) throw new Error("refusing: not the Rikaz test project");
const URL = env.VITE_SUPABASE_URL, PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const shim = (key: string) => (input: any, init: any = {}) => { const h = new Headers(init.headers); if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(input, { ...init, headers: h }); };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const run = new TestRun(admin, "bank-access"), stamp = Date.now(), pw = "Test-" + crypto.randomUUID();
let ok = 0, bad = 0;
const check = (n: string, c: boolean, e?: unknown) => { c ? ok++ : bad++; console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e)); };
const must = <T,>(r: { data: T; error: any }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const client = () => createClient(URL, PK, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: shim(PK) as any } });
async function user(tag: string) {
  const email = `bank-${tag}-${stamp}@rikaz.test`;
  const cu = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { full_name: tag } }); if (cu.error) throw cu.error;
  run.addUser(cu.data.user!.id);
  const c = client(); const s = await c.auth.signInWithPassword({ email, password: pw }); if (s.error) throw s.error;
  return { c, id: s.data.user!.id };
}
const orgs: string[] = [];
try {
  const owner = await user("owner"), acc = await user("accountant"), teacher = await user("teacher"), outsider = await user("outsider");
  const org = must(await owner.c.rpc("create_organization", { _org_name: `اختبار بنكي ${stamp}`, _school_name: "فرع بنكي 1" }), "org") as string; orgs.push(org);
  const org2 = must(await outsider.c.rpc("create_organization", { _org_name: `اختبار بنكي خارجي ${stamp}`, _school_name: "فرع خارجي" }), "org2") as string; orgs.push(org2);
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school")!.id as string; run.addSchool(S);
  const S2 = must(await admin.from("schools").insert({ org_id: org, name: "فرع بنكي 2" }).select("id").single(), "school2")!.id as string; run.addSchool(S2);
  const SX = must(await admin.from("schools").select("id").eq("org_id", org2).single(), "schoolx")!.id as string; run.addSchool(SX);
  for (const u of [acc, teacher]) must(await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: S, role: "teacher" }), "membership");
  must(await owner.c.rpc("perm_apply", { _org: org, _user: acc.id, _changes: { overrides: [{ section: "student_finance", action: "view", effect: "grant", scope: "branch" }] }, _reason: "اختبار بنكي" }), "grant");
  const save = (c: any, school: string, bank: string, iban: string) => c.rpc("bank_account_save", { _p: { school_id: school, bank, iban, beneficiary: "مستفيد تجريبي" } });
  const a1 = await save(owner.c, S, "SNB", "SA3999000000000000009000"), a2 = await save(owner.c, S, "RJHI", "SA1299000000000000009001"), a3 = await save(owner.c, S2, "SNB", "SA8299000000000000009002");
  check("owner adds SNB + RJHI accounts to one school and an account to a second school", !a1.error && !a2.error && !a3.error, [a1.error?.message, a2.error?.message, a3.error?.message]);
  check("owner cannot save an invalid IBAN", !!(await save(owner.c, S, "SNB", "SA0099000000000000009999")).error);
  check("accountant cannot add accounts", !!(await save(acc.c, S, "SNB", "SA5599000000000000009003")).error);
  check("outsider owner cannot add accounts to this group", !!(await save(outsider.c, S, "SNB", "SA2899000000000000009004")).error);
  const list = await acc.c.rpc("bank_accounts_list", { _school: S }) as any;
  check("accountant lists own school accounts, IBAN masked", !list.error && list.data.length === 2 && list.data.every((x: any) => x.iban.includes("*") && !x.iban.includes("0000000000")), list.error ?? list.data);
  check("accountant cannot list another branch without permission there", !!(await acc.c.rpc("bank_accounts_list", { _school: S2 })).error);
  check("teacher cannot list accounts", !!(await teacher.c.rpc("bank_accounts_list", { _school: S })).error);
  check("outsider owner cannot list this group's accounts", !!(await outsider.c.rpc("bank_accounts_list", { _school: S })).error);
  const tables = ["banks", "bank_accounts", "bank_connections", "bank_transactions", "bank_transfer_claims", "bank_transaction_matches", "bank_receipt_groups", "bank_receipt_allocations", "bank_collection_links", "verified_payer_accounts", "bank_reconciliations", "bank_events"];
  const direct = await Promise.all(tables.map((t) => owner.c.from(t).select("*").limit(1)));
  check("no direct table read for signed-in users, owner included", direct.every((r) => !!r.error), direct.map((r, i) => r.error ? null : tables[i]));
  const w = await owner.c.from("bank_transactions").insert({ account_id: a1.data, org_id: org, school_id: S, direction: "in", amount: 1, source: "api" });
  check("no direct write to bank transactions", !!w.error);
  check("ingest is service-only", !!(await owner.c.rpc("_bank_txn_ingest", { _account: a1.data, _p: { source: "api", bank_txn_id: "X", amount: "1" } })).error);
  const anon = client();
  check("signed-out caller reads nothing", !!(await anon.rpc("bank_accounts_list", { _school: S })).error && !!(await anon.from("bank_accounts").select("*")).error);
  console.log(`\n${ok} passed, ${bad} failed`);
} finally {
  const del = await admin.from("bank_accounts").delete().in("org_id", orgs); if (del.error) console.log("cleanup bank_accounts:", del.error.message);
  for (const o of orgs) await run.purgeOrg(o).catch((e) => console.log("purge", o, e.message));
  for (const u of run.users) await admin.auth.admin.deleteUser(u).catch(() => undefined);
}
