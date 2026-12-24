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
  throw Error("test project only");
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
const must = (r: unknown, what: string) => {
  if (r.error) throw Error(what + ": " + r.error.message);
  return r.data;
};
const owner = make(),
  principal = make(),
  accountant = make();
for (const [c, tag] of [
  [owner, "owner"],
  [principal, "principal"],
  [accountant, "accountant"],
] as const) {
  const a = fx.users[tag];
  if (!a.email.endsWith("@rikaz.test")) throw Error("synthetic only");
  must(await c.auth.signInWithPassword({ email: a.email, password: a.password }), "login");
}
const A = fx.schools.A,
  Y = fx.years.A,
  P = fx.students.current;
if (
  must(await admin.from("schools").select("org_id").eq("id", A).single(), "scope").org_id !== fx.org
)
  throw Error("scope mismatch");
let pass = 0;
function check(label: string, ok: boolean) {
  if (!ok) throw Error(label);
  pass++;
  console.log("PASS", label);
}
const existing = must(
  await admin.from("sf_obligations").select("id").eq("student_id", P),
  "existing",
);
if (!existing.length) {
  const oldE = must(
    await admin
      .from("enrollments")
      .insert({
        school_id: A,
        student_id: P,
        section_id: fx.sections["A-old"],
        year_id: Y.old,
        status: "active",
        start_date: "2025-08-01",
      })
      .select("id")
      .single(),
    "historic placement",
  ).id;
  const grade = must(
    await admin.from("sections").select("grade_id").eq("id", fx.sections["A-current"]).single(),
    "grade",
  ).grade_id;
  for (const [year, amount] of [
    [Y.old, 1000],
    [Y.current, 3000],
  ]) {
    must(
      await owner.rpc("sf_setup_save", {
        _school: A,
        _kind: "price",
        _p: {
          year_id: year,
          grade_id: grade,
          kind: "tuition",
          term1: amount,
          term2: 0,
          status: "approved",
        },
      }),
      "approved price",
    );
    must(await owner.rpc("sf_create_tuition", { _student: P, _year: year }), "tuition");
  }
  must(
    await admin
      .from("enrollments")
      .update({ status: "ended", end_date: "2026-06-30" })
      .eq("id", oldE),
    "end historic placement",
  );
  const carry = {
    _org: fx.org,
    _from: "2025/2026",
    _to: "2026/2027",
    _schools: [A],
    _students: [P],
    _dirs: ["debit", "credit"],
    _request_key: crypto.randomUUID(),
    _reason: "اختبار المرفق 579",
  };
  must(await owner.rpc("sf_carry_apply", carry), "carry");
  must(await owner.rpc("sf_carry_apply", carry), "carry retry");
}
const account = must(await owner.rpc("sf_get", { _student: P, _year: Y.current }), "get");
check(
  "exact 1000 previous and 3000 current",
  account.previous.reduce((s: number, p) => s + Number(p.obligation.balance.remaining), 0) ===
    1000 && Number(account.summary.annual.remaining) === 3000,
);
const day = must(
  await admin
    .from("attendance_days")
    .select("id")
    .eq("school_id", A)
    .eq("date", "2026-01-01")
    .single(),
  "day",
).id;
const level = (l: string) =>
  owner.rpc("year_access_level", {
    _school: A,
    _years: [Y.old],
    _user: fx.users.principal.id,
    _level: l,
  });
must(await level("view"), "view grant");
const blocked = await principal.rpc("request_attendance_correction", {
  _day: day,
  _new_status: "absent",
  _new_late: 0,
  _reason: "اختبار منع التعديل",
});
check(
  "live view-only attendance correction denied by year guard",
  blocked.error?.code === "42501" && blocked.error.message.includes("العام"),
);
must(await level("edit"), "edit grant");
const correction = must(
  await principal.rpc("request_attendance_correction", {
    _day: day,
    _new_status: "absent",
    _new_late: 0,
    _reason: "اختبار السماح بالتعديل",
  }),
  "edit correction",
);
must(await level("view"), "downgrade");
const decision = await principal.rpc("decide_attendance_correction", {
  _id: correction,
  _approve: false,
  _note: "اختبار تخفيض المنح",
});
check("live downgrade blocks pending correction decision", decision.error?.code === "42501");
must(
  await owner.rpc("decide_attendance_correction", {
    _id: correction,
    _approve: false,
    _note: "إغلاق طلب اختباري",
  }),
  "owner close correction",
);
// Before placement or new-year fee setup: one imported student, zero obligations.
const promo = must(
  await owner.rpc("promo_apply", {
    _school: A,
    _from_year: Y.current,
    _to_year: Y.next,
    _items: [{ student: fx.students.sibling, action: "promote", section: null }],
  }),
  "unplaced promotion",
);
check(
  "unplaced import accepted or idempotently retained",
  promo.done === 1 || promo.skipped.some((r) => r.student === fx.students.sibling),
);
const roster = must(
  await owner.rpc("sf_report", { _school: A, _year: Y.next }),
  "unplaced finance roster",
);
const unplaced = roster.students.find((r) => r.id === fx.students.sibling);
check(
  "unplaced student included without fees",
  !!unplaced && unplaced.fees_unset && (unplaced.obligations ?? []).length === 0,
);
// Separate school keeps graduate debt out of the exact 4000-SAR dashboard scenario.
const B = fx.schools.B,
  BY = fx.years.B,
  G = fx.students.B;
const bg = must(
  await admin.from("sections").select("grade_id").eq("id", fx.sections["B-current"]).single(),
  "graduate grade",
).grade_id;
must(
  await owner.rpc("sf_setup_save", {
    _school: B,
    _kind: "price",
    _p: {
      year_id: BY.current,
      grade_id: bg,
      kind: "tuition",
      term1: 700,
      term2: 0,
      status: "approved",
    },
  }),
  "graduate price",
);
must(await owner.rpc("sf_create_tuition", { _student: G, _year: BY.current }), "graduate tuition");
must(
  await owner.rpc("promo_apply", {
    _school: B,
    _from_year: BY.current,
    _to_year: BY.next,
    _items: [{ student: G, action: "graduate" }],
  }),
  "graduate decision",
);
must(await owner.rpc("school_year_approve", { _school: B, _year: BY.next }), "graduate approval");
must(
  await owner.rpc("sf_carry_apply", {
    _org: fx.org,
    _from: "2026/2027",
    _to: "2027/2028",
    _schools: [B],
    _students: [G],
    _dirs: ["debit"],
    _request_key: crypto.randomUUID(),
    _reason: "رصيد خريج اختباري",
  }),
  "graduate carry",
);
const gr = must(
  await owner.rpc("sf_report", { _school: B, _year: BY.next }),
  "graduate roster",
).students.find((r) => r.id === G);
check(
  "graduated debtor visible without new fees",
  gr?.student_status === "graduated" &&
    Number(gr.previous) === 700 &&
    (gr.obligations ?? []).length === 0,
);
const C = must(
  await owner.rpc("org_school_save", {
    _org: fx.org,
    _id: null,
    _name: "مستودع القبول 579",
    _code: null,
    _city: "الرياض",
    _stage_type: null,
  }),
  "branch",
);
fx.schools.C = C;
writeFileSync(file, JSON.stringify(fx));
must(
  await owner.rpc("org_school_set_kind", {
    _id: C,
    _kind: "branch",
    _activity: "مستودع",
  }),
  "branch kind",
);
fx.finance = {
  student: P,
  previousObligation: account.previous.find((p) => Number(p.obligation.balance.remaining) > 0)
    .obligation.id,
};
fx.graduate = { student: G, school: B, year: BY.next };
fx.results.push({
  path: "prompt579 server preparation",
  status: "نجح",
  expected: `${pass} checks`,
  actual: `${pass} checks`,
});
writeFileSync(file, JSON.stringify(fx));
console.log(`${pass} server checks passed; browser fixture ready`);
