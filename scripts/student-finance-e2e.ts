import "./lib/user-pool.ts";
// Student finance on the shared test DB with synthetic users and a new synthetic org (never Al-Malek).
// Run: NODE_PATH=node_modules bun scripts/student-finance-e2e.ts
// sf_events is append-only by design, so the synthetic org stays in the test DB (named «اختبار المالية …»).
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
  const email = `sf-${tag}-${run}@rikaz.test`;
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
const owner = await user("owner"),
  teacher = await user("teacher");
const org = must(
  await owner.c.rpc("create_organization", {
    _org_name: `اختبار المالية ${run}`,
    _school_name: "فرع المالية",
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
const Y = must(
  await owner.c
    .from("academic_years")
    .insert({
      school_id: S,
      name: "1448/1449",
      start_date: "2026-08-01",
      end_date: "2027-07-31",
      is_current: true,
    })
    .select("id")
    .single(),
  "year",
)!.id;
const ST = must(
  await owner.c.from("stages").insert({ school_id: S, name: "الثانوية" }).select("id").single(),
  "stage",
)!.id;
const G = must(
  await owner.c
    .from("grades")
    .insert({ school_id: S, stage_id: ST, name: "أول" })
    .select("id")
    .single(),
  "grade",
)!.id;
const T1 = must(
  await owner.c
    .from("terms")
    .insert({
      school_id: S,
      year_id: Y,
      name: "الفصل الدراسي الأول",
      start_date: "2026-08-01",
      end_date: "2027-01-15",
    })
    .select("id")
    .single(),
  "term",
)!.id;
const T2 = must(
  await owner.c
    .from("terms")
    .insert({
      school_id: S,
      year_id: Y,
      name: "الفصل الدراسي الثاني",
      start_date: "2027-01-16",
      end_date: "2027-07-31",
    })
    .select("id")
    .single(),
  "term2",
)!.id;
const SEC = must(
  await owner.c
    .from("sections")
    .insert({
      school_id: S,
      grade_id: G,
      year_id: Y,
      term_id: T1,
      name: "أ",
      capacity: 30,
    })
    .select("id")
    .single(),
  "section",
)!.id;
const P = must(
  await owner.c
    .from("students")
    .insert({ school_id: S, full_name: `طالب مالية ${run}`, status: "active" })
    .select("id")
    .single(),
  "student",
)!.id;
const SECB = must(
  await owner.c
    .from("sections")
    .insert({
      school_id: S,
      grade_id: G,
      year_id: Y,
      term_id: T2,
      name: "أ2",
      capacity: 30,
    })
    .select("id")
    .single(),
  "section t2",
)!.id;
must(
  await admin.from("enrollments").insert({
    school_id: S,
    student_id: P,
    section_id: SEC,
    year_id: Y,
    status: "ended",
  }),
  "enrollment t1",
);
must(
  await admin.from("enrollments").insert({
    school_id: S,
    student_id: P,
    section_id: SECB,
    year_id: Y,
    status: "active",
  }),
  "enrollment t2",
);
const B = must(
  await admin
    .from("mt_buses")
    .insert({
      org_id: org,
      school_id: S,
      code: `QA${run % 10000}`,
      plate: "QA-1",
      capacity: 1,
      active: true,
      op_status: "available",
      created_by: owner.id,
    })
    .select("id")
    .single(),
  "bus",
)!.id;

const save = (c: unknown, kind: string, p: unknown) =>
  c.rpc("sf_setup_save", { _school: S, _kind: kind, _p: p });
const tp = await save(teacher.c, "price", {
  year_id: Y,
  kind: "tuition",
  grade_id: G,
  term1: 1,
  term2: 1,
});
check("teacher cannot set prices", !!tp.error, tp.data);
const price = must(
  await save(owner.c, "price", {
    year_id: Y,
    kind: "tuition",
    grade_id: G,
    term1: 5000,
    term2: 4000,
    status: "draft",
  }),
  "price",
);
const draft = await owner.c.rpc("sf_create_tuition", { _student: P, _year: Y });
check("draft price does not create obligations", !!draft.error, draft.data);
must(
  await save(owner.c, "price", {
    id: price,
    term1: 5000,
    term2: 4000,
    status: "approved",
  }),
  "approve",
);
must(await owner.c.rpc("sf_create_tuition", { _student: P, _year: Y }), "create tuition");
must(await owner.c.rpc("sf_create_tuition", { _student: P, _year: Y }), "repeat create");
let f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get");
check(
  "two tuition obligations, no duplicates on repeat",
  f.obligations.length === 2,
  f.obligations.length,
);
check("annual net 9000", Number(f.summary.annual.net) === 9000, f.summary.annual);
must(
  await save(owner.c, "price", {
    id: price,
    term1: 6000,
    term2: 4000,
    status: "approved",
  }),
  "reprice",
);
f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get2");
check(
  "price change keeps existing obligation at 5000",
  Number(f.obligations.find((o) => o.term === 1).amount) === 5000,
  f.obligations,
);
const ob1 = f.obligations.find((o) => o.term === 1).id;
const key = crypto.randomUUID(),
  pay = {
    method: "cash",
    paid_at: "2026-11-24",
    allocations: [{ obligation_id: ob1, amount: 2000 }],
  };
must(await owner.c.rpc("sf_collect", { _student: P, _request_key: key, _p: pay }), "collect");
const again = await owner.c.rpc("sf_collect", {
  _student: P,
  _request_key: key,
  _p: pay,
});
const over = await owner.c.rpc("sf_collect", {
  _student: P,
  _request_key: crypto.randomUUID(),
  _p: { ...pay, allocations: [{ obligation_id: ob1, amount: 3001 }] },
});
check("retry with same key does not duplicate", !again.error, again.error);
check("payment above remaining is rejected", !!over.error, over.data);
f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get3");
check(
  "term 1 remaining 3000 after partial payment",
  Number(f.obligations.find((o) => o.term === 1).balance.remaining) === 3000,
  f.obligations[0].balance,
);
const tg = await teacher.c.rpc("sf_get", { _student: P, _year: Y });
check("teacher without finance permission cannot read", !!tg.error, tg.data);
const noPrice = await owner.c.rpc("sf_transport_save", {
  _student: P,
  _year: Y,
  _term: 1,
  _p: { active: true, bus_id: B, transport_type: "round_trip" },
});
check("transport without approved price rejected", !!noPrice.error, noPrice.data);
must(
  await save(owner.c, "price", {
    year_id: Y,
    kind: "transport",
    transport_type: "round_trip",
    term1: 1500,
    term2: 1500,
    status: "approved",
  }),
  "transport price",
);
must(
  await owner.c.rpc("sf_transport_save", {
    _student: P,
    _year: Y,
    _term: 1,
    _p: { active: true, bus_id: B, transport_type: "round_trip" },
  }),
  "transport",
);
const roster = must(await owner.c.rpc("sf_bus_roster", { _bus: B, _year: Y, _term: 1 }), "roster");
check("student added to bus roster", roster.length === 1, roster);
f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get4");
check(
  "transport obligation 1500 for term 1",
  Number(f.obligations.find((o) => o.kind === "transport").amount) === 1500,
  f.obligations,
);

// Phase 2: automatic obligations on placement (enrolled terms only), bulk preview, per-direction seats, siblings.
const SEC2 = must(
  await owner.c
    .from("sections")
    .insert({
      school_id: S,
      grade_id: G,
      year_id: Y,
      term_id: T1,
      name: "ب",
      capacity: 30,
    })
    .select("id")
    .single(),
  "section2",
)!.id;
const P2 = must(
  await owner.c
    .from("students")
    .insert({ school_id: S, full_name: `أخ مالية ${run}`, status: "active" })
    .select("id")
    .single(),
  "student2",
)!.id;
const GU = must(
  await admin
    .from("guardians")
    .insert({
      school_id: S,
      full_name: `ولي مالية ${run}`,
      national_id: `1${String(run % 1000000000).padStart(9, "0")}`,
    })
    .select("id")
    .single(),
  "guardian",
)!.id;
must(
  await admin.from("student_guardians").insert([
    {
      school_id: S,
      student_id: P,
      guardian_id: GU,
      verified: true,
      relationship: "father",
    },
    {
      school_id: S,
      student_id: P2,
      guardian_id: GU,
      verified: true,
      relationship: "father",
    },
  ]),
  "links",
);
must(
  await admin.from("enrollments").insert({
    school_id: S,
    student_id: P2,
    section_id: SEC2,
    year_id: Y,
    status: "active",
  }),
  "enroll2",
);
const f2 = must(await owner.c.rpc("sf_get", { _student: P2, _year: Y }), "get p2");
const t2 = f2.obligations.filter((o) => o.kind === "tuition");
check(
  "placement creates tuition automatically for the enrolled term only",
  t2.length === 1 && t2[0].term === 1,
  t2,
);
check("new obligation uses current approved price 6000", Number(t2[0]?.amount) === 6000, t2);
const bp = must(await owner.c.rpc("sf_bulk_preview", { _school: S, _year: Y }), "bulk preview");
check(
  "bulk preview marks both students as already set up",
  bp.selected === 2 && bp.existing === 2,
  bp,
);
const ba = must(await owner.c.rpc("sf_bulk_apply", { _school: S, _year: Y }), "bulk apply");
check("bulk apply creates no duplicates", ba.obligations === 0, ba);
const tb = await teacher.c.rpc("sf_bulk_preview", { _school: S, _year: Y });
check("teacher cannot preview bulk setup", !!tb.error, tb.data);
const full = await owner.c.rpc("sf_transport_save", {
  _student: P2,
  _year: Y,
  _term: 1,
  _p: { active: true, bus_id: B, transport_type: "outbound" },
});
check("outbound seat refused when round-trip fills the bus", !!full.error, full.data);
const occ = must(
  await owner.c.rpc("sf_bus_occupancy", { _school: S, _year: Y, _term: 1 }),
  "occupancy",
);
check(
  "occupancy: 1 student, 0 free each way, 100%",
  occ[0]?.students === 1 &&
    occ[0]?.free_out === 0 &&
    occ[0]?.free_ret === 0 &&
    occ[0]?.occupancy === 100,
  occ,
);
const sib = must(await owner.c.rpc("sf_siblings", { _student: P, _year: Y }), "siblings");
check("siblings list shows both verified children", sib.length === 2, sib);

// Phase 3: internal receipts, selective re-pricing, pending-creation list.
const rc = must(await owner.c.rpc("sf_student_receipts", { _student: P }), "receipts");
check(
  "one receipt per payment (retry made none extra)",
  rc.length === 1 && /^RC-\d{6}$/.test(rc[0].number),
  rc,
);
check(
  "receipt keeps amount 2000 and remaining after payment",
  rc[0]?.snapshot.amount === "2000.00" && Number(rc[0]?.snapshot.after.remaining) > 0,
  rc[0]?.snapshot,
);
const trc = await teacher.c.rpc("sf_student_receipts", { _student: P });
check("teacher cannot read receipts", !!trc.error, trc.data);
const pv = must(
  await owner.c.rpc("sf_reprice_preview", { _price: price, _mode: "unpaid" }),
  "reprice preview",
);
const p1 = pv.rows.find((r) => r.student_id === P && r.term === 1),
  p2r = pv.rows.find((r) => r.student_id === P && r.term === 2);
check("unpaid mode excludes the paid term", p1 && !p1.eligible && p1.reason === "لديه سداد", p1);
check("unpaid term 2 already at 4000 is unchanged", p2r && !p2r.eligible, p2r);
const noReason = await owner.c.rpc("sf_reprice_apply", {
  _price: price,
  _mode: "selected",
  _students: [P],
  _reason: "",
});
check("reprice needs a reason", !!noReason.error, noReason.data);
const tre = await teacher.c.rpc("sf_reprice_apply", {
  _price: price,
  _mode: "selected",
  _students: [P],
  _reason: "تجربة",
});
check("teacher cannot reprice", !!tre.error, tre.data);
const ap = must(
  await owner.c.rpc("sf_reprice_apply", {
    _price: price,
    _mode: "selected",
    _students: [P],
    _reason: "تعديل معتمد",
  }),
  "reprice apply",
);
f = must(await owner.c.rpc("sf_get", { _student: P, _year: Y }), "get5");
const t1 = f.obligations.find((o) => o.kind === "tuition" && o.term === 1);
check(
  "selected reprice moves term 1 to 6000, payment kept, remaining 4000",
  ap.updated === 1 &&
    Number(t1.amount) === 6000 &&
    Number(t1.balance.recorded) === 2000 &&
    Number(t1.balance.remaining) === 4000,
  t1,
);
const rc2 = must(await owner.c.rpc("sf_student_receipts", { _student: P }), "receipts2");
check(
  "old receipt unchanged after reprice",
  rc2[0]?.snapshot.after.remaining === rc[0]?.snapshot.after.remaining,
  rc2[0]?.snapshot.after,
);
const pc = must(await owner.c.rpc("sf_pending_creation", { _school: S, _year: Y }), "pending");
check("no students wrongly listed as missing fees", pc.length === 0, pc);
const anon = createClient(URL, PK, {
  auth: { persistSession: false },
  global: { fetch: shim(PK) },
});
const an = await anon.rpc("sf_get", { _student: P, _year: Y });
check("anonymous visitor cannot read", !!an.error, an.data);
const direct = await owner.c.from("sf_obligations").select("id");
check(
  "no direct table read even for owner",
  !!direct.error || (direct.data ?? []).length === 0,
  direct.data,
);
console.log(`\n${ok} passed, ${bad} failed — synthetic org ${org}`);
for (const u of [owner, teacher]) await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
process.exit(bad ? 1 : 0);
