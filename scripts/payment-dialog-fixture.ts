import "./lib/user-pool.ts";
// Isolated synthetic org for the Dec 20 2026 payment-dialog work (payer name, amount distribution, overdue row, Excel-import invoice hold).
// Run: NODE_PATH=node_modules bun scripts/payment-dialog-fixture.ts setup|teardown  (state → /tmp/browser/paydlg/fixture.json). Test backend only.
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { assertTestUrl } from "./lib/cleanup-policy";
assertTestUrl(process.env.SUPABASE_URL);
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
const FX = "/tmp/browser/paydlg/fixture.json";
const must = <T>(r: { data: T; error: unknown }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
if (process.argv[2] === "teardown") {
  const fx = JSON.parse(readFileSync(FX, "utf8"));
  await admin.auth.admin.deleteUser(fx.owner.id).catch(() => undefined);
  await admin.from("schools").update({ is_active: false }).eq("org_id", fx.org);
  const left = await admin
    .from("memberships")
    .select("id", { count: "exact", head: true })
    .eq("org_id", fx.org);
  console.log("TEMPORARY_ACCOUNT_REMOVED; branches deactivated; memberships left:", left.count);
  process.exit(0);
}
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID(),
  email = `paydlg-owner-${run}@rikaz.test`;
const u = must(
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: "مدير اختبار السداد" },
  }),
  "user",
);
process.on("uncaughtException", async (e) => {
  console.error("setup failed:", e.message);
  await admin.auth.admin.deleteUser(u.user.id).catch(() => undefined);
  process.exit(1);
});
await admin.from("profiles").update({ full_name: "مدير اختبار السداد" }).eq("id", u.user.id);
const c = createClient(URL, PK, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: shim(PK) },
});
must(await c.auth.signInWithPassword({ email, password: pw }), "signin");
const org = must(
  await c.rpc("create_organization", {
    _org_name: `اختبار شاشة السداد ${run}`,
    _school_name: "مدرسة السداد الاصطناعية",
  }),
  "org",
) as string;
const S = must(await c.from("schools").select("id").eq("org_id", org).single(), "school")!
  .id as string;
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
must(
  await c.rpc("org_year_save", {
    _org: org,
    _old: null,
    _name: "عام اختبار السداد",
    _start: day(-150),
    _end: day(200),
    _current: null,
    _terms: [
      {
        name: "الفصل الدراسي الأول",
        start_date: day(-150),
        end_date: day(-20),
      },
      {
        name: "الفصل الدراسي الثاني",
        start_date: day(-19),
        end_date: day(200),
      },
    ],
  }),
  "year",
);
const Y = must(await c.from("academic_years").select("id").eq("school_id", S).single(), "year row")!
  .id as string;
must(await c.rpc("school_year_approve", { _school: S, _year: Y }), "approve");
const stage = must(
  await c.from("stages").insert({ school_id: S, name: "الابتدائية" }).select("id").single(),
  "stage",
)!.id;
const grade = must(
  await c
    .from("grades")
    .insert({ school_id: S, stage_id: stage, name: "أول" })
    .select("id")
    .single(),
  "grade",
)!.id;
must(
  await c.rpc("school_year_grades_set", {
    _school: S,
    _year: Y,
    _grades: [grade],
  }),
  "offer",
);
const T = must(
  await c
    .from("terms")
    .select("id,start_date")
    .eq("school_id", S)
    .eq("year_id", Y)
    .order("start_date"),
  "terms",
) as unknown[];
const section = async (term: string, name: string) =>
  must(
    await c
      .from("sections")
      .insert({
        school_id: S,
        grade_id: grade,
        year_id: Y,
        term_id: term,
        name,
        capacity: 30,
      })
      .select("id")
      .single(),
    "section",
  )!.id as string;
// one placement per term (term 1 ended, term 2 active) so both terms carry fees: term 1 is overdue
const sec1 = await section(T[0].id, "أ"),
  sec = await section(T[T.length - 1].id, "أ-ف2");
const price = must(
  await c.rpc("sf_setup_save", {
    _school: S,
    _kind: "price",
    _p: {
      year_id: Y,
      kind: "tuition",
      term1: 1000,
      term2: 2000,
      status: "approved",
      grade_id: grade,
    },
  }),
  "price",
) as string;
must(
  await c.rpc("sf_price_due_save", {
    _price: price,
    _due1: day(-30),
    _due2: day(60),
  }),
  "due",
);
const tail = String(run).slice(-7);
// K1: ordinary record. K2: carries the Excel-import mark before placement.
const K1 = must(
  await c
    .from("students")
    .insert({
      school_id: S,
      full_name: "ريم اختبار السداد",
      national_id: "11" + tail + "1",
      status: "active",
    })
    .select("id")
    .single(),
  "k1",
)!.id as string;
const K2 = must(
  await c
    .from("students")
    .insert({
      school_id: S,
      full_name: "نور استيراد اكسل",
      national_id: "11" + tail + "2",
      status: "active",
      excel_invoice_manual: true,
    })
    .select("id")
    .single(),
  "k2",
)!.id as string;
const G = must(
  await admin
    .from("guardians")
    .insert({
      school_id: S,
      full_name: "خالد ولي أمر اصطناعي",
      national_id: "10" + tail + "9",
    })
    .select("id")
    .single(),
  "guardian",
)!.id;
must(
  await admin.from("student_guardians").insert({
    school_id: S,
    student_id: K1,
    guardian_id: G,
    relationship: "father",
    verified: true,
    can_follow: true,
  }),
  "link",
);
for (const k of [K1, K2]) {
  must(
    await admin.from("enrollments").insert({
      school_id: S,
      student_id: k,
      section_id: sec1,
      year_id: Y,
      status: "ended",
    }),
    "enroll t1",
  );
  must(
    await c
      .from("enrollments")
      .insert({ school_id: S, student_id: k, section_id: sec, year_id: Y }),
    "enroll",
  );
  const have = must(
    await admin.from("sf_obligations").select("id").eq("student_id", k),
    "obs",
  ) as unknown[];
  if (have.length < 2) must(await c.rpc("sf_create_tuition", { _student: k, _year: Y }), "tuition");
}
mkdirSync("/tmp/browser/paydlg", { recursive: true });
writeFileSync(
  FX,
  JSON.stringify({ org, S, Y, K1, K2, owner: { id: u.user.id, email, password: pw } }, null, 1),
);
const obs = must(
  await admin
    .from("sf_obligations")
    .select("student_id,term,kind,amount,due_date,status,invoice_manual_required")
    .in("student_id", [K1, K2])
    .order("term"),
  "obs",
);
console.log(JSON.stringify(obs));
