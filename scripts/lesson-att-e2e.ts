import "./lib/user-pool.ts";
// Lesson attendance (la_*): isolated lae- school with a published timetable slot today.
// Checks: draft opens with everyone present, only the assigned teacher (or the day's substitute) can open/mark/approve,
// approval locks plain saves, corrections need a reason and are logged, staff read the day, guardians read only their child.
// Run: bun scripts/lesson-att-e2e.ts (cleans only accounts/schools registered by this invocation)
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, unlinkSync } from "fs";
import { spawnSync } from "node:child_process";
import { TestRun } from "./lib/test-run";
import { acadClient, acadRow } from "./lib/academic-fixture";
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
if (
  URL !== "https://czoaudsfbinpkwqsmhrd.supabase.co" ||
  process.env["SUPABASE_URL"] !== URL ||
  !process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
  !PK
)
  throw new Error("Authorized test backend only");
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
  pw = "Lae-" + crypto.randomUUID();
const riyadh = () => new Date(Date.now() + 3 * 3600e3);
const today = riyadh().toISOString().slice(0, 10),
  dow = riyadh().getUTCDay();
const addDays = (d: string, n: number) =>
  new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, extra = "") => {
  if (c) {
    pass++;
  } else {
    fail++;
  }
  console.log(`${c ? "✓" : "✗"} ${n}${extra ? " — " + extra : ""}`);
};

const tr = new TestRun(admin, "lesson-att");
let testOrg: string | null = null;
async function teardown() {
  await tr.deleteNotifications();
  if (testOrg) {
    const removed = await tr.purgeOrg(testOrg);
    if (!removed) {
      const org = await admin.from("organizations").select("is_active").eq("id", testOrg).single();
      const members = await admin.from("memberships").select("id").eq("org_id", testOrg);
      if (org.error || members.error || org.data?.is_active || members.data?.length)
        throw new Error("Test retirement incomplete");
    }
  }
  for (const uid of tr.users) {
    const r = await admin.auth.admin.deleteUser(uid);
    if (r.error) throw r.error;
  }
  console.log(`cleanup current run: ${tr.users.size} users, ${tr.schools.size} schools`);
}
async function user(tag: string, name: string) {
  const email = `lae-${tag}-${run}@rikaz.test`;
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error) throw error;
  if (!created.user) throw new Error("Missing test user");
  tr.addUser(created.user.id);
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  return { c, email, id: s.data.user!.id };
}

async function main() {
  const owner = await user("owner", "مالك"),
    pr = await user("pr", "مدير"),
    t1 = await user("t1", "معلم الحصة"),
    t2 = await user("t2", "معلم آخر"),
    g = await user("g", "ولي أمر"),
    vice = await user("vice", "وكيل الاختبار");
  const { data: org, error } = await owner.c.rpc("create_organization", {
    _org_name: "مؤسسة حضور الحصص",
    _school_name: "مدرسة حضور الحصص",
  });
  if (error) throw error;
  testOrg = org as string;
  const sr = await owner.c.from("schools").select("id").eq("org_id", org).single();
  if (sr.error) throw sr.error;
  const S = sr.data.id;
  tr.addSchool(S);
  for (const [u, r] of [
    [pr, "principal"],
    [t1, "teacher"],
    [t2, "teacher"],
    [g, "guardian"],
    [vice, "vice_principal"],
  ] as unknown[]) {
    const a = await owner.c.rpc("invite_member", {
      _email: u.email,
      _school: S,
      _role: r,
    });
    if (a.error) throw a.error;
    const b = await u.c.rpc("accept_my_invitations");
    if (b.error) throw b.error;
  }
  const ins = async (tb: string, v: unknown) => {
    const r = await acadClient(tb, admin, owner.c)
      .from(tb)
      .insert(await acadRow(owner.c, tb, { school_id: S, ...v }))
      .select()
      .single();
    if (r.error) throw new Error(tb + ": " + r.error.message);
    return r.data;
  };
  await ins("school_day_settings", { study_days: [0, 1, 2, 3, 4, 5, 6] });
  const P = await ins("periods", {
    sort_order: 1,
    name: "الحصة الأولى",
    start_time: "07:30",
    end_time: "08:15",
  });
  const start = addDays(today, -60),
    end = addDays(today, 200);
  const ys = await owner.c.rpc("org_year_save", {
    _org: org,
    _old: null,
    _name: "عام حضور الاختبار",
    _start: start,
    _end: end,
    _current: null,
    _terms: [{ name: "الفصل الدراسي الأول", start_date: start, end_date: end }],
  });
  if (ys.error) throw ys.error;
  const yr = await owner.c
    .from("academic_years")
    .select("id,status,is_current")
    .eq("school_id", S)
    .eq("name", "عام حضور الاختبار")
    .single();
  if (yr.error) throw yr.error;
  const year = yr.data;
  const ya = await owner.c.rpc("school_year_approve", {
    _school: S,
    _year: year.id,
  });
  if (ya.error) throw ya.error;
  const stage = await ins("stages", { name: "متوسط" });
  const grade = await ins("grades", { name: "الأول", stage_id: stage.id });
  const subj = await ins("subjects", { name: "علوم" });
  const tch = await ins("teachers", {
    full_name: "معلم الحصة",
    user_id: t1.id,
  });
  const tch2 = await ins("teachers", { full_name: "معلم آخر", user_id: t2.id });
  const offered = await owner.c.rpc("school_year_grades_set", {
    _school: S,
    _year: year.id,
    _grades: [grade.id],
  });
  if (offered.error) throw offered.error;
  const sec = await ins("sections", {
    name: "ب",
    grade_id: grade.id,
    year_id: year.id,
    capacity: 30,
  });
  const c = await ins("courses", {
    year_id: year.id,
    subject_id: subj.id,
    section_id: sec.id,
    weekly_periods: 2,
  });
  const a = await ins("teacher_assignments", {
    course_id: c.id,
    teacher_id: tch.id,
  });
  const assigned = await pr.c.rpc("decide_assignment", {
    _id: a.id,
    _approve: true,
  });
  if (assigned.error) throw assigned.error;
  const studs = [] as unknown[];
  for (const n of ["أحمد", "خالد", "سعد"]) {
    const s = await ins("students", { full_name: n + " الاختبار" });
    studs.push(s);
    await ins("enrollments", {
      student_id: s.id,
      section_id: sec.id,
      year_id: year.id,
    });
  }
  const gd = await ins("guardians", { full_name: "ولي أمر", user_id: g.id });
  await ins("student_guardians", {
    student_id: studs[0].id,
    guardian_id: gd.id,
    relationship: "father",
    verified: true,
    can_follow: true,
    verified_at: new Date().toISOString(),
  });
  const tt = await ins("timetables", {
    year_id: year.id,
    name: "الجدول",
    created_by: pr.id,
  });
  const sl = await pr.c
    .from("timetable_slots")
    .insert({
      timetable_id: tt.id,
      school_id: S,
      day: dow,
      period_id: P.id,
      course_id: c.id,
      section_id: sec.id,
      teacher_id: tch.id,
    })
    .select()
    .single();
  if (sl.error) throw sl.error;
  const P2 = await ins("periods", {
    sort_order: 2,
    name: "الحصة الثانية",
    start_time: "08:20",
    end_time: "09:05",
  });
  const sl2 = await pr.c
    .from("timetable_slots")
    .insert({
      timetable_id: tt.id,
      school_id: S,
      day: dow,
      period_id: P2.id,
      course_id: c.id,
      section_id: sec.id,
      teacher_id: tch.id,
    })
    .select()
    .single();
  if (sl2.error) throw sl2.error;
  const pb = await pr.c.rpc("publish_timetable", {
    _id: tt.id,
    _effective_from: today,
  });
  if (pb.error) throw pb.error;
  // the first published timetable becomes current only through explicit approval (tt_activate), per the schedule rules
  const av = await owner.c.rpc("tt_activate", { _id: tt.id });
  if (av.error) throw av.error;
  const slot = sl.data.id as string;

  const mine = await t1.c.rpc("la_my_lessons", { _date: today });
  const dly = ((mine.data as unknown[]) ?? []).filter((x) => x.daily);
  ok(
    "1 teacher sees one daily sheet (first period only)",
    !mine.error && dly.length === 1 && dly[0].slot_id === slot,
    mine.error?.message,
  );
  const other = await t2.c.rpc("la_my_lessons", { _date: today });
  ok("2 unassigned teacher sees no lesson", !other.error && (other.data as unknown[]).length === 0);
  const o2 = await t2.c.rpc("la_open", { _slot: slot, _date: today });
  ok("3 unassigned teacher cannot open", !!o2.error);
  const past = await t1.c.rpc("la_open", {
    _slot: slot,
    _date: addDays(today, -7),
  });
  ok("4 cannot open a different day", !!past.error);
  const op = await t1.c.rpc("la_open", { _slot: slot, _date: today });
  const id = op.data as string;
  ok("5 assigned teacher opens draft", !op.error && !!id, op.error?.message);
  const again = await t1.c.rpc("la_open", { _slot: slot, _date: today });
  ok("6 re-open returns same session", again.data === id);
  let d = (await t1.c.rpc("la_get", { _id: id })).data;
  ok(
    "7 draft has all 3 students present",
    d.status === "draft" && d.marks.length === 3 && d.marks.every((m) => m.status === "present"),
  );
  const sv = await t1.c.rpc("la_save", {
    _id: id,
    _rev: d.rev,
    _marks: [
      { student_id: studs[0].id, status: "absent" },
      { student_id: studs[1].id, status: "late" },
    ],
    _reason: null,
  });
  ok("8 teacher marks absent/late in draft", !sv.error, sv.error?.message);
  const stale = await t1.c.rpc("la_save", {
    _id: id,
    _rev: d.rev,
    _marks: [{ student_id: studs[2].id, status: "absent" }],
    _reason: null,
  });
  ok("9 stale revision rejected", !!stale.error);
  const bad = await t1.c.rpc("la_save", {
    _id: id,
    _rev: sv.data,
    _marks: [{ student_id: crypto.randomUUID(), status: "absent" }],
    _reason: null,
  });
  ok("10 student outside the lesson rejected", !!bad.error);
  const t2s = await t2.c.rpc("la_save", {
    _id: id,
    _rev: sv.data,
    _marks: [{ student_id: studs[2].id, status: "absent" }],
    _reason: null,
  });
  ok("11 other teacher cannot mark", !!t2s.error);
  const t2r = await t2.c.from("lesson_attendance").select("id").eq("id", id);
  ok("12 other teacher cannot read the session", (t2r.data ?? []).length === 0);
  const ap = await t1.c.rpc("la_approve", { _id: id, _rev: sv.data });
  ok("13 teacher approves", !ap.error, ap.error?.message);
  d = (await t1.c.rpc("la_get", { _id: id })).data;
  ok(
    "14 approved keeps marks",
    d.status === "approved" &&
      d.marks.find((m) => m.student_id === studs[0].id).status === "absent",
  );
  const ap2 = await t1.c.rpc("la_approve", { _id: id, _rev: d.rev });
  ok("15 cannot approve twice", !!ap2.error);
  const nr = await t1.c.rpc("la_save", {
    _id: id,
    _rev: d.rev,
    _marks: [{ student_id: studs[0].id, status: "excused" }],
    _reason: null,
  });
  ok("16 correction without reason rejected", !!nr.error);
  const cr = await t1.c.rpc("la_save", {
    _id: id,
    _rev: d.rev,
    _marks: [{ student_id: studs[0].id, status: "excused" }],
    _reason: "قدّم عذرًا طبيًا",
  });
  ok("17 correction with reason saved", !cr.error, cr.error?.message);
  d = (await t1.c.rpc("la_get", { _id: id })).data;
  const ev = d.events.find((e) => e.action === "correct");
  ok(
    "18 correction logged with from/to and reason",
    !!ev &&
      ev.reason === "قدّم عذرًا طبيًا" &&
      ev.changes[0].from === "absent" &&
      ev.changes[0].to === "excused",
  );
  const dir = await t1.c
    .from("lesson_attendance_marks")
    .update({ status: "present" })
    .eq("session_id", id)
    .select();
  ok("19 no direct table writes", !!dir.error || (dir.data ?? []).length === 0);
  const dd = await admin
    .from("attendance_days")
    .select("student_id,status,source,class_session_id")
    .eq("school_id", S)
    .eq("date", today);
  ok(
    "19a approval wrote official daily records",
    !dd.error &&
      dd.data!.length === 3 &&
      dd.data!.every((r) => r.source === "class" && r.class_session_id === id),
    JSON.stringify(dd.error ?? dd.data),
  );
  ok(
    "19b correction reflected in daily record",
    dd.data?.find((r) => r.student_id === studs[0].id)?.status === "excused",
  );
  const o3 = await t1.c.rpc("la_open", { _slot: sl2.data.id, _date: today });
  ok("19c later-period teacher cannot take daily attendance", !!o3.error, o3.error?.message);
  await admin.from("gate_movements").insert({
    school_id: S,
    student_id: studs[1].id,
    date: today,
    kind: "in",
    at: new Date().toISOString(),
  });
  const d3 = (await t1.c.rpc("la_get", { _id: id })).data;
  const s1 = d3.marks.find((m) => m.student_id === studs[1].id);
  ok("19d gate entry after approval shown as conflict", !!s1.gate_in && s1.gate_after === true);
  const abx = await t1.c.rpc("la_save", {
    _id: id,
    _rev: d3.rev,
    _marks: [{ student_id: studs[1].id, status: "absent" }],
    _reason: "لم يحضر الفصل",
  });
  const r1 = (
    await admin
      .from("attendance_days")
      .select("status")
      .eq("student_id", studs[1].id)
      .eq("date", today)
      .single()
  ).data;
  ok(
    "19e gate entry + class absence = in_school_absent",
    !abx.error && r1?.status === "in_school_absent",
    abx.error?.message ?? JSON.stringify(r1),
  );
  const rec = await pr.c.rpc("att_day_rows", {
    _school: S,
    _from: today,
    _to: today,
  });
  const brd = (await pr.c.rpc("attendance_board", { _school: S, _date: today })).data;
  const recs = (rec.data ?? []) as unknown[];
  const cnt = (s: string) => recs.filter((r) => r.status === s).length;
  ok(
    "19e2 records list = board counts (incl. in_school_absent)",
    !rec.error &&
      recs.length === brd?.recorded &&
      cnt("in_school_absent") === brd?.in_school_absent &&
      brd?.in_school_absent === 1 &&
      ["present", "late", "absent", "excused", "pending_review"].every(
        (s) => cnt(s) === brd?.[s],
      ) &&
      recs.every((r) => r.source === "class"),
    JSON.stringify(rec.error ?? brd),
  );
  await admin.from("gate_movements").delete().eq("school_id", S);
  const sec2 = await t1.c.rpc("la_section_today", { _slot: sl2.data.id });
  ok(
    "19f later-period teacher reads today's result",
    !sec2.error && sec2.data.students.length === 3,
    sec2.error?.message,
  );
  const rp = await t1.c.rpc("la_report_missing", {
    _slot: sl2.data.id,
    _student: studs[2].id,
    _note: "غير موجود",
  });
  ok("19g later-period teacher reports a missing student", !rp.error, rp.error?.message);
  const late = await pr.c.rpc("att_day_event", {
    _student: studs[1].id,
    _kind: "late_arrival",
    _reason: "وصل مع ولي أمره",
  });
  const r2 = (
    await admin
      .from("attendance_days")
      .select("status,note,class_session_id")
      .eq("student_id", studs[1].id)
      .eq("date", today)
      .single()
  ).data;
  ok(
    "19h late arrival recorded, original approval kept",
    !late.error &&
      r2?.status === "late" &&
      /وصل متأخرًا/.test(r2?.note ?? "") &&
      r2?.class_session_id === id,
    late.error?.message ?? JSON.stringify(r2),
  );
  const tl = await t1.c.rpc("att_day_event", {
    _student: studs[1].id,
    _kind: "left_early",
    _reason: "محاولة",
  });
  ok("19i teacher cannot record day events", !!tl.error);
  const fa = await g.c.rpc("family_attendance", { _student: studs[0].id });
  ok(
    "19j guardian sees own child's daily status",
    !fa.error && fa.data.today_row?.status === "excused",
    fa.error?.message,
  );
  const fb = await g.c.rpc("family_attendance", { _student: studs[1].id });
  ok("19k guardian cannot read another student", !!fb.error);
  const st0 = await t1.c.rpc("att_daily_settings_save", {
    _school: S,
    _days: 3,
  });
  ok("19l teacher cannot change edit window", !!st0.error);
  const st1 = await pr.c.rpc("att_daily_settings_save", {
    _school: S,
    _days: 0,
  });
  ok("19m principal sets edit window", !st1.error, st1.error?.message);
  const day = await pr.c.rpc("la_school_day", { _school: S, _date: today });
  ok(
    "20 principal sees day status",
    !day.error &&
      (day.data as unknown[])[0]?.status === "approved" &&
      (day.data as unknown[])[0]?.late === 0,
    day.error?.message,
  );
  const tday = await t1.c.rpc("la_school_day", { _school: S, _date: today });
  ok("21 teacher cannot read school day", !!tday.error);
  const gm = await g.c
    .from("lesson_attendance_marks")
    .select("student_id,status")
    .eq("session_id", id);
  ok(
    "22 guardian reads only own child's mark",
    !gm.error && gm.data!.length === 1 && gm.data![0].student_id === studs[0].id,
    JSON.stringify(gm.error ?? gm.data) +
      " sg=" +
      JSON.stringify(
        (
          await admin
            .from("student_guardians")
            .select("verified,can_follow")
            .eq("guardian_id", gd.id)
        ).data,
      ),
  );

  // substitute takes over the lesson for the day
  const ab = await pr.c.rpc("record_absence", {
    _teacher: tch.id,
    _date: today,
    _note: null,
  });
  const as = ab.error
    ? ab
    : await pr.c.rpc("assign_substitute", {
        _absence: ab.data,
        _slot: slot,
        _substitute: tch2.id,
        _reason: null,
      });
  ok("23 substitution assigned", !as.error, as.error?.message);
  const sm = await t2.c.rpc("la_my_lessons", { _date: today });
  ok(
    "24 substitute now sees the lesson",
    ((sm.data as unknown[]) ?? []).length === 1 && (sm.data as unknown[])[0].substitute === true,
  );
  const om = await t1.c.rpc("la_my_lessons", { _date: today });
  ok(
    "25 absent teacher no longer sees it",
    !((om.data as unknown[]) ?? []).some((x) => x.slot_id === slot),
  );
  const substituteRead = await t2.c.rpc("la_get", { _id: id });
  ok(
    "25b active substitute can read full sheet",
    !substituteRead.error && substituteRead.data?.marks?.length === 3,
    substituteRead.error?.message,
  );
  if (substituteRead.error || !substituteRead.data)
    throw new Error("Substitute cannot read sheet: " + substituteRead.error?.message);
  d = substituteRead.data;
  const substituteMarks = await t2.c
    .from("lesson_attendance_marks")
    .select("student_id")
    .eq("session_id", id);
  ok(
    "25c active substitute RLS reads assigned class marks",
    !substituteMarks.error && substituteMarks.data?.length === 3,
    substituteMarks.error?.message,
  );
  const own = await t1.c.rpc("la_save", {
    _id: id,
    _rev: d.rev,
    _marks: [{ student_id: studs[2].id, status: "late" }],
    _reason: "تجربة",
  });
  ok(
    "26 absent teacher cannot edit at current revision",
    !!own.error && /مصرح|معلم|تعديل/.test(own.error.message),
    own.error?.message,
  );
  const ss = await t2.c.rpc("la_save", {
    _id: id,
    _rev: d.rev,
    _marks: [{ student_id: studs[2].id, status: "late" }],
    _reason: "رصد البديل الاصطناعي",
  });
  ok("27 active substitute corrects same official sheet", !ss.error, ss.error?.message);
  const sd = await admin
    .from("attendance_days")
    .select("student_id,status,class_session_id")
    .eq("school_id", S)
    .eq("date", today);
  ok(
    "28 substitute correction keeps three daily records without duplicates",
    !sd.error &&
      sd.data?.length === 3 &&
      sd.data.find((x) => x.student_id === studs[2].id)?.status === "late" &&
      sd.data.every((x) => x.class_session_id === id),
  );
  const locked = await g.c.rpc("_att_approval_recipients", { _school: S });
  ok("29 recipient helper is not directly callable", !!locked.error);
  const base = await t1.c.rpc("_att_nonvice_base", {
    _school: S,
    _uid: pr.id,
    _section: "attendance",
    _action: "approve",
  });
  ok("30 permission helper is not directly callable", !!base.error);
  const ex = await t1.c.rpc("la_exception_open", {
    _slot: slot,
    _date: today,
    _reason: "محاولة معلم",
  });
  ok("31 teacher cannot open administrative exception", !!ex.error);
  const gr = await g.c.rpc("la_get", { _id: id });
  ok("32 guardian cannot open full class sheet", !!gr.error);
  const runBrowser = (sessions: Record<string, unknown>, phase: string[] = []) => {
    const dir = "/tmp/browser/daily-attendance-continuation";
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      dir + "/sessions.json",
      JSON.stringify({
        key: `sb-${new globalThis.URL(URL).hostname.split(".")[0]}-auth-token`,
        sessions,
      }),
      { mode: 0o600 },
    );
    copyFileSync("scripts/lesson-att-journey.py", dir + "/check.py");
    try {
      const browser = spawnSync("python3", [dir + "/check.py", ...phase], {
        encoding: "utf8",
      });
      console.log(browser.stdout);
      if (browser.status !== 0) console.error(browser.stderr);
      return browser.status === 0;
    } finally {
      unlinkSync(dir + "/sessions.json");
    }
  };
  if (process.argv.includes("--browser"))
    ok(
      "32b browser active substitute opens assigned sheet",
      runBrowser({ substitute: (await t2.c.auth.getSession()).data.session }, ["--substitute"]),
    );
  const cancelled = await pr.c.rpc("cancel_substitution", {
    _id: as.data,
    _reason: "إنهاء البديل التجريبي",
  });
  ok("33 cancel substitute", !cancelled.error, cancelled.error?.message);
  const restored = await t1.c.rpc("la_get", { _id: id });
  ok(
    "34 original teacher editing restored",
    !restored.error && restored.data?.can_edit === true,
    restored.error?.message,
  );
  const refused = await t2.c.rpc("la_save", {
    _id: id,
    _rev: restored.data?.rev,
    _marks: [{ student_id: studs[2].id, status: "absent" }],
    _reason: "بعد انتهاء البديل",
  });
  ok("35 ended substitute cannot edit current revision", !!refused.error);
  const afterMarks = await t2.c
    .from("lesson_attendance_marks")
    .select("student_id")
    .eq("session_id", id);
  ok(
    "35b ended substitute RLS cannot read class marks",
    !afterMarks.error && afterMarks.data?.length === 0,
    afterMarks.error?.message,
  );
  const slotNow = await admin
    .from("timetable_slots")
    .select("teacher_id,course_id")
    .eq("id", slot)
    .single();
  ok(
    "36 substitution never changed timetable ownership",
    !slotNow.error && slotNow.data?.teacher_id === tch.id && slotNow.data?.course_id === c.id,
  );
  // Read-only diagnostic: historic administrative daily-sheet authority is separate from attendance.approve.
  const vp = await vice.c.rpc("perm_my_school", { _school: S });
  const vd = await vice.c.rpc("la_get", { _id: id });
  const vn = await admin
    .from("notifications")
    .select("id,link")
    .eq("user_id", vice.id)
    .eq("school_id", S)
    .like("dedupe_key", "la-report:%");
  mkdirSync("/tmp/browser/daily-attendance-continuation", { recursive: true });
  const diagnostic = {
    permission_error: vp.error?.message ?? null,
    attendance_approve: vp.data?.["attendance.approve"] ?? null,
    sheet_error: vd.error?.message ?? null,
    daily_can_edit: vd.data?.can_edit ?? null,
    report_notice_error: vn.error?.message ?? null,
    report_notices: vn.data?.length ?? null,
  };
  writeFileSync(
    "/tmp/browser/daily-attendance-continuation/vice-diagnostic.json",
    JSON.stringify(diagnostic),
  );
  console.log(
    "OBSERVED vice daily-sheet authority (not an acceptance check):",
    JSON.stringify(diagnostic),
  );
  if (process.argv.includes("--browser")) {
    ok(
      "37 browser teacher correction and principal readback",
      runBrowser({
        teacher: (await t1.c.auth.getSession()).data.session,
        principal: (await pr.c.auth.getSession()).data.session,
      }),
    );
    const bd = await admin
      .from("attendance_days")
      .select("student_id,status,class_session_id")
      .eq("school_id", S)
      .eq("date", today);
    ok(
      "38 browser correction persisted to same official daily record",
      !bd.error &&
        bd.data?.length === 3 &&
        bd.data.find((x) => x.student_id === studs[2].id)?.status === "excused" &&
        bd.data.every((x) => x.class_session_id === id),
    );
  }

  await teardown();
  console.log(`\nlesson-att-e2e: ${pass}/${pass + fail}`);
  if (fail) process.exit(1);
}
main().catch(async (e) => {
  console.error(e);
  await teardown().catch(() => {});
  process.exit(1);
});
