import "./lib/user-pool.ts";
// Previous-balance drill-down (sf_previous_detail / sf_family_previous) on the sf-prev-fixture data.
// Run after `sf-prev-fixture.ts setup`:  NODE_PATH=node_modules bun scripts/sf-prev-e2e.ts before | pay
//  before: family 1,500 = 1,000 tuition + 500 transport, accounting 2,500, guardian isolation, unset fees keep the previous balance
//  pay:    400 cash on the first child's previous balance → 600 / 500 / 1,100 in both views, one receipt
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL = env.VITE_SUPABASE_URL,
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const fx = JSON.parse(readFileSync("/tmp/browser/sfprev/fixture.json", "utf8"));
const mode = process.argv[2] ?? "before";
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e));
};
const login = async (tag: string) => {
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({
    email: fx.users[tag].email,
    password: fx.pw,
  });
  if (s.error) throw s.error;
  return c;
};
const N = (v: unknown) => Number(v ?? 0);
const rem = (rows: unknown[], f: (r: unknown) => boolean = () => true) =>
  rows.filter(f).reduce((s, r) => s + N(r.balance.remaining), 0);
const owner = await login("owner"),
  acc = await login("accountant"),
  parent = await login("guardian"),
  other = await login("other");
const anon = createClient(URL, PK, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: shim(PK) },
});
const famPrev = async (c: unknown, st: string | null = null) =>
  c.rpc("sf_family_previous", { _year: null, _student: st });
const staffPrev = async (c: unknown, st: string | null = null) =>
  c.rpc("sf_previous_detail", { _school: fx.A, _year: fx.Y2, _student: st });
const familyTotal = async () => {
  const f = (await parent.rpc("sf_family", { _year: null })).data;
  return f.children.reduce(
    (s: number, k) =>
      s + k.previous.reduce((a: number, p) => a + N(p.obligation.balance.remaining), 0),
    0,
  );
};
const expect =
  mode === "pay"
    ? { k1: 600, k2: 500, family: 1100, school: 2100 }
    : { k1: 1000, k2: 500, family: 1500, school: 2500 };

if (mode === "pay") {
  const r = await acc.rpc("sf_collect", {
    _student: fx.K1,
    _request_key: crypto.randomUUID(),
    _p: {
      method: "cash",
      paid_at: new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10),
      allocations: [{ obligation_id: fx.K1_OB, amount: 400 }],
    },
  });
  check(
    "accountant records 400 cash on the first child's previous balance",
    !r.error,
    r.error?.message,
  );
}
// guardian view
const fp = await famPrev(parent);
const rows: unknown[] = fp.data ?? [];
check(
  `family previous total = ${expect.family} and equals the family accounts total`,
  !fp.error && rem(rows) === expect.family && (await familyTotal()) === expect.family,
  { e: fp.error?.message, sum: rem(rows) },
);
check(
  `first child ${expect.k1} tuition, second child ${expect.k2} transport`,
  rem(rows, (r) => r.student_id === fx.K1 && r.kind === "tuition") === expect.k1 &&
    rem(rows, (r) => r.student_id === fx.K2 && r.kind === "transport") === expect.k2 &&
    rows.every((r) => [fx.K1, fx.K2].includes(r.student_id)),
  rows.map((r) => [r.student, r.kind, r.balance.remaining]),
);
const one: unknown[] = (await famPrev(parent, fx.K1)).data ?? [];
check(
  "choosing the first child returns only his items",
  one.length > 0 && one.every((r) => r.student_id === fx.K1) && rem(one) === expect.k1,
  one.length,
);
check(
  "each item carries the original school/year, gross, discount, paid and the linked guardian",
  rows.every(
    (r) =>
      r.school &&
      r.year === "1447/1448" &&
      r.guardian === "ناصر العتيبي" &&
      ["gross", "discount", "recorded", "remaining"].every((k) => k in r.balance),
  ),
  rows[0],
);
const fam = (await parent.rpc("sf_family", { _year: null })).data;
const k2 = fam.children.find((c) => c.student.id === fx.K2);
check(
  "second child: this year's fees are not set up, the previous balance still shows",
  k2.obligations.filter((o) => o.status !== "void").length === 0 && k2.previous.length === 1,
  { ob: k2.obligations.length, prev: k2.previous.length },
);
// accounting view
const sp = await staffPrev(acc);
const srows: unknown[] = sp.data ?? [];
const dash = (await acc.rpc("sf_dashboard", { _school: fx.A, _year: fx.Y2 })).data;
check(
  `accounting: items sum = dashboard previous remaining = ${expect.school}`,
  !sp.error && rem(srows) === expect.school && N(dash.previous_remaining) === expect.school,
  { e: sp.error?.message, sum: rem(srows), dash: dash?.previous_remaining },
);
const rep = (await acc.rpc("sf_report", { _school: fx.A, _year: fx.Y2 })).data;
check(
  "accounting: each student's items equal his «رصيد سابق» in the accounts list",
  rep.students.every((s) => rem(srows, (r) => r.student_id === s.id) === N(s.previous)),
  rep.students.map((s) => [s.name, s.previous]),
);
check(
  "accounting matches the guardian account for both children",
  rem(srows, (r) => r.student_id === fx.K1) === expect.k1 &&
    rem(srows, (r) => r.student_id === fx.K2) === expect.k2,
);
check(
  "a student without a linked guardian has a null guardian («غير مرتبط»)",
  srows.filter((r) => r.student_id === fx.UNL).every((r) => r.guardian === null) &&
    srows.some((r) => r.student_id === fx.UNL),
);
check(
  "original receipts come with the payments of an item",
  srows.flatMap((r) => r.payments).every((p) => p.receipt?.number && p.receipt?.snapshot),
);
if (mode === "pay") {
  const it = srows.find((r) => r.obligation_id === fx.K1_OB);
  check(
    "the 400 payment appears once on the item with its receipt; sibling untouched",
    it.payments.filter((p) => N(p.amount) === 400 && p.status !== "reversed" && p.receipt)
      .length === 1 && N(it.balance.recorded) === 400,
    it.payments,
  );
}
// server-side access
const x1 = await famPrev(other, fx.K1),
  x2 = await other.rpc("sf_get", { _student: fx.K1, _year: fx.Y2 }),
  x3 = await other.rpc("sf_student_receipts", { _student: fx.K1 });
check(
  "another guardian cannot read this family's child: details, account and receipts refused",
  !!x1.error && !!x2.error && !!x3.error,
  [x1.data, x2.data, x3.data],
);
const mine: unknown[] = (await famPrev(other)).data ?? [];
check(
  "another guardian sees only his own child (700)",
  mine.every((r) => r.student_id === fx.OUT) && rem(mine) === 700,
  mine.length,
);
check(
  "a guardian cannot open the accounting breakdown; signed-out callers are refused",
  !!(await staffPrev(parent)).error &&
    !!(await staffPrev(anon)).error &&
    !!(await famPrev(anon)).error,
);
check(
  "the owner reads the same accounting total",
  rem(((await staffPrev(owner)).data ?? []) as unknown[]) === expect.school,
);
console.log(`\n${mode}: ${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
