import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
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
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  server = process.env["SUPABASE_URL"],
  secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url ||
  !key ||
  !server ||
  !secret ||
  env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd"
)
  throw Error("test DB only");
const file = "/tmp/browser/workspace-years/fixture.json",
  fx = JSON.parse(readFileSync(file, "utf8"));
const admin = createClient(server, secret, { auth: { persistSession: false } });
const make = () =>
  createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
const must = (r: unknown, label: string) => {
  if (r.error) throw Error(label + ": " + r.error.message);
  return r.data;
};
const owner = make(),
  student = make(),
  guardian = make(),
  principal = make();
for (const [c, tag] of [
  [owner, "owner"],
  [student, "student"],
  [guardian, "guardian"],
  [principal, "principal"],
] as const) {
  const a = fx.users[tag];
  if (!a.email.endsWith("@rikaz.test")) throw Error("synthetic");
  must(await c.auth.signInWithPassword({ email: a.email, password: a.password }), "login");
}
const A = fx.schools.A,
  B = fx.schools.B,
  Y = fx.years.A,
  BY = fx.years.B;
if (
  must(await admin.from("schools").select("org_id").eq("id", A).single(), "scope").org_id !== fx.org
)
  throw Error("scope mismatch");
let n = 0;
function check(label: string, ok: boolean) {
  if (!ok) throw Error(label);
  n++;
  console.log("PASS", label);
}
// A offers only first grade next year. B offers second with a receiving section.
const source = must(
  await admin.from("sections").select("grade_id").eq("id", fx.sections["A-current"]).single(),
  "source grade",
).grade_id;
must(
  await owner.rpc("school_year_grades_set", {
    _school: A,
    _year: Y.next,
    _grades: [source],
  }),
  "offered grades",
);
const next = must(
  await admin.from("grades").select("id").eq("school_id", B).eq("name", "ثاني").single(),
  "destination grade",
).id;
const term = must(
  await admin.from("terms").select("id").eq("year_id", BY.next).limit(1).single(),
  "destination term",
).id;
const found = must(
  await admin.from("sections").select("id").eq("year_id", BY.next).eq("name", "شعبة استقبال 579"),
  "existing section",
);
const section =
  found[0]?.id ??
  must(
    await owner
      .from("sections")
      .insert({
        school_id: B,
        year_id: BY.next,
        term_id: term,
        grade_id: next,
        name: "شعبة استقبال 579",
        capacity: 30,
      })
      .select("id")
      .single(),
    "destination section",
  ).id;
const opts = must(
  await owner.rpc("promo_receiving_options", {
    _school: A,
    _from_year: Y.current,
    _to_year: Y.next,
  }),
  "receiving options",
);
check(
  "owner receives only matching next grade in other school",
  opts.some((r) => r.school === B && r.grade === next && r.source_grade_id === source),
);
const denied = await principal.rpc("promo_receiving_options", {
  _school: A,
  _from_year: Y.current,
  _to_year: Y.next,
});
check(
  "source-only staff cannot list unauthorized destination",
  (!denied.error && !denied.data.some((r) => r.school === B)) || denied.error?.code === "42501",
);
const invalid = await owner.rpc("promo_apply_with_transfers", {
  _school: A,
  _from_year: Y.current,
  _to_year: Y.next,
  _items: [
    {
      student: fx.students.current,
      action: "promote",
      receiving_school: B,
      section: fx.sections["B-current"],
    },
  ],
});
if (!fx.transfer) check("wrong-year receiving section rejected", !!invalid.error);
else
  console.log(
    "Wrong-section refusal verified on initial preparation; existing decisions remain idempotent",
  );
const same = must(
  await admin
    .from("students")
    .select("id,user_id,school_id")
    .eq("id", fx.students.current)
    .single(),
  "student before",
);
const links = must(
  await admin.from("student_guardians").select("id,guardian_id").eq("student_id", same.id),
  "links before",
);
fx.transfer = {
  student: same.id,
  school: B,
  section,
  grade: next,
  userId: same.user_id,
  links,
};
writeFileSync(file, JSON.stringify(fx));
if (process.argv.includes("--prepare")) {
  console.log(`${n} transfer preparation checks passed`);
  process.exit(0);
}
const result = must(
  await owner.rpc("promo_apply_with_transfers", {
    _school: A,
    _from_year: Y.current,
    _to_year: Y.next,
    _items: [{ student: same.id, action: "promote", receiving_school: B, section }],
  }),
  "transfer prepare",
);
check(
  "transfer recorded once or idempotently retained",
  result.done === 1 || result.skipped.some((r) => r.student === same.id),
);
check(
  "student stays in source school while preparing",
  must(
    await admin.from("students").select("school_id").eq("id", same.id).single(),
    "before approval",
  ).school_id === A,
);
check(
  "source placement remains active",
  must(
    await admin
      .from("enrollments")
      .select("status")
      .eq("student_id", same.id)
      .eq("year_id", Y.current)
      .single(),
    "source enrollment",
  ).status === "active",
);
const repeat = must(
  await owner.rpc("promo_apply_with_transfers", {
    _school: A,
    _from_year: Y.current,
    _to_year: Y.next,
    _items: [{ student: same.id, action: "promote", receiving_school: B, section }],
  }),
  "retry",
);
check("retry creates no second decision", repeat.done === 0);
must(await owner.rpc("school_year_approve", { _school: A, _year: Y.next }), "source year approval");
const after = must(
  await admin.from("students").select("id,user_id,school_id").eq("id", same.id).single(),
  "after",
);
check(
  "same student and login moved to receiving school",
  after.id === same.id && after.user_id === same.user_id && after.school_id === B,
);
check(
  "guardian links unchanged",
  JSON.stringify(
    must(
      await admin.from("student_guardians").select("id,guardian_id").eq("student_id", same.id),
      "after links",
    ),
  ) === JSON.stringify(links),
);
check(
  "new enrollment in destination section",
  must(
    await admin
      .from("enrollments")
      .select("id")
      .eq("student_id", same.id)
      .eq("section_id", section)
      .eq("status", "active"),
    "destination placement",
  ).length === 1,
);
check(
  "student can read same file after transfer",
  must(await student.from("students").select("id").eq("id", same.id), "student read").length === 1,
);
check(
  "guardian can read same child after transfer",
  must(await guardian.from("students").select("id").eq("id", same.id), "guardian read").length ===
    1,
);
console.log(`${n} transfer checks passed`);
