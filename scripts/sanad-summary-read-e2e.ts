import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run.ts";
import { runSanadTool, sanadToolError } from "../src/lib/sanad-tools.server.ts";
import { resolveSanadIdentity } from "../src/lib/sanad-access.server.ts";
import { runSanadAgent } from "../src/lib/sanad-agent.server.ts";
import { isConnectionTestBackend } from "../src/lib/connection-test-policy.ts";

if (!isConnectionTestBackend(process.env["SUPABASE_URL"])) throw Error("Test backend only");
const url = process.env["SUPABASE_URL"]!;
const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
const admin = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const tracker = new TestRun(admin, "sanad-summary-read");
const dir = "/tmp/browser/sanad-summary";
type User = { id: string; email: string; password: string };
type Fixture = {
  org: string;
  school: string;
  year: string;
  otherOrg: string;
  otherSchool: string;
  otherYear: string;
  owner: User;
  other: User;
  users: string[];
};
const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw Error(r.error.message);
  return r.data;
};
if (process.argv.includes("--teardown")) {
  const f: Fixture = JSON.parse(readFileSync(dir + "/fixture.json", "utf8"));
  tracker.addSchool(f.school);
  tracker.addSchool(f.otherSchool);
  must(await admin.from("platform_admins").delete().eq("user_id", f.owner.id));
  await tracker.purgeOrg(f.org);
  await tracker.purgeOrg(f.otherOrg);
  for (const id of f.users) await admin.auth.admin.deleteUser(id);
  console.log("READ_FIXTURE_REMOVED");
  process.exit(0);
}
function client() {
  return createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}
async function user(tag: string) {
  const email = `sanad-read-${tag}-${Date.now()}@rikaz.test`,
    password = crypto.randomUUID();
  const u = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  tracker.addUser(u.user.id);
  const db = client();
  must(await db.auth.signInWithPassword({ email, password }));
  return { db, id: u.user.id, email, password };
}
let count = 0;
function check(name: string, ok: boolean) {
  if (!ok) throw Error(name);
  count++;
  console.log("PASS", name);
}
const owner = await user("owner"),
  other = await user("other");
const orgs: string[] = [];
let keep = false;
try {
  async function organization(u: typeof owner) {
    const org = must(
      await u.db.rpc("create_organization", {
        _org_name: "اختبار قراءة سند",
        _school_name: "مدرسة قراءة سند",
      }),
    );
    orgs.push(org);
    const school = must(await admin.from("schools").select("id").eq("org_id", org).single()).id;
    tracker.addSchool(school);
    const year = must(
      await u.db
        .from("academic_years")
        .insert({
          school_id: school,
          name: "2027/2028",
          start_date: "2027-08-01",
          end_date: "2028-07-31",
          is_current: true,
        })
        .select("id")
        .single(),
    ).id;
    must(await u.db.rpc("school_year_approve", { _school: school, _year: year }));
    return { org, school, year };
  }
  const a = await organization(owner),
    b = await organization(other);
  const ctx = {
    orgId: a.org,
    schoolId: a.school,
    yearId: a.year,
    userId: owner.id,
    roleLabel: "مدير النظام",
  };
  check(
    "real active owner resolves with unchanged authority",
    (await resolveSanadIdentity(owner.db, owner.id, a.org, a.school)).roles.includes("org_owner"),
  );
  let denied = false;
  try {
    await resolveSanadIdentity(other.db, other.id, a.org, a.school);
  } catch (e) {
    denied = e instanceof Error && e.message.includes("لا تملك صلاحية");
  }
  check("foreign organization entry explicitly refused", denied);
  must(await owner.db.rpc("sanad_log", {
    _school: a.school, _tool: "find_students", _target: null, _result: "completed", _count: 0,
  }));
  check("ordinary active member audit remains available", true);
  must(await admin.from("platform_admins").insert({ user_id: owner.id }));
  must(await admin.from("memberships").delete().eq("user_id", owner.id).eq("org_id", a.org));
  check(
    "platform admin has no membership in fixture organization",
    must(await admin.from("memberships").select("id").eq("user_id", owner.id).eq("org_id", a.org)).length === 0,
  );
  check(
    "membership-free platform admin resolves existing authority",
    (await resolveSanadIdentity(owner.db, owner.id, a.org, a.school)).roles.includes("org_owner"),
  );
  for (const school of [a.school, null]) {
    must(await owner.db.rpc("sanad_log", {
      _school: school, _tool: "find_students", _target: null, _result: "completed", _count: 0,
    }));
    check("platform audit succeeds with " + (school ? "school" : "no school"), true);
  }
  const logged = must(await owner.db.from("sanad_audit").select("actor,org_id,school_id").eq("actor", owner.id));
  check("school audit retains actual actor and organization", logged.some((r) => r.school_id === a.school && r.org_id === a.org && r.actor === owner.id));
  for (const [db, school] of [[other.db, a.school], [client(), a.school], [owner.db, crypto.randomUUID()]] as const) {
    const r = await db.rpc("sanad_log", { _school: school, _tool: "find_students", _target: null, _result: "completed", _count: 0 });
    check("audit rejects foreign user, anonymous caller or nonexistent school", !!r.error);
  }
  const summary = await runSanadTool(owner.db, "school_finance_summary", {}, ctx);
  const expected = must(await owner.db.rpc("sf_dashboard", { _school: a.school, _year: a.year }));
  const facts = summary.output as Record<string, unknown>;
  check(
    "summary agrees with canonical dashboard",
    ["tuition", "transport", "discount", "net", "recorded", "remaining"].every(
      (k) => facts[k] === (expected as Record<string, unknown>)[k],
    ),
  );
  check("empty existing source is honestly zero", facts["net"] === 0 && facts["remaining"] === 0);
  for (const args of [{ schoolId: b.school }, { yearId: b.year }]) {
    let refused = false;
    try {
      await runSanadTool(owner.db, "school_finance_summary", args, ctx);
    } catch (e) {
      refused = sanadToolError("school_finance_summary", e).view.status === "error";
    }
    check("explicit foreign school/year refuses before summary", refused);
  }
  let financialDenied = false;
  try {
    await runSanadTool(other.db, "school_finance_summary", {}, { ...ctx, userId: other.id });
  } catch (e) {
    financialDenied = e instanceof Error;
  }
  check("RLS rejects other account financial read", financialDenied);
  const reply = await runSanadAgent(
    owner.db,
    [{ role: "user", text: "اعرض ملخص الرسوم للمدرسة" }],
    ctx,
  );
  check(
    "real Gemini invokes summary successfully",
    reply.tools.some((t) => t.name === "school_finance_summary" && t.status === "completed") &&
      !reply.action,
  );
  writeFileSync(dir + "/gemini-result.json", JSON.stringify(reply));
  for (const [name, args] of [
    ["find_students", { query: "غير موجود" }],
    ["family_accounts", {}],
    ["student_attendance", {}],
    ["student_homework", {}],
  ] as const) {
    const r = await runSanadTool(owner.db, name, args, ctx);
    check("read regression " + name, r.view.status === "completed");
  }
  const groupSearch = await runSanadTool(owner.db, "find_students", { query: "غير موجود" }, { ...ctx, schoolId: null, yearId: null });
  check("membership-free platform group search logs successfully", groupSearch.view.status === "completed");
  for (const table of ["sf_collections", "wf_operations"]) {
    const r = must(await admin.from(table).select("id").eq("school_id", a.school));
    check(table + " remains empty", r.length === 0);
  }
  const fixture: Fixture = {
    ...a,
    otherOrg: b.org,
    otherSchool: b.school,
    otherYear: b.year,
    owner: { id: owner.id, email: owner.email, password: owner.password },
    other: { id: other.id, email: other.email, password: other.password },
    users: [...tracker.users],
  };
  writeFileSync(dir + "/fixture.json", JSON.stringify(fixture));
  keep = process.argv.includes("--keep");
  console.log(`RESULT ${count} passed, 0 failed`);
} finally {
  if (!keep) {
    must(await admin.from("platform_admins").delete().eq("user_id", owner.id));
    for (const o of orgs) await tracker.purgeOrg(o);
    for (const id of tracker.users) await admin.auth.admin.deleteUser(id);
  }
}
