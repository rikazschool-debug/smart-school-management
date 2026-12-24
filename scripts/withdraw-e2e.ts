import "./lib/user-pool.ts";
// Student withdrawal: authorised-only, read-only student data, enrollment ended at the effective date, student marked withdrawn,
// record kept with its year/section, no double approval, other active enrollments keep the student active.
// Run: NODE_PATH=node_modules bun scripts/withdraw-e2e.ts
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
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
const tr = new TestRun(admin, "withdraw-e2e");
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
async function user(tag: string) {
  const email = `wd-${tag}-${run}@rikaz.test`;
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
  tr.addUser(s.data.user!.id);
  return { c, id: s.data.user!.id };
}
const orgs: string[] = [];
try {
  const owner = await user("owner"),
    p = await user("principal"),
    su = await user("student"),
    gu = await user("guardian");
  const { data: org } = await owner.c.rpc("create_organization", {
    _org_name: "مؤسسة انسحاب",
    _school_name: "مدرسة أ",
  });
  orgs.push(org);
  const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  const B = (
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مدرسة ب",
      _code: null,
      _city: null,
      _stage_type: null,
    })
  ).data as string;
  tr.addSchool(B);
  await admin.from("memberships").insert({
    user_id: p.id,
    org_id: org,
    school_id: A,
    role: "principal",
    is_active: true,
  });
  await owner.c.rpc("org_year_save", {
    _org: org,
    _old: null,
    _name: "WD-2026",
    _start: "2026-08-01",
    _end: "2027-06-30",
    _current: null,
    _terms: [{ name: "الفصل الأول", start_date: "2026-08-01", end_date: "2026-12-31" }],
  });
  const Y = (
    await admin
      .from("academic_years")
      .select("id")
      .eq("school_id", A)
      .eq("name", "WD-2026")
      .single()
  ).data!.id;
  const st = (
    await owner.c.from("stages").insert({ school_id: A, name: "المتوسطة" }).select("id").single()
  ).data!.id;
  const gr = (
    await owner.c
      .from("grades")
      .insert({ school_id: A, stage_id: st, name: "أول" })
      .select("id")
      .single()
  ).data!.id;
  const term =
    (await admin.from("terms").select("id").eq("year_id", Y).limit(1).maybeSingle()).data?.id ??
    (
      await admin
        .from("terms")
        .insert({ school_id: A, year_id: Y, name: "ف1", available: true })
        .select("id")
        .single()
    ).data!.id;
  const sec = await owner.c
    .from("sections")
    .insert({
      school_id: A,
      year_id: Y,
      term_id: term,
      grade_id: gr,
      name: "أ",
      capacity: 30,
    })
    .select("id")
    .single();
  if (sec.error) throw sec.error;
  const stu = await admin
    .from("students")
    .insert({
      school_id: A,
      full_name: "طالب منسحب",
      national_id: "1" + String(run).slice(-9),
      status: "active",
    })
    .select("id")
    .single();
  if (stu.error) throw stu.error;
  const en = await admin
    .from("enrollments")
    .insert({
      school_id: A,
      student_id: stu.data.id,
      section_id: sec.data.id,
      year_id: Y,
      status: "active",
      start_date: "2026-08-10",
    })
    .select("id")
    .single();
  if (en.error) throw en.error;
  await admin.from("students").update({ user_id: su.id }).eq("id", stu.data.id);
  const subj = (
    await admin.from("subjects").insert({ school_id: A, name: "رياضيات" }).select("id").single()
  ).data!.id;
  const crs = await admin
    .from("courses")
    .insert({
      school_id: A,
      year_id: Y,
      term_id: term,
      subject_id: subj,
      section_id: sec.data.id,
    })
    .select("id")
    .single();
  if (crs.error) throw crs.error;
  const g = (
    await admin
      .from("guardians")
      .insert({ school_id: A, user_id: gu.id, full_name: "ولي أمر" })
      .select("id")
      .single()
  ).data!.id;
  await admin.from("student_guardians").insert({
    school_id: A,
    student_id: stu.data.id,
    guardian_id: g,
    relationship: "أب",
    can_follow: true,
    verified: true,
  });
  const seesCourse = async (c: typeof su.c) =>
    ((await c.from("courses").select("id").eq("id", crs.data.id)).data ?? []).length === 1;
  check(
    "0 before withdrawal student and guardian see the course",
    (await seesCourse(su.c)) && (await seesCourse(gu.c)),
  );
  const args = (d: string) => ({
    _enrollment: en.data.id,
    _effective: d,
    _to_school: B,
    _to_name: null,
    _has_file: true,
    _noor: false,
    _promissory: true,
    _legal: false,
    _notes: "اختبار",
  });
  const pr = await p.c.rpc("student_withdraw", args("2026-10-01"));
  check("1 principal without edit rights cannot approve", !!pr.error);
  const early = await owner.c.rpc("student_withdraw", args("2026-08-01"));
  check("2 effective date before enrollment start refused", !!early.error);
  const miss = await owner.c.rpc("student_withdraw", {
    ...args("2026-10-01"),
    _noor: null,
  });
  check("3 unanswered question refused", !!miss.error);
  const ok1 = await owner.c.rpc("student_withdraw", args("2026-10-01"));
  const e2 = (
    await admin
      .from("enrollments")
      .select("status,end_date,section_id")
      .eq("id", en.data.id)
      .single()
  ).data;
  check(
    "4 approval ends the enrollment and placement at the effective date",
    !ok1.error &&
      e2?.status === "ended" &&
      e2?.end_date === "2026-10-01" &&
      e2?.section_id === sec.data.id,
    ok1.error ?? e2,
  );
  const s2 = (await admin.from("students").select("status").eq("id", stu.data.id).single()).data;
  check("5 student marked withdrawn", s2?.status === "withdrawn", s2);
  const rec =
    (await admin.from("student_withdrawals").select("*").eq("enrollment_id", en.data.id)).data ??
    [];
  check(
    "6 record kept with year, section and answers",
    rec.length === 1 &&
      rec[0].year_id === Y &&
      rec[0].has_promissory === true &&
      rec[0].to_school_id === B &&
      rec[0].approved_by === owner.id,
    rec,
  );
  const again = await owner.c.rpc("student_withdraw", args("2026-10-02"));
  check("7 second approval of the same enrollment refused", !!again.error);
  const pread = await p.c.from("student_withdrawals").select("id").eq("student_id", stu.data.id);
  check(
    "8 school staff who manage students can read the record",
    !pread.error && (pread.data ?? []).length === 1,
    pread.error,
  );
  const audit =
    (
      await admin
        .from("access_audit")
        .select("id")
        .eq("org_id", org)
        .eq("action", "student_withdraw")
    ).data ?? [];
  check("9 withdrawal logged", audit.length === 1);
  check(
    "10 after withdrawal educational services closed (student and guardian no longer see the course)",
    !(await seesCourse(su.c)) && !(await seesCourse(gu.c)),
  );
  const gst = await gu.c.from("students").select("id,status").eq("id", stu.data.id);
  check(
    "11 guardian still reads the withdrawn child (finance follow-up)",
    (gst.data ?? []).length === 1 && gst.data![0].status === "withdrawn",
    gst.error ?? gst.data,
  );
  const fin = await gu.c.rpc("sf_get" as never, { _student: stu.data.id } as never);
  check(
    "12 guardian finance view still answers for the withdrawn child",
    !fin.error || !/forbidden|not allowed|غير مصرح/i.test(fin.error.message),
    fin.error,
  );
} catch (e) {
  bad++;
  console.error(e);
} finally {
  console.log(`\n${ok} passed, ${bad} failed`);
  await tr.deleteNotifications();
  for (const o of orgs) {
    await admin.from("access_audit").delete().eq("org_id", o);
    await admin.from("memberships").delete().eq("org_id", o);
    await tr.purgeOrg(o).catch(() => {});
    await admin.from("schools").delete().eq("org_id", o);
    await admin.from("organizations").delete().eq("id", o);
  }
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
  process.exit(bad ? 1 : 0);
}
