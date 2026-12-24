import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((line) => line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i), line.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"],
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  server = process.env["SUPABASE_URL"],
  service = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url ||
  !key ||
  !server ||
  !service ||
  env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd"
)
  throw new Error("Authorized test project only");
const admin = createClient(server, service, {
  auth: { persistSession: false },
});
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
const tr = new TestRun(admin, "year-structure-e2e");
const fixturePath = "/tmp/browser/year-structure/fixture.json";
type Account = { id: string; email: string; password: string };
type Fixture = {
  org: string;
  schools: Record<string, string>;
  years: Record<string, Record<string, string>>;
  users: Record<string, Account>;
  stage: string;
  grade: string;
};
let org: string | null = null,
  good = 0,
  bad = 0;
const users: Record<string, Account> = {};
const must = (r: { data: unknown; error: unknown }, step: string) => {
  if (r.error) throw new Error(`${step}: ${r.error.message}`);
  return r.data;
};
const check = (name: string, condition: boolean) => {
  if (condition) {
    good++;
  } else {
    bad++;
  }
  console.log(condition ? "PASS" : "FAIL", name);
};
async function cleanup(fixture?: Fixture) {
  if (fixture) {
    org = fixture.org;
    Object.values(fixture.schools).forEach((s) => tr.addSchool(s));
    Object.values(fixture.users).forEach((u) => tr.addUser(u.id));
  }
  await tr.deleteNotifications();
  if (org) await tr.purgeOrg(org);
  for (const id of tr.users)
    must(await admin.auth.admin.deleteUser(id), "release synthetic account");
}
if (process.argv.includes("--teardown")) {
  await cleanup(JSON.parse(readFileSync(fixturePath, "utf8")) as Fixture);
  console.log("Synthetic fixture cleaned");
  process.exit(0);
}
try {
  const run = Date.now(),
    password = `Test-${crypto.randomUUID()}`;
  async function user(tag: string) {
    const email = `yst-${tag}-${run}@rikaz.test`;
    const created = must(
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: `اختبار الهيكل ${tag}` },
      }),
      "synthetic account",
    );
    tr.addUser(created.user.id);
    const c = client();
    const signed = must(await c.auth.signInWithPassword({ email, password }), "synthetic login");
    users[tag] = { id: signed.user.id, email, password };
    return { c, id: signed.user.id };
  }
  const owner = await user("owner"),
    principal = await user("principal");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار المراحل ${run}`,
      _school_name: "مدرسة الهيكل أ",
    }),
    "test org",
  ) as string;
  const A = must(await admin.from("schools").select("id").eq("org_id", org).single(), "A")
    .id as string;
  tr.addSchool(A);
  const B = must(
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مدرسة الهيكل ب",
      _code: null,
      _city: null,
      _stage_type: null,
    }),
    "B",
  ) as string;
  tr.addSchool(B);
  must(
    await admin.from("memberships").insert({
      org_id: org,
      school_id: A,
      user_id: principal.id,
      role: "principal",
      is_active: true,
    }),
    "principal membership",
  );
  for (const [name, start, end] of [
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
        _terms: [
          {
            name: "الفصل الأول",
            start_date: start,
            end_date: start?.replace("-08-01", "-12-31"),
          },
        ],
      }),
      "years",
    );
  }
  const years: Fixture["years"] = {};
  for (const [name, school] of [
    ["A", A],
    ["B", B],
  ]) {
    const rows = must(
      await admin
        .from("academic_years")
        .select("id,name")
        .eq("school_id", school)
        .order("start_date"),
      "year ids",
    ) as { id: string; name: string }[];
    const first = rows[0],
      next = rows[1];
    if (!first || !next || !name) throw new Error("two years required");
    years[name] = { first: first.id, next: next.id };
  }
  const y = years["A"]?.["first"],
    other = years["A"]?.["next"],
    by = years["B"]?.["first"];
  if (!y || !other || !by) throw new Error("fixture scope missing");
  const structure = async (school: string, year: string, c = owner.c) =>
    must(
      await c.rpc("school_year_structure" as never, { _school: school, _year: year } as never),
      "read structure",
    ) as {
      stages: { id: string; name: string }[];
      grades: { id: string; name: string }[];
    };
  const add = (kind: string, name: string, stage: string | null = null, year = y, c = owner.c) =>
    c.rpc(
      "school_year_structure_add" as never,
      {
        _school: A,
        _year: year,
        _kind: kind,
        _name: name,
        _stage: stage,
        _order: 0,
      } as never,
    );
  check("1 unconfigured school/year is empty", (await structure(A, y)).stages.length === 0);
  const stage = must(await add("stage", "الابتدائية"), "add stage") as string;
  check(
    "2 stage immediately allocated to selected school/year",
    (await structure(A, y)).stages[0]?.id === stage,
  );
  const second = must(await add("grade", "ثاني", stage), "add second") as string;
  const grade = must(await add("grade", "أول", stage), "add first") as string;
  const ordered = await structure(A, y);
  check(
    "3 grades sorted academically despite reverse addition",
    ordered.grades[0]?.name === "أول" && ordered.grades[1]?.name === "ثاني",
  );
  check(
    "4 stage counter source contains exactly two grades",
    ordered.grades.length === 2 && ordered.stages.length === 1,
  );
  check("5 duplicate stage refused", !!(await add("stage", "الابتدائية")).error);
  check("6 duplicate grade refused", !!(await add("grade", "أول", stage)).error);
  check(
    "7 other school remains unconfigured",
    (await structure(B, by)).grades.length === 0 && (await structure(B, by)).stages.length === 0,
  );
  check("8 other year remains unconfigured", (await structure(A, other)).stages.length === 0);
  check(
    "9 mismatched school/year refused",
    !!(await owner.c.rpc("school_year_structure" as never, { _school: B, _year: y } as never))
      .error,
  );
  check(
    "10 principal cannot allocate stages",
    !!(await add("stage", "الثانوية", null, y, principal.c)).error,
  );
  check(
    "11 principal reads same grade ids",
    (await structure(A, y, principal.c)).grades[0]?.id === grade,
  );
  check(
    "12 direct link insertion denied",
    !!(
      await principal.c
        .from("school_year_stages" as never)
        .insert({ school_id: A, year_id: y, stage_id: stage } as never)
    ).error,
  );
  check(
    "13 anonymous mutation denied",
    !!(await add("stage", "الثانوية", null, y, client())).error,
  );
  check(
    "14 anonymous structure denied",
    !!(await client().rpc("school_year_structure" as never, { _school: A, _year: y } as never))
      .error,
  );
  const term = must(
    await admin.from("terms").select("id").eq("year_id", y).limit(1).single(),
    "term",
  ).id;
  must(
    await owner.c.from("sections").insert({
      school_id: A,
      year_id: y,
      term_id: term,
      grade_id: grade,
      name: "شعبة التحقق",
      capacity: 30,
    }),
    "create configured section",
  );
  check("15 configured grade can create a section", true);
  const otherTerm = must(
    await admin.from("terms").select("id").eq("year_id", other).limit(1).single(),
    "other term",
  ).id;
  check(
    "16 unconfigured year refuses section grade",
    !!(
      await owner.c.from("sections").insert({
        school_id: A,
        year_id: other,
        term_id: otherTerm,
        grade_id: grade,
        name: "مرفوضة",
        capacity: 30,
      })
    ).error,
  );
  const reused = must(await add("stage", "الابتدائية", null, other), "reuse stage") as string;
  const reusedGrade = must(await add("grade", "أول", reused, other), "reuse grade") as string;
  check("17 existing definitions reused across years", reused === stage && reusedGrade === grade);
  check(
    "18 unselected grade stays outside other year",
    (await structure(A, other)).grades.length === 1,
  );
  check(
    "19 cannot remove grade with historic section",
    !!(
      await owner.c.rpc(
        "school_year_grades_set" as never,
        { _school: A, _year: y, _grades: [second] } as never,
      )
    ).error,
  );
  const audit = must(
    await admin
      .from("access_audit")
      .select("id")
      .eq("org_id", org)
      .eq("action", "school_year_structure_add"),
    "audit",
  ) as unknown[];
  check("20 successful allocations audited once", audit.length === 5);
  // A browser starts with a clean next year and creates new scoped stage/grade there.
  const fixture: Fixture = {
    org,
    schools: { A, B },
    years,
    users,
    stage,
    grade,
  };
  mkdirSync("/tmp/browser/year-structure", { recursive: true });
  writeFileSync(fixturePath, JSON.stringify(fixture));
  console.log(`${good} passed, ${bad} failed`);
} catch (error) {
  bad++;
  console.error(error instanceof Error ? error.message : "Test failure");
} finally {
  if (!process.argv.includes("--keep") || bad) await cleanup();
}
process.exit(bad ? 1 : 0);
