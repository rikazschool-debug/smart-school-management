import "./lib/user-pool.ts";
// Previous balances (carry forward) + credit use on the shared test DB (synthetic org «اختبار المالية …», never Al-Malek). In-app only.
// Run: NODE_PATH=node_modules bun scripts/sf-carry-e2e.ts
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
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID();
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
const must = <T>(r: { data: T; error: unknown }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
async function user(tag: string) {
  const email = `sfc-${tag}-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: tag },
  });
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  return { c, id: s.data.user!.id };
}
const N = (v: unknown) => Number(v ?? 0);
const owner = await user("owner"),
  teacher = await user("teacher"),
  parent = await user("parent");
const org = must(
  await owner.c.rpc("create_organization", {
    _org_name: `اختبار المالية ${run}`,
    _school_name: "فرع الترحيل",
  }),
  "org",
) as string;
const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school")!
  .id as string;
must(
  await admin.from("memberships").insert({
    user_id: teacher.id,
    org_id: org,
    school_id: S,
    role: "teacher",
  }),
  "membership",
);
const yr = async (name: string, start: string, end: string, cur: boolean) =>
  must(
    await owner.c
      .from("academic_years")
      .insert({
        school_id: S,
        name,
        start_date: start,
        end_date: end,
        is_current: cur,
      })
      .select("id")
      .single(),
    "year " + name,
  )!.id as string;
const Y0 = await yr("1447/1448", "2025-08-01", "2026-07-31", false),
  Y = await yr("1448/1449", "2026-08-01", "2027-07-31", true);
const STG = must(
  await owner.c.from("stages").insert({ school_id: S, name: "الثانوية" }).select("id").single(),
  "stage",
)!.id;
const G = must(
  await owner.c
    .from("grades")
    .insert({ school_id: S, stage_id: STG, name: "أول" })
    .select("id")
    .single(),
  "grade",
)!.id;
for (const y of [Y0, Y])
  must(
    await owner.c.rpc("school_year_grades_set", {
      _school: S,
      _year: y,
      _grades: [G],
    }),
    "offer grade",
  ); // years now list their offered grades explicitly
const term = async (y: string, a: string, b: string, n = "الفصل الدراسي الأول") =>
  must(
    await owner.c
      .from("terms")
      .insert({ school_id: S, year_id: y, name: n, start_date: a, end_date: b })
      .select("id")
      .single(),
    "term",
  )!.id as string;
const sec = async (y: string, t: string, n: string) =>
  must(
    await owner.c
      .from("sections")
      .insert({
        school_id: S,
        grade_id: G,
        year_id: y,
        term_id: t,
        name: n,
        capacity: 30,
      })
      .select("id")
      .single(),
    "section",
  )!.id as string;
const SEC0A = await sec(Y0, await term(Y0, "2025-08-01", "2026-01-15"), "قديم1");
const SEC0 = await sec(
    Y0,
    await term(Y0, "2026-01-16", "2026-07-31", "الفصل الدراسي الثاني"),
    "قديم",
  ),
  SEC = await sec(Y, await term(Y, "2026-08-01", "2027-07-31"), "جديد");
const P = must(
  await owner.c
    .from("students")
    .insert({ school_id: S, full_name: `طالب ترحيل ${run}`, status: "active" })
    .select("id")
    .single(),
  "student",
)!.id as string;
const GU = must(
  await admin
    .from("guardians")
    .insert({ school_id: S, full_name: "ولي أمر تجريبي", user_id: parent.id })
    .select("id")
    .single(),
  "guardian",
)!.id;
must(
  await admin.from("student_guardians").insert({
    school_id: S,
    student_id: P,
    guardian_id: GU,
    relationship: "father",
    verified: true,
    can_follow: true,
  }),
  "link",
);
const price = async (y: string, t1: number, t2: number) =>
  must(
    await owner.c.rpc("sf_setup_save", {
      _school: S,
      _kind: "price",
      _p: {
        year_id: y,
        kind: "tuition",
        grade_id: G,
        term1: t1,
        term2: t2,
        status: "approved",
      },
    }),
    "price",
  ) as string;
const P0 = await price(Y0, 5000, 5000);
await price(Y, 6000, 6000);
// last year: enrolled, fees created, part paid, then enrollment ended
must(
  await admin.from("enrollments").insert({
    school_id: S,
    student_id: P,
    section_id: SEC0A,
    year_id: Y0,
    status: "ended",
  }),
  "enr0a",
);
const E0 = must(
  await admin
    .from("enrollments")
    .insert({
      school_id: S,
      student_id: P,
      section_id: SEC0,
      year_id: Y0,
      status: "active",
    })
    .select("id")
    .single(),
  "enr0",
)!.id;
must(await owner.c.rpc("sf_create_tuition", { _student: P, _year: Y0 }), "create y0");
const obs0 = must(
  await admin
    .from("sf_obligations")
    .select("id,term")
    .eq("student_id", P)
    .eq("year_id", Y0)
    .order("term"),
  "obs0",
) as unknown[];
const [o1, o2] = [obs0[0].id, obs0[1].id];
const pay = async (allocations: unknown[], key = crypto.randomUUID()) =>
  owner.c.rpc("sf_collect", {
    _student: P,
    _request_key: key,
    _p: { method: "cash", paid_at: "2026-05-01", allocations },
  });
must(
  await pay([
    { obligation_id: o1, amount: 5000 },
    { obligation_id: o2, amount: 3000 },
  ]),
  "pay y0",
);
// lower term-1 price after payment → term 1 now has a 1,000 credit
must(
  await owner.c.rpc("sf_setup_save", {
    _school: S,
    _kind: "price",
    _p: { id: P0, term1: 4000, term2: 5000, status: "approved" },
  }),
  "lower price",
);
const rp = await owner.c.rpc("sf_reprice_apply", {
  _price: P0,
  _mode: "selected",
  _students: [P],
  _reason: "اختبار رصيد دائن",
});
const b1 = must(await owner.c.rpc("sf_get", { _student: P, _year: Y0 }), "get y0");
const credit1 = N(b1.obligations.find((o) => o.id === o1)?.balance.credit);
check(
  "last year: 2,000 remaining on term 2, credit on term 1 after lowering the price",
  N(b1.summary.annual.remaining) === 2000 && credit1 === 1000,
  { rp: rp.error?.message, s: b1.summary.annual, credit1 },
);
must(await admin.from("enrollments").update({ status: "ended" }).eq("id", E0), "end enr0");
must(
  await admin.from("enrollments").insert({
    school_id: S,
    student_id: P,
    section_id: SEC,
    year_id: Y,
    status: "active",
  }),
  "enr",
);
must(await owner.c.rpc("sf_create_tuition", { _student: P, _year: Y }), "create y");

const args = {
  _org: org,
  _from: "1447/1448",
  _to: "1448/1449",
  _schools: [],
  _students: [],
  _dirs: ["debit", "credit"],
};
const tp = await teacher.c.rpc("sf_carry_preview", args);
check(
  "teacher cannot preview or carry balances",
  !!tp.error &&
    !!(
      await teacher.c.rpc("sf_carry_apply", {
        ...args,
        _request_key: crypto.randomUUID(),
        _reason: "محاولة",
      })
    ).error,
  tp.data,
);
const back = await owner.c.rpc("sf_carry_preview", {
  ...args,
  _from: "1448/1449",
  _to: "1447/1448",
});
check("carrying into an earlier year is refused", !!back.error, back.data);
const pv = must(await owner.c.rpc("sf_carry_preview", args), "preview") as unknown[];
check(
  "preview: one debit (2,000) and one credit (1,000), none carried yet",
  pv.length === 2 &&
    pv.some((r) => r.direction === "debit" && N(r.remaining) === 2000) &&
    pv.some((r) => r.direction === "credit" && N(r.credit) === 1000) &&
    pv.every((r) => !r.carried),
  pv,
);
const key = crypto.randomUUID();
const run1 = must(
  await owner.c.rpc("sf_carry_apply", {
    ...args,
    _request_key: key,
    _reason: "إقفال العام",
  }),
  "apply",
);
const run2 = must(
  await owner.c.rpc("sf_carry_apply", {
    ...args,
    _request_key: key,
    _reason: "إقفال العام",
  }),
  "apply retry",
);
const run3 = must(
  await owner.c.rpc("sf_carry_apply", {
    ...args,
    _request_key: crypto.randomUUID(),
    _reason: "إعادة",
  }),
  "apply again",
);
check(
  "carry once: retry returns same run, a second run carries nothing",
  run1.counts.items === 2 && run2.id === run1.id && run3.counts.items === 0,
  { run1, run3 },
);
let f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get y");
const prevDebit = (x: unknown) =>
  x.previous
    .filter((p) => p.direction === "debit")
    .reduce((s: number, p) => s + N(p.obligation.balance.remaining), 0);
check(
  "new year shows 2,000 previous balance separately; this year's fees stay 6,000",
  prevDebit(f) === 2000 &&
    N(f.summary.annual.net) === 6000 &&
    f.previous.some((p) => p.year === "1447/1448"),
  { prev: f.previous.length, s: f.summary.annual },
);
const all = must(await owner.c.rpc("sf_get", { _student: P, _year: null }), "get all");
check(
  "all-years view counts the old debt once (2,000 + 6,000)",
  N(all.summary.annual.remaining) === 8000,
  all.summary.annual,
);
const over = await pay([{ obligation_id: o2, amount: 2500 }]);
check("paying more than the previous balance is refused", !!over.error);
must(await pay([{ obligation_id: o2, amount: 500 }]), "pay previous");
const rc = must(
  await admin
    .from("sf_receipts")
    .select("snapshot")
    .eq("student_id", P)
    .order("issued_at", { ascending: false })
    .limit(1)
    .single(),
  "receipt",
);
check(
  "receipt names the original year of the previous balance",
  rc.snapshot.allocations[0].year === "1447/1448",
  rc.snapshot.allocations,
);
f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get y2");
check(
  "previous balance drops to 1,500 in the new year after payment",
  prevDebit(f) === 1500,
  f.previous,
);
const target = f.obligations.find((o) => o.term === 1).id;
const tc = await teacher.c.rpc("sf_credit_use", {
  _student: P,
  _request_key: crypto.randomUUID(),
  _source: o1,
  _target: target,
  _amount: 100,
  _reason: "محاولة",
});
check("teacher cannot use a credit balance", !!tc.error);
const big = await owner.c.rpc("sf_credit_use", {
  _student: P,
  _request_key: crypto.randomUUID(),
  _source: o1,
  _target: target,
  _amount: 1500,
  _reason: "أكثر من المتاح",
});
check("using more credit than available is refused", !!big.error);
const ck = crypto.randomUUID();
must(
  await owner.c.rpc("sf_credit_use", {
    _student: P,
    _request_key: ck,
    _source: o1,
    _target: target,
    _amount: 600,
    _reason: "تسوية رصيد دائن",
  }),
  "credit use",
);
must(
  await owner.c.rpc("sf_credit_use", {
    _student: P,
    _request_key: ck,
    _source: o1,
    _target: target,
    _amount: 600,
    _reason: "تسوية رصيد دائن",
  }),
  "credit retry",
);
f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get y3");
const t1 = f.obligations.find((o) => o.id === target);
const cr = f.previous.find((p) => p.direction === "credit");
check(
  "credit use applied once: term 1 remaining 5,400, credit left 400",
  N(t1.balance.remaining) === 5400 && N(cr.obligation.balance.credit) === 400,
  { t1: t1.balance, cr: cr.obligation.balance },
);
must(
  await owner.c.rpc("sf_credit_refund", {
    _student: P,
    _request_key: crypto.randomUUID(),
    _source: o1,
    _amount: 400,
    _method: "bank",
    _reason: "استرداد لولي الأمر",
  }),
  "refund",
);
f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get y4");
check(
  "refund clears the remaining credit",
  N(f.previous.find((p) => p.direction === "credit").obligation.balance.credit) === 0,
);
const d = must(await owner.c.rpc("sf_dashboard", { _school: S, _year: Y }), "dash");
check(
  "dashboard: previous 1,500 shown apart; credit use not counted as cash",
  N(d.previous_remaining) === 1500 &&
    N(d.previous_collected) === 500 &&
    N(d.cash) === 0 &&
    N(d.recorded) === 600,
  d,
);
const ar = must(await owner.c.rpc("sf_arrears", { _school: S, _year: Y }), "arrears") as unknown[];
check(
  "arrears for the new year include the previous balance flagged as previous",
  ar.some((r) => r.previous && r.obligation_id === o2),
  ar.map((r) => [r.year, r.previous]),
);
const fam = must(await parent.c.rpc("sf_family", { _year: null }), "family");
const kid = fam.children[0];
check(
  "guardian sees the current year and the same previous balance",
  fam.children.length === 1 && kid.year_key === "1448/1449" && prevDebit(kid) === 1500,
  { k: kid?.year_key, n: fam.children.length },
);
const nt = must(
  await parent.c.from("notifications").select("title").like("body", `%${run}%`),
  "notifs",
) as unknown[];
check(
  "guardian notified once about the carry and about credit use/refund",
  nt.filter((x) => x.title === "ترحيل رصيد سابق").length === 1 &&
    nt.some((x) => x.title === "استخدام رصيد دائن") &&
    nt.some((x) => x.title === "استرداد رصيد دائن"),
  nt.map((x) => x.title),
);
const anon = createClient(URL, PK, {
  auth: { persistSession: false },
  global: { fetch: shim(PK) },
});
check(
  "signed-out caller cannot read carry data",
  !!(await anon.rpc("sf_carry_preview", args)).error,
);

console.log(`\n${ok} passed, ${bad} failed — synthetic org ${org}`);
for (const u of [owner, teacher, parent])
  await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
process.exit(bad ? 1 : 0);
