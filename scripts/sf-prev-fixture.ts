import "./lib/user-pool.ts";
// Previous-balance drill-down fixture (isolated org, test DB only): one guardian with two children — the first owes 1,000 tuition
// from last year, the second 500 transport (and has no fees set up this year) — plus another family (700) and a student with no
// linked guardian (300). Run: NODE_PATH=node_modules bun scripts/sf-prev-fixture.ts setup|teardown  (state → /tmp/browser/sfprev/fixture.json)
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { TestRun } from "./lib/test-run";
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
const FX = "/tmp/browser/sfprev/fixture.json";
const must = <T>(r: { data: T; error: unknown }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
const client = () =>
  createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID();
if (process.argv[2] === "teardown") {
  if (!existsSync(FX)) {
    console.log("no fixture");
    process.exit(0);
  }
  const fx = JSON.parse(readFileSync(FX, "utf8"));
  const tr = new TestRun(admin, "sfprev");
  for (const u of Object.values(fx.users) as unknown[]) tr.addUser(u.id);
  tr.addSchool(fx.A);
  await tr.deleteNotifications().catch(() => {});
  const purged = await tr.purgeOrg(fx.org).catch((e) => {
    console.log("purge:", e.message);
    return false;
  });
  if (!purged) await admin.from("schools").update({ is_active: false }).eq("org_id", fx.org);
  for (const u of Object.values(fx.users) as unknown[])
    await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
  console.log("teardown done; org purged:", !!purged);
  process.exit(0);
}
const users: Record<string, unknown> = {};
async function user(tag: string, name: string) {
  const email = `sfprev-${tag}-${run}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: name },
    }),
    "user",
  );
  await admin.from("profiles").update({ full_name: name }).eq("id", u.user.id);
  const c = client();
  const s = must(await c.auth.signInWithPassword({ email, password: pw }), "signin");
  users[tag] = { id: s.user.id, email };
  return { c, id: s.user.id as string };
}
let made: string | null = null;
process.on("uncaughtException", async (e) => {
  console.error("setup failed:", e.message);
  if (made)
    await admin.rpc("_purge_test_org", {
      _org: made,
      _confirm: "purge:" + made,
    });
  for (const u of Object.values(users))
    await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
  process.exit(1);
});
const owner = await user("owner", "مدير النظام التجريبي"),
  acc = await user("accountant", "محاسب تجريبي"),
  parent = await user("guardian", "ناصر العتيبي ولي أمر تجريبي"),
  other = await user("other", "سعيد القحطاني ولي أمر آخر");
const org = must(
  await owner.c.rpc("create_organization", {
    _org_name: `اختبار الرصيد السابق ${run}`,
    _school_name: "مدرسة الرصيد السابق التجريبية",
  }),
  "org",
) as string;
made = org;
const A = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school")!
  .id as string;
must(
  await admin
    .from("memberships")
    .insert({ user_id: acc.id, org_id: org, school_id: A, role: "teacher" }),
  "m-acc",
);
must(
  await owner.c.rpc("perm_apply", {
    _org: org,
    _user: acc.id,
    _changes: {
      overrides: ["view", "collect", "export"].map((action) => ({
        section: "student_finance",
        action,
        effect: "grant",
        scope: "branch",
      })),
    },
    _reason: "اختبار الرصيد السابق",
  }),
  "grant",
);
const year = async (name: string, start: string, end: string, cur: boolean) => {
  const Y = must(
    await owner.c
      .from("academic_years")
      .insert({
        school_id: A,
        name,
        start_date: start,
        end_date: end,
        is_current: cur,
      })
      .select("id")
      .single(),
    "year",
  )!.id as string;
  const mid =
    start.slice(0, 4) === "2025" ? ["2026-01-15", "2026-01-16"] : ["2027-01-15", "2027-01-16"];
  const T = must(
    await owner.c
      .from("terms")
      .insert([
        {
          school_id: A,
          year_id: Y,
          name: "الفصل الدراسي الأول",
          start_date: start,
          end_date: mid[0],
        },
        {
          school_id: A,
          year_id: Y,
          name: "الفصل الدراسي الثاني",
          start_date: mid[1],
          end_date: end,
        },
      ])
      .select("id,start_date")
      .order("start_date"),
    "terms",
  ) as unknown[];
  return { Y, T1: T[0].id as string, T2: T[1].id as string };
};
const YA1 = await year("1447/1448", "2025-08-01", "2026-07-31", false),
  YA2 = await year("1448/1449", "2026-08-01", "2027-07-31", true);
const Y1 = YA1.Y,
  Y2 = YA2.Y;
const STG = must(
  await owner.c.from("stages").insert({ school_id: A, name: "الابتدائية" }).select("id").single(),
  "stage",
)!.id as string;
const grade = async (n: string) =>
  must(
    await owner.c
      .from("grades")
      .insert({ school_id: A, stage_id: STG, name: n })
      .select("id")
      .single(),
    "grade",
  )!.id as string;
const G1 = await grade("أول"),
  G2 = await grade("ثاني");
// grades offered per year (sections are refused for a grade the year does not offer)
must(
  await owner.c.rpc("school_year_grades_set", {
    _school: A,
    _year: Y1,
    _grades: [G1],
  }),
  "offered y1",
);
must(
  await owner.c.rpc("school_year_grades_set", {
    _school: A,
    _year: Y2,
    _grades: [G1, G2],
  }),
  "offered y2",
);
const section = async (g: string, y: { Y: string; T1: string; T2: string }, n: string) => {
  const one = async (t: string, k: string) =>
    must(
      await owner.c
        .from("sections")
        .insert({
          school_id: A,
          grade_id: g,
          year_id: y.Y,
          term_id: t,
          name: n + k,
          capacity: 30,
        })
        .select("id")
        .single(),
      "section " + n,
    )!.id as string;
  return { y: y.Y, t1: await one(y.T1, ""), t2: await one(y.T2, "-ف2") };
};
const old = await section(G1, YA1, "قديم-1"),
  new1 = await section(G2, YA2, "2أ"),
  new2 = await section(G1, YA2, "1أ");
const price = async (
  y: string,
  kind: string,
  t1: number,
  t2: number,
  extra: Record<string, unknown>,
) =>
  must(
    await owner.c.rpc("sf_setup_save", {
      _school: A,
      _kind: "price",
      _p: {
        year_id: y,
        kind,
        term1: t1,
        term2: t2,
        status: "approved",
        ...extra,
      },
    }),
    "price",
  ) as string;
await price(Y1, "tuition", 1000, 1000, { grade_id: G1 });
await price(Y1, "transport", 500, 500, { transport_type: "round_trip" });
// this year: only grade «ثاني» has approved fees; grade «أول» is left without fees on purpose (shows «غير مهيّأة»)
await price(Y2, "tuition", 5000, 5000, { grade_id: G2 });
const BUS = must(
  await admin
    .from("mt_buses")
    .insert({
      org_id: org,
      school_id: A,
      code: "BUS-21",
      plate: "ر ص د 210",
      capacity: 10,
      created_by: owner.id,
    })
    .select("id")
    .single(),
  "bus",
)!.id as string;
const tail = String(run).slice(-7);
const stu = async (n: string, k: string) =>
  must(
    await admin
      .from("students")
      .insert({
        school_id: A,
        full_name: n,
        national_id: "11" + tail + k,
        status: "active",
      })
      .select("id")
      .single(),
    "student",
  )!.id as string;
const K1 = await stu("سلطان ناصر العتيبي", "1"),
  K2 = await stu("ريم ناصر العتيبي", "2"),
  OUT = await stu("مها سعيد القحطاني", "3"),
  UNL = await stu("طالب بلا ولي أمر مرتبط", "4");
const guardian = async (u: string, name: string, k: string, kids: string[]) => {
  const g = must(
    await admin
      .from("guardians")
      .insert({
        school_id: A,
        full_name: name,
        user_id: u,
        national_id: "10" + tail + k,
      })
      .select("id")
      .single(),
    "guardian",
  )!.id;
  must(
    await admin
      .from("memberships")
      .insert({ user_id: u, org_id: org, school_id: A, role: "guardian" }),
    "m-gu",
  );
  for (const s of kids)
    must(
      await admin.from("student_guardians").insert({
        school_id: A,
        student_id: s,
        guardian_id: g,
        relationship: "father",
        verified: true,
        can_follow: true,
      }),
      "link",
    );
};
await guardian(parent.id, "ناصر العتيبي", "8", [K1, K2]);
await guardian(other.id, "سعيد القحطاني", "9", [OUT]);
const enroll = async (st: string, se: { y: string; t1: string; t2: string }) => {
  must(
    await admin.from("enrollments").insert({
      school_id: A,
      student_id: st,
      section_id: se.t1,
      year_id: se.y,
      status: "ended",
    }),
    "enroll t1",
  );
  return must(
    await admin
      .from("enrollments")
      .insert({
        school_id: A,
        student_id: st,
        section_id: se.t2,
        year_id: se.y,
        status: "active",
      })
      .select("id")
      .single(),
    "enroll",
  )!.id as string;
};
const obs = async (st: string, y: string) =>
  must(
    await admin
      .from("sf_obligations")
      .select("id,term,kind")
      .eq("student_id", st)
      .eq("year_id", y)
      .order("term"),
    "obs",
  ) as unknown[];
const pay = async (st: string, allocations: unknown[]) =>
  must(
    await owner.c.rpc("sf_collect", {
      _student: st,
      _request_key: crypto.randomUUID(),
      _p: { method: "cash", paid_at: "2026-03-01", allocations },
    }),
    "pay",
  ) as string;
// last year: everyone in grade «أول» (tuition 1,000 + 1,000); the second child also rides the bus in term 1 (500)
const ends: string[] = [];
for (const s of [K1, K2, OUT, UNL]) {
  ends.push(await enroll(s, old));
  if ((await obs(s, Y1)).filter((o) => o.kind === "tuition").length < 2)
    must(await owner.c.rpc("sf_create_tuition", { _student: s, _year: Y1 }), "create y1");
}
must(
  await owner.c.rpc("sf_transport_save", {
    _student: K2,
    _year: Y1,
    _term: 1,
    _p: { active: true, bus_id: BUS, transport_type: "round_trip" },
  }),
  "transport y1",
);
const t = async (s: string, term: number, kind = "tuition") =>
  (await obs(s, Y1)).find((o) => o.term === term && o.kind === kind).id as string;
await pay(K1, [{ obligation_id: await t(K1, 2), amount: 1000 }]); // first child: 1,000 tuition left (term 1)
await pay(K2, [
  { obligation_id: await t(K2, 1), amount: 1000 },
  { obligation_id: await t(K2, 2), amount: 1000 },
]); // second child: only 500 transport left
await pay(OUT, [
  { obligation_id: await t(OUT, 1), amount: 1000 },
  { obligation_id: await t(OUT, 2), amount: 300 },
]); // other family: 700 left
await pay(UNL, [
  { obligation_id: await t(UNL, 1), amount: 1000 },
  { obligation_id: await t(UNL, 2), amount: 700 },
]); // no guardian link: 300 left
must(await admin.from("enrollments").update({ status: "ended" }).in("id", ends), "end y1");
await enroll(K1, new1);
await enroll(K2, new2);
await enroll(OUT, new1);
await enroll(UNL, new1);
must(
  await owner.c.rpc("sf_carry_apply", {
    _org: org,
    _request_key: crypto.randomUUID(),
    _from: "1447/1448",
    _to: "1448/1449",
    _schools: [A],
    _students: [],
    _dirs: ["debit", "credit"],
    _reason: "إقفال العام التجريبي",
  }),
  "carry",
);
// one supplier with a VAT number, for the procurement form check
const SUP = await owner.c.rpc("pc_supplier_save", {
  _org: org,
  _id: null,
  _d: {
    code: "",
    name: "مكتبة الرياض التجريبية",
    vat_no: "310123456700003",
    activity: "قرطاسية",
    phone1: "",
    phone2: "",
    phone3: "",
    notes: "",
  },
  _rev: 0,
});
mkdirSync("/tmp/browser/sfprev", { recursive: true });
writeFileSync(
  FX,
  JSON.stringify(
    {
      org,
      A,
      Y1,
      Y2,
      K1,
      K2,
      OUT,
      UNL,
      K1_OB: await t(K1, 1),
      supplier: SUP.error ? null : SUP.data,
      supplierError: SUP.error?.message ?? null,
      pw,
      users,
    },
    null,
    1,
  ),
);
console.log("fixture ready", org, SUP.error ? "supplier: " + SUP.error.message : "");
process.exit(0);
