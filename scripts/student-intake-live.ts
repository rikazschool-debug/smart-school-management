// Live WhatsApp acceptance of the new-student intake on the demo school (test database only): real send of the data message
// (Utility) and the code (Authentication) through sendIntakeCode, then verify + save with the delivered code.
// Run: INTAKE_TEST_PHONE=9665xxxxxxxx NODE_PATH=node_modules bun scripts/student-intake-live.ts   (the synthetic student is retired at the end)
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { demoPassword } from "./lib/demo-login";
import { sendIntakeCode } from "../src/lib/student-intake.server";
import { intakeSchema } from "../src/lib/student-intake";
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
const phone = process.env.INTAKE_TEST_PHONE ?? "";
if (!/^9665\d{8}$/.test(phone)) throw new Error("INTAKE_TEST_PHONE required");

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
        .select("id")
        .eq("school_id", S)
        .eq("year_id", year)
        .limit(1)
        .maybeSingle()
    ).data
  : null;
const rnd = () => String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
const sNid = "199" + rnd(),
  gNid = "198" + rnd();
const input = intakeSchema.parse({
  schoolId: S,
  student: {
    full_name: "طالبة اصطناعية لتجربة واتساب",
    display_name: "",
    name_en: "Synthetic WhatsApp Trial",
    national_id: sNid,
    birth_date: "2019-05-06",
    gender: "female",
    nationality: "SA",
  },
  guardian: {
    full_name: "ولي أمر اصطناعي للتجربة",
    national_id: gNid,
    phone,
    relationship: "father",
    nationality: "SA",
  },
  address: {
    street: "شارع الاختبار",
    district: "حي الاختبار",
    city: "الرياض",
    country: "SA",
    short: "RRRD2929",
  },
});
const t0 = Date.now();
const sent = await sendIntakeCode({ supabase: owner.c as never, userId: owner.uid }, input);
console.log("send result", JSON.stringify(sent));
check("both messages accepted by WATI", "challenge" in sent, sent);
if (!("challenge" in sent)) process.exit(1);
const ch = (
  await admin
    .from("student_intake_challenges" as never)
    .select("send_status,phone,expires_at")
    .eq("id", sent.challenge)
    .single()
).data;
check(
  "challenge stored as accepted for the test phone",
  ch.send_status === "accepted" && ch.phone === phone,
  ch,
);
const sc = (await admin.from("schools").select("name, organizations(name)").eq("id", S).single())
  .data;
console.log("school", S, JSON.stringify(sc));

// read the delivered messages back from WATI (evidence + the code, since this is the tester's own phone)
const base = new URL(process.env.WATI_API_BASE_URL!).origin,
  auth = {
    Authorization: `Bearer ${process.env.WATI_API_TOKEN!.replace(/^Bearer\s+/i, "")}`,
  };
let code = "",
  info = null,
  otp = null;
for (let i = 0; i < 20 && !(code && info); i++) {
  await new Promise((r) => setTimeout(r, 3000));
  const r = await fetch(
    `${base}/api/ext/v3/conversations/${phone}/messages?page_size=20&page_number=1`,
    { headers: auth },
  );
  if (!r.ok) {
    console.log("messages HTTP", r.status);
    continue;
  }
  for (const m of (await r.json())?.message_list ?? []) {
    const at = Date.parse(m.created ?? "") || 0,
      txt = String(m.final_text ?? "");
    if (at < t0 - 5_000) continue;
    if (txt.includes(sNid)) info = m;
    const mm = txt.match(/^(\d{6}) هو رمز التحقق/);
    if (mm) {
      otp = m;
      code = mm[1]!;
    }
  }
}
const show = (m: unknown) =>
  m &&
  JSON.stringify({
    id: m.id,
    created: m.created,
    status: m.status_string,
    failed: m.failed_detail || undefined,
    type: m.event_type,
    text: String(m.final_text ?? "").replace(/\d{6}(?= هو)/, "••••••"),
  });
console.log("WATI data message:", show(info));
console.log("WATI code message:", show(otp));
check("data message recorded in WATI", !!info);
check(
  "data message carries no 6-digit code",
  !!info &&
    !String(info.final_text).includes(code || "\u0000") &&
    !/رمز/.test(String(info.final_text)),
);
check("code message holds the code only", !!otp && !String(otp.final_text).includes(sNid));
check("code message recorded in WATI", !!code);
if (!code) {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(1);
}

const wrong = await owner.c.rpc(
  "student_intake_verify" as never,
  {
    _challenge: sent.challenge,
    _code: code === "000000" ? "111111" : "000000",
  } as never,
);
check("wrong code refused", wrong.data?.error === "wrong", wrong);
const ok = await owner.c.rpc(
  "student_intake_verify" as never,
  { _challenge: sent.challenge, _code: code } as never,
);
check("delivered code confirms", ok.data?.ok === true, ok);
const args = {
  _challenge: sent.challenge,
  _year: year ?? null,
  _section: section?.id ?? null,
  _terms: [1, 2],
  _due1: "2027-09-15",
  _due2: "2028-01-15",
};
const saved = await owner.c.rpc("student_intake_save" as never, args as never);
check("student saved", !saved.error && !!saved.data?.student_id, saved.error);
const sid = saved.data?.student_id as string;
if (sid) {
  const st = (
    await admin
      .from("students")
      .select("student_no,national_id,school_id,full_name")
      .eq("id", sid)
      .single()
  ).data;
  check(
    "saved in the demo school with a 4-digit number",
    st.school_id === S && st.national_id === sNid && /^\d{4}$/.test(st.student_no ?? ""),
    st,
  );
  const link = (
    await admin
      .from("student_guardians")
      .select("guardians(national_id, phone)")
      .eq("student_id", sid)
  ).data as unknown[];
  check(
    "guardian linked with the confirmed phone",
    link.length === 1 && link[0].guardians.national_id === gNid,
    link,
  );
  check(
    "same confirmation cannot save twice",
    !!(await owner.c.rpc("student_intake_save" as never, args as never)).error,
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
  console.log(
    "student",
    sid,
    "no",
    st.student_no,
    "retired:",
    retire.error?.message ?? "ok",
    "result",
    JSON.stringify(saved.data),
  );
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
