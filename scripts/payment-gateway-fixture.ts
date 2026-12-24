import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { TestRun } from "./lib/test-run";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"],
  pk = env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  server = process.env["SUPABASE_URL"],
  sk = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url?.includes("czoaudsfbinpkwqsmhrd") ||
  !server?.includes("czoaudsfbinpkwqsmhrd") ||
  !pk ||
  !sk
)
  throw Error("Test database only");
const admin = createClient(server, sk, { auth: { persistSession: false } }),
  run = new TestRun(admin, "custom-payment-gateway");
const path = "/tmp/browser/payment-gateway/fixture.json";
type Account = { id: string; email: string; password: string };
type Fixture = {
  org: string;
  schools: string[];
  users: Record<string, Account>;
  student: string;
  otherStudent: string;
  obligation: string;
  otherObligation: string;
  year: string;
};
const must = <T>(r: { data: T; error: unknown }, label: string): T => {
  if (r.error) throw Error(`${label}: ${JSON.stringify(r.error)}`);
  return r.data;
};
if (process.argv.includes("teardown")) {
  if (!existsSync(path)) process.exit(0);
  const f = JSON.parse(readFileSync(path, "utf8")) as Fixture;
  f.schools.forEach((s) => run.addSchool(s));
  Object.values(f.users).forEach((u) => run.addUser(u.id));
  await run.deleteNotifications();
  await run.purgeOrg(f.org);
  for (const u of Object.values(f.users))
    must(await admin.auth.admin.deleteUser(u.id), "cleanup user");
  unlinkSync(path);
  console.log("Gateway fixture removed");
  process.exit(0);
}
const accounts: Record<string, Account> = {};
async function user(tag: string) {
  const password = `Gateway-${crypto.randomUUID()}`,
    email = `pg-${tag}-${Date.now()}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `اختبار الدفع ${tag}` },
    }),
    "user",
  ).user;
  if (!u) throw Error("No user");
  run.addUser(u.id);
  accounts[tag] = { id: u.id, email, password };
  const c = createClient(url, pk, {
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
  must(await c.auth.signInWithPassword({ email, password }), "login");
  return { id: u.id, c };
}
const owner = await user("owner"),
  guardian = await user("guardian"),
  teacher = await user("teacher");
const org = String(
  must(
    await owner.c.rpc("create_organization", {
      _org_name: `بوابات دفع تجريبية ${Date.now()}`,
      _school_name: "مدرسة الدفع أ",
    }),
    "org",
  ),
);
mkdirSync("/tmp/browser/payment-gateway", { recursive: true });
const a = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school").id;
const b = String(
  must(
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مدرسة الدفع ب",
      _code: null,
      _city: null,
      _stage_type: null,
    }),
    "school B",
  ),
);
run.addSchool(a);
run.addSchool(b);
writeFileSync(path, JSON.stringify({ org, schools: [a, b], users: accounts }));
must(
  await admin.from("memberships").insert([
    { org_id: org, school_id: a, user_id: guardian.id, role: "guardian" },
    { org_id: org, school_id: a, user_id: teacher.id, role: "teacher" },
  ]),
  "roles",
);
const y = must(
  await owner.c
    .from("academic_years")
    .insert({
      school_id: a,
      name: "1448/1449",
      start_date: "2026-08-01",
      end_date: "2027-07-31",
      is_current: true,
    })
    .select("id")
    .single(),
  "year",
).id;
const t = must(
  await owner.c
    .from("terms")
    .insert({
      school_id: a,
      year_id: y,
      name: "الفصل الدراسي الأول",
      start_date: "2026-08-01",
      end_date: "2027-01-10",
    })
    .select("id")
    .single(),
  "term",
).id;
const st = must(
  await owner.c.from("stages").insert({ school_id: a, name: "الثانوية" }).select("id").single(),
  "stage",
).id;
const grade = must(
  await owner.c
    .from("grades")
    .insert({ school_id: a, stage_id: st, name: "أول" })
    .select("id")
    .single(),
  "grade",
).id;
must(
  await owner.c.rpc("school_year_structure_add", {
    _school: a,
    _year: y,
    _kind: "stage",
    _name: "الثانوية",
    _stage: null,
    _order: 0,
  }),
  "offer stage",
);
must(
  await owner.c.rpc("school_year_structure_add", {
    _school: a,
    _year: y,
    _kind: "grade",
    _name: "أول",
    _stage: st,
    _order: 1,
  }),
  "offer grade",
);
const section = must(
  await owner.c
    .from("sections")
    .insert({
      school_id: a,
      year_id: y,
      term_id: t,
      grade_id: grade,
      name: "أ",
      capacity: 20,
    })
    .select("id")
    .single(),
  "section",
).id;
const students = must(
  await admin
    .from("students")
    .insert([
      { school_id: a, full_name: "طالب دفع تجريبي", status: "active" },
      { school_id: a, full_name: "طالب غير مرتبط", status: "active" },
    ])
    .select("id"),
  "students",
);
const student = students[0]?.id,
  otherStudent = students[1]?.id;
if (!student || !otherStudent) throw Error("No students");
must(
  await admin.from("enrollments").insert(
    students.map((s) => ({
      school_id: a,
      year_id: y,
      section_id: section,
      student_id: s.id,
      status: "active",
    })),
  ),
  "enrollments",
);
const gu = must(
  await admin
    .from("guardians")
    .insert({
      school_id: a,
      user_id: guardian.id,
      full_name: "ولي أمر الدفع التجريبي",
    })
    .select("id")
    .single(),
  "guardian",
).id;
must(
  await admin.from("student_guardians").insert({
    school_id: a,
    student_id: student,
    guardian_id: gu,
    relationship: "father",
    verified: true,
    can_follow: true,
  }),
  "link",
);
must(
  await owner.c.rpc("sf_setup_save", {
    _school: a,
    _kind: "price",
    _p: {
      year_id: y,
      grade_id: grade,
      kind: "tuition",
      term1: 1000,
      term2: 0,
      status: "approved",
    },
  }),
  "fees",
);
for (const id of [student, otherStudent])
  must(await owner.c.rpc("sf_create_tuition", { _student: id, _year: y }), "obligations");
const obs = must(
  await admin
    .from("sf_obligations")
    .select("id,student_id")
    .in("student_id", [student, otherStudent])
    .eq("term", 1),
  "read obligations",
);
const obligation = obs.find((o) => o.student_id === student)?.id,
  otherObligation = obs.find((o) => o.student_id === otherStudent)?.id;
if (!obligation || !otherObligation) throw Error("No obligations");
mkdirSync("/tmp/browser/payment-gateway", { recursive: true });
const fixture: Fixture = {
  org,
  schools: [a, b],
  users: accounts,
  student,
  otherStudent,
  obligation,
  otherObligation,
  year: y,
};
writeFileSync(path, JSON.stringify(fixture));
console.log("Synthetic gateway fixture ready");
