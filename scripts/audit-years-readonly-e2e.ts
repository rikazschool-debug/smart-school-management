import "./lib/user-pool";
import { createClient, type Session } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { TestRun } from "./lib/test-run";
const env = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split("\n")
    .filter((s) => s.includes("="))
    .map((s) => {
      const i = s.indexOf("=");
      return [s.slice(0, i), s.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"]!,
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"]!;
if (url !== "https://czoaudsfbinpkwqsmhrd.supabase.co" || process.env["SUPABASE_URL"] !== url)
  throw Error("test backend only");
const admin = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const tr = new TestRun(admin, "audit-45-years");
const dir = "/tmp/browser/audit-45-live";
mkdirSync(dir, { recursive: true });
const must = <T>(r: { error: { message: string } | null; data: T }, step: string): T => {
  if (r.error) throw Error(step + ": " + r.error.message);
  return r.data;
};
type AuditFixture = {
  users: Record<string, { id: string; email: string; password: string; session?: Session | null }>;
  schools: Record<string, string>;
  years: Record<string, Record<string, string>>;
  org?: string;
  connection?: string;
};
let org: string | undefined;
let passed = 0;
const fx: AuditFixture = { users: {}, schools: {}, years: {} };
const check = (label: string, ok: boolean) => {
  if (!ok) throw Error(label);
  passed++;
  console.log("PASS", label);
};
async function cleanup(state = fx) {
  for (const s of Object.values(state.schools)) tr.addSchool(s);
  for (const u of Object.values(state.users)) tr.addUser(u.id);
  await tr.deleteNotifications();
  if (state.org) await tr.purgeOrg(state.org);
  for (const u of tr.users) {
    must(await admin.auth.admin.deleteUser(u), "cleanup account");
  }
}
if (process.argv.includes("--verify")) {
  const state = JSON.parse(readFileSync(dir + "/fixture.json", "utf8"));
  const c = createClient(url, key, { auth: { persistSession: false } });
  must(
    await c.auth.signInWithPassword({
      email: state.users.owner.email,
      password: state.users.owner.password,
    }),
    "owner login",
  );
  const owner = state.users.owner.id;
  const connection = must(
    await admin.rpc("_wf_connection_save", {
      _actor: owner,
      _org: state.org,
      _id: null,
      _p: {
        name: "قراءة عمليات الفحص",
        environment: "demo",
        auth_method: "api_key",
      },
      _api_key: "synthetic-no-provider-call",
    }),
    "isolated connection",
  );
  state.connection = connection;
  const r = must(
    await c.rpc("wf_operations_search", {
      _org: state.org,
      _connection: connection,
      _q: "unmatched",
      _state: "succeeded",
    }),
    "actual search",
  );
  check(
    "authenticated test-backend search returns exact empty count",
    r.total === 0 && r.items.length === 0,
  );
  check(
    "direct internal search refused",
    !!(
      await c.rpc("_wf_operations_search", {
        _org: state.org,
        _connection: connection,
      })
    ).error,
  );
  check(
    "legacy list remains callable",
    must(
      await c.rpc("wf_operations_list", {
        _org: state.org,
        _connection: connection,
      }),
      "legacy",
    ).total === 0,
  );
  const password = "Test-" + crypto.randomUUID(),
    email = `audit45-principal-${Date.now()}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: "مدير فرع الاختبار" },
    }),
    "principal",
  ).user!;
  state.users.principal = { id: u.id, email, password };
  must(
    await admin.from("memberships").insert({
      user_id: u.id,
      org_id: state.org,
      school_id: state.schools.A,
      role: "principal",
      is_active: true,
    }),
    "isolated membership",
  );
  const staff = createClient(url, key, { auth: { persistSession: false } });
  must(await staff.auth.signInWithPassword({ email, password }), "principal login");
  const own = must(
    await staff
      .from("academic_years")
      .select("id")
      .eq("school_id", state.schools.A)
      .eq("available", true),
    "principal years",
  );
  check("principal sees both allowed years in own school", own.length === 2);
  const sibling = await staff.from("academic_years").select("id").eq("school_id", state.schools.B);
  check("principal sees no sibling years", !!sibling.error || sibling.data?.length === 0);
  check(
    "principal without Wafeq grant cannot search connection",
    !!(
      await staff.rpc("wf_operations_search", {
        _org: state.org,
        _connection: connection,
      })
    ).error,
  );
  writeFileSync(dir + "/fixture.json", JSON.stringify(state));
  writeFileSync(
    dir + "/verify.json",
    JSON.stringify({ passed, financialDocumentsCreated: 0, providerWrites: 0 }),
  );
  console.log(`${passed} additional actual test-backend checks passed`);
  process.exit(0);
}
if (process.argv.includes("--teardown")) {
  await cleanup(JSON.parse(readFileSync(dir + "/fixture.json", "utf8")));
  console.log("cleanup complete");
  process.exit(0);
}
try {
  const password = "Test-" + crypto.randomUUID();
  const email = `audit45-${Date.now()}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: "اختبار الأعوام 4 و5" },
    }),
    "create isolated user",
  ).user!;
  tr.addUser(u.id);
  const c = createClient(url, key, { auth: { persistSession: false } });
  const session = must(
    await c.auth.signInWithPassword({ email, password }),
    "isolated login",
  ).session;
  fx.users.owner = { id: u.id, email, password, session };
  org = must(
    await c.rpc("create_organization", {
      _org_name: "اختبار بندي الفحص " + Date.now(),
      _school_name: "فرع الفحص أ",
    }),
    "isolated group",
  );
  fx.org = org;
  const a = must(
    await admin.from("schools").select("id").eq("org_id", org).single(),
    "school A",
  ).id;
  fx.schools.A = a;
  tr.addSchool(a);
  const b = must(
    await c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "فرع الفحص ب",
      _code: null,
      _city: null,
      _stage_type: null,
    }),
    "school B",
  );
  fx.schools.B = b;
  tr.addSchool(b);
  for (const [name, start, end] of [
    ["2026/2027", "2026-08-01", "2027-06-30"],
    ["2027/2028", "2027-08-01", "2028-06-30"],
  ])
    must(
      await c.rpc("org_year_save", {
        _org: org,
        _old: null,
        _name: name,
        _start: start,
        _end: end,
        _current: null,
        _terms: [],
      }),
      "year",
    );
  for (const [label, school] of Object.entries(fx.schools)) {
    const rows = must(
      await c
        .from("academic_years")
        .select("id,name,status,is_current,available")
        .eq("school_id", school)
        .eq("available", true),
      "years",
    );
    fx.years[label] = Object.fromEntries(rows!.map((y) => [y.name, y.id]));
    must(
      await c.rpc("school_year_approve", {
        _school: school,
        _year: fx.years[label]["2026/2027"],
      }),
      "approve fixture current",
    );
    check(label + " exposes both available years", rows.length === 2);
    const current = must(
      await c
        .from("academic_years")
        .select("id,status,is_current")
        .eq("school_id", school)
        .eq("is_current", true)
        .single(),
      "current",
    );
    check(
      label + " current is approved 2026/2027",
      current.id === fx.years[label]["2026/2027"] && current.status === "current",
    );
    check(
      label + " preparing 2027/2028 is allowed",
      must(await c.rpc("year_allowed", { _year: fx.years[label]["2027/2028"] }), "permission") ===
        true,
    );
  }
  const anon = createClient(url, key, { auth: { persistSession: false } });
  const anonymousYears = await anon.from("academic_years").select("id").in("school_id", [a, b]);
  check(
    "anonymous sees no fixture academic rows",
    !!anonymousYears.error || anonymousYears.data?.length === 0,
  );
  check(
    "anonymous cannot invoke new operation reader",
    !!(
      await anon.rpc("wf_operations_search", {
        _org: org,
        _connection: crypto.randomUUID(),
      })
    ).error,
  );
  check(
    "authenticated forged connection refused",
    !!(
      await c.rpc("wf_operations_search", {
        _org: org,
        _connection: crypto.randomUUID(),
      })
    ).error,
  );
  writeFileSync(dir + "/fixture.json", JSON.stringify(fx));
  writeFileSync(
    dir + "/results.json",
    JSON.stringify({ passed, financialDocumentsCreated: 0, providerWrites: 0 }),
  );
  console.log(`${passed} live test-backend checks passed`);
  if (!process.argv.includes("--keep")) await cleanup();
} catch (e) {
  await cleanup();
  throw e;
}
