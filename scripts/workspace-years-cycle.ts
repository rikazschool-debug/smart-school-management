import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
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
const server = process.env["SUPABASE_URL"],
  secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url ||
  !key ||
  !server ||
  !secret ||
  env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd"
)
  throw new Error("test project only");
const file = "/tmp/browser/workspace-years/fixture.json";
const fx = JSON.parse(readFileSync(file, "utf8"));
const admin = createClient(server, secret, { auth: { persistSession: false } });
const make = () =>
  createClient(url, key, {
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
const must = (r: unknown, label: string) => {
  if (r.error) throw new Error(label + ": " + r.error.message);
  return r.data;
};
async function login(tag: string) {
  const account = fx.users[tag];
  if (!account?.email.endsWith("@rikaz.test")) throw new Error("synthetic account required");
  const c = make();
  must(
    await c.auth.signInWithPassword({
      email: account.email,
      password: account.password,
    }),
    "login",
  );
  return c;
}
const owner = await login("owner"),
  teacher = await login("teacher"),
  student = await login("student"),
  guardian = await login("guardian"),
  accountant = await login("accountant");
let passed = 0,
  failed = 0;
const check = (path: string, ok: boolean, expected: string) => {
  fx.results.push({
    path,
    expected,
    actual: ok ? expected : "did not match",
    status: ok ? "نجح" : "فشل",
  });
  if (ok) {
    passed++;
  } else {
    failed++;
  }
  console.log(ok ? "PASS" : "FAIL", path);
};
const S = fx.schools.A,
  Y = fx.years.A,
  P = fx.students.current;
const scoped = must(await admin.from("schools").select("org_id").eq("id", S).single(), "scope");
if (scoped.org_id !== fx.org) throw new Error("fixture scope mismatch");
const grade = must(
  await admin.from("sections").select("grade_id").eq("id", fx.sections["A-current"]).single(),
  "grade",
).grade_id;
must(
  await admin.from("enrollments").insert({
    school_id: S,
    student_id: P,
    section_id: fx.sections["A-old"],
    year_id: Y.old,
    status: "ended",
    start_date: "2025-08-01",
    end_date: "2026-06-30",
  }),
  "historic finance placement",
);
for (const [year, amount] of [
  [Y.old, 500],
  [Y.current, 1500],
]) {
  must(
    await owner.rpc("sf_setup_save", {
      _school: S,
      _kind: "price",
      _p: {
        year_id: year,
        grade_id: grade,
        kind: "tuition",
        term1: amount,
        term2: amount,
        status: "approved",
      },
    }),
    "price",
  );
  must(await owner.rpc("sf_create_tuition", { _student: P, _year: year }), "tuition");
}
const before = must(await owner.rpc("sf_get", { _student: P, _year: Y.old }), "old account");
check("exact previous debt", Number(before.summary.annual.remaining) === 1000, "1000 SAR");
const carry = {
  _org: fx.org,
  _from: "2025/2026",
  _to: "2026/2027",
  _schools: [S],
  _students: [P],
  _dirs: ["debit", "credit"],
  _request_key: crypto.randomUUID(),
  _reason: "اختبار قبول الأعوام",
};
must(await owner.rpc("sf_carry_apply", carry), "carry");
must(await owner.rpc("sf_carry_apply", carry), "carry retry");
const current = must(
  await owner.rpc("sf_get", { _student: P, _year: Y.current }),
  "current account",
);
const obligation = current.obligations.find((row) => row.kind === "tuition" && row.term === 1);
if (!obligation) throw new Error("tuition obligation missing");
must(
  await accountant.rpc("sf_collect", {
    _student: P,
    _request_key: crypto.randomUUID(),
    _p: {
      method: "cash",
      paid_at: "2026-12-01",
      allocations: [{ obligation_id: obligation.id, amount: 400 }],
    },
  }),
  "accountant collection",
);
const get = must(await owner.rpc("sf_get", { _student: P, _year: Y.current }), "read account");
const previous = get.previous.reduce(
  (sum: number, row) => sum + Number(row.obligation.balance.remaining),
  0,
);
check(
  "1000 previous + 3000 new - 400 payment",
  previous === 1000 && Number(get.summary.annual.remaining) === 2600,
  "3600 SAR total",
);
check(
  "retry carry once",
  new Set(get.previous.map((row) => row.obligation.id)).size === get.previous.length &&
    get.previous.length === 2,
  "two original term obligations, no duplicates",
);
const report = must(
  await owner.rpc("sf_obligation_lines", { _school: S, _year: Y.current }),
  "report",
) as unknown[];
check(
  "report exact balance parity",
  report
    .filter((row) => row.student_id === P)
    .reduce((sum, row) => sum + Number(row.balance.remaining), 0) === 3600,
  "3600 SAR",
);
const family = must(
  await guardian.rpc("sf_family", { _year: "2026/2027" }),
  "guardian account",
).children.find((row) => row.student.id === P);
check(
  "guardian exact balance parity",
  family &&
    Number(family.summary.annual.remaining) +
      family.previous.reduce(
        (sum: number, row) => sum + Number(row.obligation.balance.remaining),
        0,
      ) ===
      3600,
  "3600 SAR",
);
const preview = must(
  await owner.rpc("promo_preview", {
    _school: S,
    _from_year: Y.current,
    _to_year: Y.next,
  }),
  "promotion preview",
);
check(
  "promotion preview before withdrawal",
  preview.some((row) => row.student === fx.students.sibling),
  "sibling present in preview",
);
const enr = must(
  await admin
    .from("enrollments")
    .select("id")
    .eq("student_id", fx.students.sibling)
    .eq("year_id", Y.current)
    .eq("status", "active")
    .single(),
  "withdraw enrollment",
);
must(
  await owner.rpc("student_withdraw", {
    _enrollment: enr.id,
    _effective: "2026-12-01",
    _to_school: null,
    _to_name: null,
    _has_file: true,
    _noor: false,
    _promissory: false,
    _legal: false,
    _notes: "اختبار قبول",
  }),
  "withdraw",
);
const promo = must(
  await owner.rpc("promo_apply", {
    _school: S,
    _from_year: Y.current,
    _to_year: Y.next,
    _items: [
      { student: P, action: "promote", section: null },
      { student: fx.students.sibling, action: "promote", section: null },
    ],
  }),
  "promotion",
);
check(
  "withdrawn between preview and approval excluded",
  promo.done === 1 && promo.skipped.some((row) => row.student === fx.students.sibling),
  "one imported, withdrawn sibling excluded",
);
check(
  "current enrollment remains before year approval",
  must(
    await admin
      .from("enrollments")
      .select("status")
      .eq("student_id", P)
      .eq("year_id", Y.current)
      .single(),
    "enrollment",
  ).status === "active",
  "active",
);
const course = must(
  await admin.from("courses").select("id").eq("school_id", S).eq("year_id", Y.current).single(),
  "course",
).id;
check(
  "student retains current course before approval",
  must(await student.from("courses").select("id").eq("id", course), "student course").length === 1,
  "one current course",
);
check(
  "teacher retains current assigned course before approval",
  must(await teacher.from("courses").select("id").eq("id", course), "teacher course").length === 1,
  "one current course",
);
check(
  "withdrawn family attendance refused",
  !!(await guardian.rpc("family_attendance", { _student: fx.students.sibling })).error,
  "refused",
);
fx.finance = { student: P, expected: 3600 };
fx.promotion = { course };
writeFileSync(file, JSON.stringify(fx));
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
