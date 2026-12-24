import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";

const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((line) => line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"],
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const serverUrl = process.env["SUPABASE_URL"],
  serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url ||
  !key ||
  !serverUrl ||
  !serviceKey ||
  env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd"
)
  throw new Error("Only the authorized Rikaz test project is supported");
const admin = createClient(serverUrl, serviceKey, {
  auth: { persistSession: false },
});
const tr = new TestRun(admin, "workspace-years-e2e");
const fixturePath = "/tmp/browser/workspace-years/fixture.json";
// Synthetic fixture values only. Never print credentials or RPC rows.
type Account = { id: string; email: string; password: string };
type Fixture = {
  org: string;
  schools: Record<string, string>;
  years: Record<string, Record<string, string>>;
  sections: Record<string, string>;
  students: Record<string, string>;
  users: Record<string, Account>;
  results: { path: string; expected: string; actual: string; status: string }[];
};
const client = () =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
const must = (result: { data: unknown; error: unknown }, step: string) => {
  if (result.error) throw new Error(`${step}: ${result.error.message}`);
  return result.data;
};
let bad = 0,
  good = 0;
const results: Fixture["results"] = [];
function check(path: string, condition: boolean, expected: string) {
  results.push({
    path,
    expected,
    actual: condition ? expected : "did not match",
    status: condition ? "نجح" : "فشل",
  });
  if (condition) {
    good++;
  } else {
    bad++;
  }
  console.log(condition ? "PASS" : "FAIL", path);
}
const accounts: Fixture["users"] = {};
let org: string | null = null;
async function cleanup(fixture?: Fixture) {
  if (fixture) {
    for (const school of Object.values(fixture.schools)) tr.addSchool(school);
    for (const user of Object.values(fixture.users)) tr.addUser(user.id);
    org = fixture.org;
  }
  await tr.deleteNotifications();
  if (org) await tr.purgeOrg(org);
  for (const user of tr.users) {
    const result = await admin.auth.admin.deleteUser(user);
    if (result.error) throw new Error("test account cleanup failed");
  }
}
if (process.argv.includes("--teardown")) {
  await cleanup(JSON.parse(readFileSync(fixturePath, "utf8")) as Fixture);
  console.log("Synthetic fixture retired/purged and test accounts released");
  process.exit(0);
}
try {
  const run = Date.now(),
    password = `Test-${crypto.randomUUID()}`;
  async function user(tag: string) {
    const email = `wsy-${tag}-${run}@rikaz.test`;
    const created = must(
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: `اختبار الأعوام ${tag}` },
      }),
      "synthetic account",
    );
    tr.addUser(created.user.id);
    const c = client();
    const auth = must(await c.auth.signInWithPassword({ email, password }), "sign in");
    accounts[tag] = { id: auth.user.id, email, password };
    return { c, id: auth.user.id };
  }
  const owner = await user("owner"),
    teacher = await user("teacher"),
    principal = await user("principal"),
    student = await user("student"),
    guardian = await user("guardian"),
    accountant = await user("accountant");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `قبول الأعوام ${run}`,
      _school_name: "مدرسة القبول أ",
    }),
    "organization",
  );
  const A = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school A")
    .id as string;
  tr.addSchool(A);
  const B = must(
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مدرسة القبول ب",
      _code: null,
      _city: null,
      _stage_type: null,
    }),
    "school B",
  ) as string;
  tr.addSchool(B);
  const schools = { A, B };
  const years: Fixture["years"] = { A: {}, B: {} };
  for (const [name, start, end] of [
    ["2025/2026", "2025-08-01", "2026-06-30"],
    ["2026/2027", "2026-08-01", "2027-06-30"],
    ["2027/2028", "2027-08-01", "2028-06-30"],
  ]) {
    must(
      await owner.c.rpc("org_year_save", {
        _org: org,
        _old: null,
        _name: name,
        _start: start,
        _end: end,
        _current: null,
        _terms: [{ name: "الفصل الدراسي الأول", start_date: start, end_date: end }],
      }),
      "group year",
    );
  }
  for (const [unit, school] of Object.entries(schools)) {
    const rows = must(
      await admin.from("academic_years").select("id,name").eq("school_id", school),
      "years",
    ) as { id: string; name: string }[];
    const byName = Object.fromEntries(rows.map((row) => [row.name, row.id]));
    years[unit] = {
      old: String(byName["2025/2026"]),
      current: String(byName["2026/2027"]),
      next: String(byName["2027/2028"]),
    };
    must(
      await owner.c.rpc("school_year_approve", {
        _school: school,
        _year: byName["2025/2026"],
      }),
      "approve old",
    );
    must(
      await owner.c.rpc("school_year_approve", {
        _school: school,
        _year: byName["2026/2027"],
      }),
      "approve current",
    );
  }
  const ay = years["A"],
    by = years["B"];
  if (!ay || !by) throw new Error("year fixture missing");
  must(
    await admin
      .from("memberships")
      .insert([
        {
          user_id: teacher.id,
          org_id: org,
          school_id: A,
          role: "teacher",
          is_active: true,
        },
        {
          user_id: principal.id,
          org_id: org,
          school_id: A,
          role: "principal",
          is_active: true,
        },
        {
          user_id: student.id,
          org_id: org,
          school_id: A,
          role: "student",
          is_active: true,
        },
        {
          user_id: guardian.id,
          org_id: org,
          school_id: A,
          role: "guardian",
          is_active: true,
        },
        {
          user_id: accountant.id,
          org_id: org,
          school_id: A,
          role: "teacher",
          is_active: true,
        },
      ])
      .select("id"),
    "memberships",
  );
  must(
    await owner.c.rpc("perm_apply", {
      _org: org,
      _user: accountant.id,
      _changes: {
        overrides: ["view", "collect", "export"].map((action) => ({
          section: "student_finance",
          action,
          effect: "grant",
          scope: "branch",
        })),
      },
      _reason: "اختبار الأعوام",
    }),
    "accountant permission",
  );
  const teacherId = must(
    await admin
      .from("teachers")
      .insert({
        school_id: A,
        user_id: teacher.id,
        full_name: "معلم القبول",
        status: "active",
      })
      .select("id")
      .single(),
    "teacher",
  ).id;
  for (const [who, name, teacherRow] of [
    [principal, "إداري القبول", null],
    [teacher, "معلم القبول", teacherId],
    [accountant, "محاسب القبول", null],
  ] as const) {
    must(
      await owner.c.rpc("hr_employee_save", {
        _org: org,
        _id: null,
        _p: {
          full_name: name,
          user_id: who.id,
          school_id: A,
          teacher_id: teacherRow,
          job_title: teacherRow ? "معلم" : "إداري",
        },
      }),
      "HR employee",
    );
  }
  const overview = must(
    await owner.c.rpc("org_schools_overview", { _org: org }),
    "overview",
  ) as unknown[];
  check(
    "actual HR staff count",
    overview.find((row) => row.id === A)?.staff_total === 3 &&
      overview.find((row) => row.id === B)?.staff_total === 0,
    "A=3; B=0",
  );
  const sections: Fixture["sections"] = {};
  const grades: Record<string, string> = {};
  for (const [unit, school] of Object.entries(schools)) {
    const stage = must(
      await owner.c
        .from("stages")
        .insert({ school_id: school, name: "المتوسطة" })
        .select("id")
        .single(),
      "stage",
    ).id;
    for (const [gradeName, order] of [
      ["أول", 1],
      ["ثاني", 2],
    ] as const)
      grades[`${unit}${order}`] = must(
        await owner.c
          .from("grades")
          .insert({
            school_id: school,
            stage_id: stage,
            name: gradeName,
            sort_order: order,
          })
          .select("id")
          .single(),
        "grade",
      ).id;
    for (const label of ["old", "current"]) {
      const year = years[unit]?.[label];
      const term = must(
        await admin.from("terms").select("id").eq("year_id", year).limit(1).single(),
        "term",
      ).id;
      sections[`${unit}-${label}`] = must(
        await owner.c
          .from("sections")
          .insert({
            school_id: school,
            year_id: year,
            term_id: term,
            grade_id: grades[`${unit}1`],
            name: `${unit}-${label}`,
            capacity: 30,
          })
          .select("id")
          .single(),
        "section",
      ).id;
    }
  }
  const students: Fixture["students"] = {};
  for (const [tag, name, school, year, section, uid] of [
    ["old", "طالب العام السابق", A, ay["old"], sections["A-old"], null],
    ["current", "طالب العام الحالي", A, ay["current"], sections["A-current"], student.id],
    ["sibling", "أخ منتظم", A, ay["current"], sections["A-current"], null],
    ["B", "طالب المدرسة ب", B, by["current"], sections["B-current"], null],
  ] as const) {
    const id = must(
      await admin
        .from("students")
        .insert({
          school_id: school,
          full_name: name,
          status: "active",
          user_id: uid,
        })
        .select("id")
        .single(),
      "student",
    ).id as string;
    students[tag] = id;
    must(
      await admin
        .from("enrollments")
        .insert({
          school_id: school,
          student_id: id,
          year_id: year,
          section_id: section,
          status: labelStatus(tag),
          start_date: tag === "old" ? "2025-08-01" : "2026-08-01",
        })
        .select("id"),
      "enrollment",
    );
  }
  function labelStatus(tag: string) {
    return tag === "old" ? "ended" : "active";
  }
  const guardianId = must(
    await admin
      .from("guardians")
      .insert({
        school_id: A,
        full_name: "ولي أمر القبول",
        user_id: guardian.id,
      })
      .select("id")
      .single(),
    "guardian",
  ).id;
  for (const tag of ["current", "sibling"])
    must(
      await admin
        .from("student_guardians")
        .insert({
          school_id: A,
          student_id: students[tag],
          guardian_id: guardianId,
          relationship: "father",
          verified: true,
          can_follow: true,
        })
        .select("id"),
      "guardian link",
    );
  const subject = must(
    await admin.from("subjects").insert({ school_id: A, name: "علوم" }).select("id").single(),
    "subject",
  ).id;
  const term = must(
    await admin.from("terms").select("id").eq("year_id", ay["current"]).limit(1).single(),
    "current term",
  ).id;
  const course = must(
    await admin
      .from("courses")
      .insert({
        school_id: A,
        year_id: ay["current"],
        term_id: term,
        section_id: sections["A-current"],
        subject_id: subject,
      })
      .select("id")
      .single(),
    "course",
  ).id;
  const assignment = must(
    await owner.c
      .from("teacher_assignments")
      .insert({
        school_id: A,
        teacher_id: teacherId,
        course_id: course,
        status: "pending",
        start_date: "2026-08-01",
      })
      .select("id")
      .single(),
    "assignment",
  ).id;
  must(
    await owner.c.rpc("decide_assignment", { _id: assignment, _approve: true }),
    "assignment approval",
  );
  must(
    await admin
      .from("attendance_days")
      .insert({
        school_id: A,
        student_id: students["old"],
        date: "2026-01-01",
        status: "present",
        source: "manual",
      })
      .select("id"),
    "historic attendance",
  );
  const dayRows = async () =>
    must(
      await principal.c.rpc("att_day_rows", {
        _school: A,
        _from: "2026-01-01",
        _to: "2026-01-01",
        _status: null,
      }),
      "day rows",
    ) as unknown[];
  check("closed attendance before grant", (await dayRows()).length === 0, "0 rows");
  must(
    await owner.c.rpc("year_access_set", {
      _school: A,
      _years: [ay["old"]],
      _user: principal.id,
      _role: null,
      _allow: true,
    }),
    "year grant",
  );
  check("closed attendance after grant", (await dayRows()).length === 1, "1 row");
  check(
    "grant does not open another school",
    (
      await principal.c.rpc("att_day_rows", {
        _school: B,
        _from: "2026-01-01",
        _to: "2026-01-01",
        _status: null,
      })
    ).data?.length === 0,
    "0 rows",
  );
  must(
    await owner.c.rpc("year_access_set", {
      _school: A,
      _years: [ay["old"]],
      _user: principal.id,
      _role: null,
      _allow: null,
    }),
    "revoke grant",
  );
  check("closed attendance next request after revoke", (await dayRows()).length === 0, "0 rows");
  const anon = client();
  check(
    "anonymous cannot call year homework RPC",
    !!(
      await anon.rpc("homework_list_year", {
        _year: ay["current"],
        _school: A,
        _course: null,
        _status: null,
        _q: null,
        _limit: 20,
        _offset: 0,
        _kind: "homework",
      })
    ).error,
    "permission refused",
  );
  check(
    "empty preparation year has no students or sections",
    (
      await admin
        .from("enrollments")
        .select("id", { count: "exact", head: true })
        .eq("year_id", ay["next"])
    ).count === 0 &&
      (
        await admin
          .from("sections")
          .select("id", { count: "exact", head: true })
          .eq("year_id", ay["next"])
      ).count === 0,
    "0 students; 0 sections",
  );
  const fixture: Fixture = {
    org,
    schools,
    years,
    sections,
    students,
    users: accounts,
    results,
  };
  mkdirSync("/tmp/browser/workspace-years", { recursive: true });
  writeFileSync(fixturePath, JSON.stringify(fixture));
  console.log(`${good} passed, ${bad} failed; synthetic browser fixture ready`);
  if (!process.argv.includes("--keep")) await cleanup();
} catch (error) {
  console.error(error instanceof Error ? error.message : "fixture failure");
  bad++;
  await cleanup();
}
process.exit(bad ? 1 : 0);
