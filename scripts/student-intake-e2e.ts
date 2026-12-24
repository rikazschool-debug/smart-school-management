// New-student intake SQL on the demo school (test database only): guardian code check, exact-payload save, placement,
// chosen-term fees and the student's own due date. Run: NODE_PATH=node_modules bun scripts/student-intake-e2e.ts
// The synthetic student stays as a withdrawn synthetic record (numbers and finance history are never deleted).
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { demoPassword } from "./lib/demo-login";
import { intakeCodeHash } from "../src/lib/student-intake";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const shim = (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
  const h = new Headers(init.headers);
  if (h.get("Authorization") === `Bearer ${PK}`) h.delete("Authorization");
  h.set("apikey", PK);
  return fetch(input, { ...init, headers: h });
};
async function as(email: string) {
  const pw = await demoPassword(email);
  const c = createClient(env.VITE_SUPABASE_URL, PK, {
    auth: { persistSession: false },
    global: { fetch: shim },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw new Error(email + " " + s.error.message);
  return { c, uid: s.data.user!.id };
}
let pass = 0,
  fail = 0;
const check = (n: string, ok: boolean, d?: unknown) => {
  if (ok) {
    pass++;
  } else {
    fail++;
  }
  console.log(ok ? "PASS" : "FAIL", n, ok ? "" : JSON.stringify(d));
};

const owner = await as("demo-owner@rikaz.demo"),
  teacher = await as("demo-teacher@rikaz.demo");
const S = (
  await admin
    .from("memberships")
    .select("school_id")
    .eq("user_id", teacher.uid)
    .eq("role", "teacher")
    .limit(1)
    .single()
).data!.school_id as string;
const year = (
  await admin
    .from("academic_years")
    .select("id")
    .eq("school_id", S)
    .eq("status", "current")
    .limit(1)
    .maybeSingle()
).data?.id as string | undefined;
const section = year
  ? (
      await admin
        .from("sections")
        .select("id,grade_id")
        .eq("school_id", S)
        .eq("year_id", year)
        .limit(1)
        .maybeSingle()
    ).data
  : null;
console.log("school", S, "year", year, "section", section?.id);
const rnd = () => String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
const sNid = "199" + rnd(),
  gNid = "198" + rnd(),
  phone = "9665" + rnd() + "0";
const payload = {
  student: {
    full_name: "طالبة اصطناعية لاختبار التسجيل",
    display_name: "",
    name_en: "Synthetic Intake Student",
    national_id: sNid,
    birth_date: "2019-05-06",
    gender: "female",
    nationality: "SA",
  },
  guardian: {
    full_name: "ولي أمر اصطناعي لاختبار التسجيل",
    national_id: gNid,
    phone,
    relationship: "father",
    nationality: "EG",
  },
  address: {
    street: "شارع الاختبار",
    district: "حي الاختبار",
    city: "الرياض",
    country: "SA",
    short: "RRRD2929",
  },
};
async function challenge(by: string, status = "accepted") {
  const id = crypto.randomUUID();
  const r = await admin.from("student_intake_challenges" as never).insert({
    id,
    school_id: S,
    created_by: by,
    phone,
    code_hash: await intakeCodeHash(id, "246810"),
    payload,
    send_status: status,
    expires_at: new Date(Date.now() + 600_000).toISOString(),
  } as never);
  if (r.error) throw r.error;
  return id;
}
const args = (id: string) => ({
  _challenge: id,
  _year: year ?? null,
  _section: section?.id ?? null,
  _terms: [1],
  _due1: "2027-09-15",
  _due2: null,
});

const direct = await owner.c
  .from("student_intake_challenges" as never)
  .select("id")
  .limit(1);
check(
  "table is not readable by a signed-in user",
  !!direct.error || (direct.data as unknown[]).length === 0,
  direct,
);
const C = await challenge(owner.uid);
check(
  "another user cannot verify",
  !!(
    await teacher.c.rpc(
      "student_intake_verify" as never,
      { _challenge: C, _code: "246810" } as never,
    )
  ).error,
);
check(
  "save refused before confirmation",
  !!(await owner.c.rpc("student_intake_save" as never, args(C) as never)).error,
);
const wrong = await owner.c.rpc(
  "student_intake_verify" as never,
  { _challenge: C, _code: "000000" } as never,
);
check(
  "wrong code refused with attempts left",
  wrong.data?.error === "wrong" && wrong.data?.left === 4,
  wrong,
);
const unsent = await challenge(owner.uid, "failed");
check(
  "unsent message cannot be confirmed",
  (
    await owner.c.rpc(
      "student_intake_verify" as never,
      { _challenge: unsent, _code: "246810" } as never,
    )
  ).data?.error === "not_sent",
);
const ok = await owner.c.rpc(
  "student_intake_verify" as never,
  { _challenge: C, _code: "246810" } as never,
);
check("right code confirms", ok.data?.ok === true, ok);
check(
  "another user cannot save",
  !!(await teacher.c.rpc("student_intake_save" as never, args(C) as never)).error,
);
check(
  "terms are required",
  !!(await owner.c.rpc("student_intake_save" as never, { ...args(C), _terms: [] } as never)).error,
);
const saved = await owner.c.rpc("student_intake_save" as never, args(C) as never);
check("save succeeds", !saved.error && !!saved.data?.student_id, saved.error);
const sid = saved.data?.student_id as string;
if (sid) {
  const st = (await admin.from("students").select("*").eq("id", sid).single()).data;
  check(
    "student saved exactly as confirmed",
    st.national_id === sNid &&
      st.name_en === "Synthetic Intake Student" &&
      st.nationality === "SA" &&
      st.addr_city === "الرياض" &&
      st.addr_short === "RRRD2929" &&
      st.gender === "female" &&
      st.birth_date === "2019-05-06",
    st,
  );
  check("student number generated (4 digits)", /^\d{4}$/.test(st.student_no ?? ""), st.student_no);
  const link = (
    await admin
      .from("student_guardians")
      .select("relationship, guardians(national_id, phone, nationality)")
      .eq("student_id", sid)
  ).data as unknown[];
  check(
    "one guardian linked with nationality",
    link.length === 1 &&
      link[0].guardians.national_id === gNid &&
      link[0].guardians.nationality === "EG" &&
      link[0].relationship === "father",
    link,
  );
  const en = (
    await admin.from("enrollments").select("section_id,year_id,status").eq("student_id", sid)
  ).data as unknown[];
  check(
    "placed in the chosen section and year",
    section
      ? en.length === 1 &&
          en[0].section_id === section.id &&
          en[0].year_id === year &&
          en[0].status === "active"
      : en.length === 0,
    en,
  );
  const ob = (
    await admin
      .from("sf_obligations" as never)
      .select("term,status,amount,due_date,kind")
      .eq("student_id", sid)
      .order("term")
  ).data as unknown[];
  console.log("obligations", JSON.stringify(ob), "result", JSON.stringify(saved.data));
  if (ob.length) {
    const t1 = ob.find((o) => o.term === 1),
      t2 = ob.find((o) => o.term === 2);
    check(
      "term 1 charged with the student's own due date",
      t1?.status === "pending" && t1?.due_date === "2027-09-15" && Number(t1?.amount) > 0,
      t1,
    );
    check("term 2 not charged", !t2 || (t2.status === "void" && Number(t2.amount) === 0), t2);
    check("result counts match", saved.data.fees === 1, saved.data);
  } else
    console.log(
      "NOTE no approved tuition price for this grade in the demo school: fee rules not exercised here",
    );
  check(
    "same confirmation cannot save twice",
    !!(await owner.c.rpc("student_intake_save" as never, args(C) as never)).error,
  );
  check(
    "no second student",
    (
      (await admin.from("students").select("id").eq("school_id", S).eq("national_id", sNid)).data ??
      []
    ).length === 1,
  );
  await admin
    .from("enrollments")
    .update({
      status: "ended",
      end_date: new Date().toISOString().slice(0, 10),
    } as never)
    .eq("student_id", sid);
  const retire = await admin
    .from("students")
    .update({ status: "withdrawn", is_synthetic: true } as never)
    .eq("id", sid);
  console.log("retired synthetic student", sid, st.student_no, retire.error?.message ?? "ok");
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
