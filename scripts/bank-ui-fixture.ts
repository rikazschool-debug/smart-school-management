import "./lib/user-pool.ts";
// Isolated synthetic fixture for the banking admin browser journey (TEST project only; fake IBANs).
// Usage: NODE_PATH=node_modules bun scripts/bank-ui-fixture.ts setup|teardown   → /tmp/browser/bank/fixture.json
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { TestRun } from "./lib/test-run.ts";
const env = Object.fromEntries(readFileSync("/dev-server/.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
if (env.VITE_SUPABASE_PROJECT_ID !== "czoaudsfbinpkwqsmhrd" || !String(process.env.SUPABASE_URL).includes("czoaudsfbinpkwqsmhrd")) throw new Error("refusing: not the Rikaz test project");
const shim = (key: string) => (input: any, init: any = {}) => { const h = new Headers(init.headers); if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(input, { ...init, headers: h }); };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const client = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: shim(env.VITE_SUPABASE_PUBLISHABLE_KEY) as any } });
const F = "/tmp/browser/bank/fixture.json";
const must = <T,>(r: { data: T; error: any }, w: string) => { if (r.error) throw new Error(`${w}: ${r.error.message}`); return r.data; };
const IB = ["SA3999000000000000009000", "SA1299000000000000009001", "SA8299000000000000009002", "SA5599000000000000009003", "SA2899000000000000009004", "SA9899000000000000009005", "SA7199000000000000009006", "SA4499000000000000009007"];
if (process.argv[2] === "setup") {
  const stamp = Date.now(), pw = "Test-" + crypto.randomUUID(); const users: Record<string, { id: string; email: string }> = {};
  const sess: Record<string, unknown> = {};
  for (const tag of ["owner", "accountant"]) {
    const email = `bankui-${tag}-${stamp}@rikaz.test`; const u = must(await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { full_name: tag === "owner" ? "مدير نظام تجريبي" : "محاسب تجريبي" } }), "user") as any;
    users[tag] = { id: u.user.id, email };
  }
  const oc = client(); must(await oc.auth.signInWithPassword({ email: users.owner.email, password: pw }), "signin");
  const org = must(await oc.rpc("create_organization", { _org_name: `اختبار بنكي واجهة ${stamp}`, _school_name: "الضاحية الأهلية للبنين (تجريبي)" }), "org") as string;
  const schools = [must(await admin.from("schools").select("id").eq("org_id", org).single(), "s1")!.id as string];
  for (const n of ["الضاحية الأهلية للبنات (تجريبي)", "قناديل الشرق الأهلية (تجريبي)", "أجيال المعالي الأهلية (تجريبي)"]) schools.push(must(await admin.from("schools").insert({ org_id: org, name: n }).select("id").single(), "s")!.id as string);
  must(await admin.from("memberships").insert({ user_id: users.accountant.id, org_id: org, school_id: schools[0], role: "teacher" }), "mem");
  must(await oc.rpc("perm_apply", { _org: org, _user: users.accountant.id, _changes: { overrides: [{ section: "student_finance", action: "view", effect: "grant", scope: "branch" }] }, _reason: "اختبار واجهة" }), "perm");
  for (let i = 0; i < 3; i++) {
    must(await oc.rpc("bank_account_save", { _p: { school_id: schools[i], bank: "SNB", iban: IB[i * 2], beneficiary: "مستفيد تجريبي " + (i + 1), account_number: "100200300" + i } }), "acc");
    must(await oc.rpc("bank_account_save", { _p: { school_id: schools[i], bank: "RJHI", iban: IB[i * 2 + 1], beneficiary: "مستفيد تجريبي " + (i + 1) } }), "acc");
  }
  must(await admin.from("fin_branch_pay").upsert({ school_id: schools[3], org_id: org, banks: [{ bank: "البنك الأهلي", holder: "أجيال المعالي (تجريبي)", iban: IB[6] }, { bank: "مصرف الراجحي", holder: "", iban: "" }], links: [] }), "legacy");
  mkdirSync("/tmp/browser/bank", { recursive: true });
  writeFileSync(F, JSON.stringify({ org, schools, users, pw, stamp }));
  console.log("fixture ready", org);
} else if (process.argv[2] === "teardown") {
  if (!existsSync(F)) throw new Error("no fixture"); const f = JSON.parse(readFileSync(F, "utf8"));
  const run = new TestRun(admin, "bank-ui"); for (const s of f.schools) run.addSchool(s); for (const u of Object.values<any>(f.users)) run.addUser(u.id);
  const oc = client(); must(await oc.auth.signInWithPassword({ email: f.users.owner.email, password: f.pw }), "signin");
  for (const c of (await oc.rpc("bank_connections_list", { _org: f.org })).data as any[] ?? []) await admin.from("bank_connections").delete().eq("id", c.id);
  for (const a of (await oc.rpc("bank_admin_accounts", { _org: f.org, _f: {} })).data as any[] ?? []) { const d = await oc.rpc("bank_account_delete", { _id: a.id }); if (d.error) console.log("acc", d.error.message); }
  for (const b of ((await oc.rpc("bank_banks_list", { _org: f.org })).data as any[] ?? []).filter((b) => b.scope === "org")) await oc.rpc("bank_bank_delete", { _org: f.org, _id: b.id });
  await admin.from("fin_branch_pay").delete().in("school_id", f.schools);
  await run.purgeOrg(f.org).catch((e) => console.log("purge", e.message));
  for (const u of run.users) await admin.auth.admin.deleteUser(u).catch(() => undefined);
  console.log("teardown done");
}
