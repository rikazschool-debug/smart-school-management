import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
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
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (!url || !key || env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd")
  throw Error("test only");
const fx = JSON.parse(readFileSync("/tmp/browser/workspace-years/fixture.json", "utf8"));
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
let n = 0;
const check = (label: string, ok: boolean) => {
  if (!ok) throw Error(label);
  n++;
  console.log("PASS", label);
};
const owner = make(),
  guardian = make(),
  accountant = make();
for (const [c, tag] of [
  [owner, "owner"],
  [guardian, "guardian"],
  [accountant, "accountant"],
] as const) {
  const a = fx.users[tag];
  if (!a.email.endsWith("@rikaz.test")) throw Error("synthetic");
  must(await c.auth.signInWithPassword({ email: a.email, password: a.password }), "login");
}
const A = fx.schools.A,
  Y = fx.years.A,
  P = fx.students.current;
const roster = must(
  await owner.rpc("sf_report", { _school: A, _year: Y.current }),
  "historical roster",
);
const row = roster.students.find((r) => r.id === P);
check(
  "transferred student retains original-school financial history",
  !!row &&
    [600, 1000].includes(Number(row.previous)) &&
    (row.obligations ?? []).reduce((s: number, o) => s + Number(o.balance.remaining), 0) === 3000,
);
const existing = must(
  await owner.rpc("sf_get", { _student: P, _year: Y.current }),
  "existing collections",
).collections.find((r) => Number(r.amount) === 400 && r.status !== "reversed");
const collection =
  existing?.id ??
  must(
    await accountant.rpc("sf_collect", {
      _student: P,
      _request_key: crypto.randomUUID(),
      _p: {
        method: "cash",
        paid_at: "2026-12-01",
        allocations: [{ obligation_id: fx.finance.previousObligation, amount: 400 }],
      },
    }),
    "accountant old repayment",
  );
check("authorized accountant can repay old debt after transfer", typeof collection === "string");
const dash = must(await owner.rpc("sf_dashboard", { _school: A, _year: Y.current }), "dashboard");
check(
  "exact dashboard 600 previous 3600 total",
  Number(dash.previous_remaining) === 600 && Number(dash.remaining) === 3000,
);
const lines = must(
  await owner.rpc("sf_obligation_lines", { _school: A, _year: Y.current }),
  "report lines",
);
check(
  "report lines total 3600 without double count",
  lines
    .filter((r) => r.student_id === P)
    .reduce((s: number, r) => s + Number(r.balance.remaining), 0) === 3600,
);
const family = must(
  await guardian.rpc("sf_family", { _year: "2026/2027" }),
  "family",
).children.find((r) => r.student.id === P);
check(
  "guardian after transfer sees current 3000 plus previous 600",
  !!family &&
    Number(family.summary.annual.remaining) === 3000 &&
    family.previous.reduce((s: number, r) => s + Number(r.obligation.balance.remaining), 0) === 600,
);
const receipts = must(await owner.rpc("sf_student_receipts", { _student: P }), "receipts");
check(
  "new and previous original receipts accessible",
  receipts.some((r) => r.collection_id === collection) && receipts.length >= 2,
);
must(
  await owner.rpc("sf_reverse", {
    _student: P,
    _collection: collection,
    _reason: "إلغاء سداد اختبار 579",
  }),
  "reverse",
);
const restored = must(await owner.rpc("sf_dashboard", { _school: A, _year: Y.current }), "restore");
check(
  "reversal restores 1000 previous 4000 total",
  Number(restored.previous_remaining) === 1000 && Number(restored.remaining) === 3000,
);
const g = fx.graduate;
const gdata = must(await owner.rpc("sf_get", { _student: g.student, _year: g.year }), "graduate");
const obligation = gdata.previous.find((r) => Number(r.obligation.balance.remaining) > 0).obligation
  .id;
const gc = must(
  await owner.rpc("sf_collect", {
    _student: g.student,
    _request_key: crypto.randomUUID(),
    _p: {
      method: "cash",
      paid_at: "2026-12-01",
      allocations: [{ obligation_id: obligation, amount: 100 }],
    },
  }),
  "graduate repayment",
);
const ga = must(
  await owner.rpc("sf_report", { _school: g.school, _year: g.year }),
  "graduate after",
).students.find((r) => r.id === g.student);
check(
  "graduate repayment 700-100=600 without tuition or enrollment",
  ga.student_status === "graduated" &&
    Number(ga.previous) === 600 &&
    (ga.obligations ?? []).length === 0,
);
check(
  "graduate receipt opens original snapshot",
  must(await owner.rpc("sf_student_receipts", { _student: g.student }), "graduate receipts").some(
    (r) => r.collection_id === gc,
  ),
);
console.log(`${n} live financial checks passed`);
