import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";

// Extend the existing registered synthetic fixture; its normal teardown covers these accounts and both schools.
const path = "/tmp/browser/payment-gateway/fixture.json";
const f = JSON.parse(readFileSync(path, "utf8"));
if (f.studentB && f.obligationB) {
  console.log("Receipt fixture already ready");
  process.exit(0);
}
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
  !url ||
  !pk ||
  !server ||
  new URL(server).hostname !== "czoaudsfbinpkwqsmhrd.supabase.co" ||
  !sk
)
  throw Error("Test only");
const admin = createClient(server, sk, { auth: { persistSession: false } });
const must = <T>(r: { data: T; error: unknown }, label: string): T => {
  if (r.error) throw Error(`${label}: ${JSON.stringify(r.error)}`);
  return r.data;
};
const owner = createClient(url, pk, { auth: { persistSession: false } });
must(await owner.auth.signInWithPassword(f.users.owner), "owner login");
const password = `Receipt-${crypto.randomUUID()}`,
  email = `receipt-acc-${Date.now()}@rikaz.test`;
const acc = must(
  await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "محاسب السند اليدوي التجريبي" },
  }),
  "accountant",
).user;
if (!acc) throw Error("Missing user");
f.users.accountant = { id: acc.id, email, password };
writeFileSync(path, JSON.stringify(f));
must(
  await admin.from("memberships").insert({
    org_id: f.org,
    school_id: f.schools[0],
    user_id: acc.id,
    role: "teacher",
  }),
  "accountant membership",
);
must(
  await owner.rpc("perm_apply", {
    _org: f.org,
    _user: acc.id,
    _changes: {
      overrides: ["view", "collect", "export"].map((action) => ({
        section: "student_finance",
        action,
        effect: "grant",
        scope: "branch",
      })),
    },
    _reason: "اختبار سند يدوي منعزل",
  }),
  "accountant grant",
);
const b = f.schools[1];
const y = must(
  await owner
    .from("academic_years")
    .insert({
      school_id: b,
      name: "1448/1449",
      start_date: "2026-08-01",
      end_date: "2027-07-31",
      is_current: true,
    })
    .select("id")
    .single(),
  "year B",
).id;
const term = must(
  await owner
    .from("terms")
    .insert({
      school_id: b,
      year_id: y,
      name: "الفصل الدراسي الأول",
      start_date: "2026-08-01",
      end_date: "2027-01-10",
    })
    .select("id")
    .single(),
  "term B",
).id;
const stage = must(
  await owner.from("stages").insert({ school_id: b, name: "الثانوية" }).select("id").single(),
  "stage B",
).id;
const grade = must(
  await owner
    .from("grades")
    .insert({ school_id: b, stage_id: stage, name: "أول" })
    .select("id")
    .single(),
  "grade B",
).id;
must(
  await owner.rpc("school_year_structure_add", {
    _school: b,
    _year: y,
    _kind: "stage",
    _name: "الثانوية",
    _stage: null,
    _order: 0,
  }),
  "offer stage B",
);
must(
  await owner.rpc("school_year_structure_add", {
    _school: b,
    _year: y,
    _kind: "grade",
    _name: "أول",
    _stage: stage,
    _order: 1,
  }),
  "offer grade B",
);
const section = must(
  await owner
    .from("sections")
    .insert({
      school_id: b,
      year_id: y,
      term_id: term,
      grade_id: grade,
      name: "ب",
      capacity: 20,
    })
    .select("id")
    .single(),
  "section B",
).id;
const student = must(
  await admin
    .from("students")
    .insert({
      school_id: b,
      full_name: "طالب بوابة ب التجريبي",
      status: "active",
    })
    .select("id")
    .single(),
  "student B",
).id;
must(
  await admin.from("enrollments").insert({
    school_id: b,
    student_id: student,
    year_id: y,
    section_id: section,
    status: "active",
  }),
  "enrollment B",
);
const nationalId = "2" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
must(
  await admin
    .from("guardians")
    .update({ national_id: nationalId })
    .eq("user_id", f.users.guardian.id),
  "synthetic guardian ID",
);
must(
  await owner.rpc("upsert_student_guardian", {
    _student: student,
    _name: "ولي أمر الدفع التجريبي",
    _phone: "",
    _national_id: nationalId,
    _relationship: "father",
  }),
  "authorized guardian B link",
);
must(
  await owner.rpc("sf_setup_save", {
    _school: b,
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
  "price B",
);
must(await owner.rpc("sf_create_tuition", { _student: student, _year: y }), "fee B");
f.studentB = student;
f.yearB = y;
f.obligationB = must(
  await admin.from("sf_obligations").select("id").eq("student_id", student).eq("term", 1).single(),
  "obligation B",
).id;
writeFileSync(path, JSON.stringify(f));
console.log("Registered fixture extended: accountant and linked school-B child");
