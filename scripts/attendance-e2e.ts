import "./lib/user-pool.ts";
// Attendance / gate / pickup lifecycle and permissions on isolated data only.
// Run: NODE_PATH=node_modules bun scripts/attendance-e2e.ts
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
const tr = new TestRun(admin, "attendance");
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
  const email = `att-${tag}-${run}@rikaz.test`;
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
  return { c, email, id: s.data.user!.id };
}
const riyadhNow = () => new Date(Date.now() + 3 * 3600e3);
const today = () => riyadhNow().toISOString().slice(0, 10);
const hhmm = (offMin: number) => {
  const d = new Date(riyadhNow().getTime() + offMin * 60e3);
  return d.toISOString().slice(11, 16);
};
// The school day must stay inside today's Riyadh date: "30 minutes ago" just after midnight would wrap to yesterday
// (start after now → not late) and "+5 min" just before midnight would wrap to tomorrow. So the look-back is capped by
// the minutes since midnight, grace shrinks with it, and the run waits out the last/first few minutes of the day.
const minsToday = () => {
  const d = riyadhNow();
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
{
  const m = minsToday();
  if (m >= 1435 || m < 2) {
    const waitMs = ((1442 - m) % 1440) * 60e3 - riyadhNow().getUTCSeconds() * 1e3;
    console.log(`waiting ${Math.ceil(waitMs / 1000)}s for 00:02 Riyadh`);
    await new Promise((r) => setTimeout(r, Math.max(0, waitMs)));
  }
}
const back = () => Math.min(30, minsToday() - 1);
const graceFor = (b: number) => Math.min(10, Math.max(0, b - 2));
const ahead = (offMin: number) => {
  const v = hhmm(offMin);
  return v < hhmm(0) ? "23:59" : v;
};
const orgs: string[] = [];
try {
  const owner = await user("owner"),
    vp = await user("vp"),
    sec = await user("security"),
    gu = await user("guardian"),
    gu2 = await user("guardian2"),
    co = await user("counselor"),
    te = await user("teacher"),
    stu = await user("student"),
    owner2 = await user("owner2");
  const org = (
    await owner.c.rpc("create_organization", {
      _org_name: "مؤسسة الحضور",
      _school_name: "فرع ح",
    })
  ).data;
  orgs.push(org);
  const A = (await owner.c.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  const org2 = (
    await owner2.c.rpc("create_organization", {
      _org_name: "مؤسسة أخرى",
      _school_name: "فرع خ",
    })
  ).data;
  orgs.push(org2);
  const B = (await owner2.c.from("schools").select("id").eq("org_id", org2).single()).data!.id;
  tr.addSchool(B);
  const ins = async (cl: unknown, school: string, tb: string, v: unknown) => {
    const r = await cl
      .from(tb)
      .insert({ ...v, school_id: school })
      .select()
      .single();
    if (r.error) throw new Error(tb + " " + r.error.message);
    return r.data;
  };
  const year = await ins(owner.c, A, "academic_years", {
    name: "1448",
    start_date: "2026-01-01",
    end_date: "2027-12-31",
    is_current: true,
  });
  const stage = await ins(owner.c, A, "stages", { name: "المتوسطة" });
  const grade = await ins(owner.c, A, "grades", {
    name: "أول",
    stage_id: stage.id,
  });
  const term = await ins(owner.c, A, "terms", {
    year_id: year.id,
    name: "الفصل الأول",
    start_date: "2026-01-01",
    end_date: "2027-12-31",
  });
  const secA = await ins(owner.c, A, "sections", {
    name: "أ",
    grade_id: grade.id,
    year_id: year.id,
    term_id: term.id,
    capacity: 30,
  });
  const mkStudent = async (n: string, email?: string) => {
    const s = await ins(owner.c, A, "students", {
      full_name: n,
      gender: "male",
      ...(email ? { email } : {}),
    });
    await ins(owner.c, A, "enrollments", {
      student_id: s.id,
      section_id: secA.id,
      year_id: year.id,
    });
    return s;
  };
  const s1 = await mkStudent("خالد المسح"),
    s2 = await mkStudent("سعد الثاني"),
    s3 = await mkStudent("غير المرتبط"),
    sSelf = await mkStudent("طالب الحساب", stu.email);
  for (const [u, role] of [
    [vp, "vice_principal"],
    [sec, "security"],
    [co, "counselor"],
    [te, "teacher"],
    [gu, "guardian"],
    [gu2, "guardian"],
    [stu, "student"],
  ] as const) {
    await owner.c.rpc("invite_member", {
      _email: u.email,
      _school: A,
      _role: role,
    });
    await u.c.rpc("accept_my_invitations");
  }
  // the vice has no attendance by default — the owner grants it explicitly (vice-att-e2e covers the default)
  for (const [sec_, act] of [
    ["attendance", "approve"],
    ["gate", "operate"],
  ])
    await owner.c.rpc("perm_override_set", {
      _org: org,
      _user: vp.id,
      _section: sec_,
      _action: act,
      _effect: "grant",
      _scope: "branch",
      _reason: "وكيل الحضور",
    });
  await admin.from("students").update({ user_id: stu.id }).eq("id", sSelf.id);
  const g1 = await ins(owner.c, A, "guardians", {
    full_name: "أبو خالد",
    email: gu.email,
    user_id: gu.id,
  });
  const g2 = await ins(owner.c, A, "guardians", {
    full_name: "ولي آخر",
    email: gu2.email,
    user_id: gu2.id,
  });
  for (const s of [s1, s2])
    await admin.from("student_guardians").insert({
      school_id: A,
      student_id: s.id,
      guardian_id: g1.id,
      relationship: "أب",
      can_follow: true,
      can_pickup: true,
      verified: true,
    });
  // teacher of section A
  const dep = await ins(owner.c, A, "departments", { name: "عام" });
  const sub = await ins(owner.c, A, "subjects", {
    name: "لغتي",
    department_id: dep.id,
  });
  const course = await ins(owner.c, A, "courses", {
    year_id: year.id,
    subject_id: sub.id,
    section_id: secA.id,
  });
  const tRow = await ins(admin, A, "teachers", {
    full_name: "معلم الشعبة",
    email: te.email,
    department_id: dep.id,
  });
  await admin.from("teachers").update({ user_id: te.id }).eq("id", tRow.id);
  const asg = await ins(owner.c, A, "teacher_assignments", {
    course_id: course.id,
    teacher_id: tRow.id,
  });
  await owner.c.rpc("decide_assignment", { _id: asg.id, _approve: true });

  // ---- policy (owner central; principal-only keys; no retro) ----
  const retro = await owner.c.rpc("save_attendance_policy", {
    _org: org,
    _school: null,
    _effective_from: "2020-01-01",
    _v: {},
  });
  check("policy cannot be backdated", !!retro.error, retro.error?.message);
  const vpPol = await vp.c.rpc("save_attendance_policy", {
    _org: org,
    _school: null,
    _effective_from: today(),
    _v: {},
  });
  check("central policy is owner-only", !!vpPol.error);
  const pol = await owner.c.rpc("save_attendance_policy", {
    _org: org,
    _school: A,
    _effective_from: today(),
    _v: {
      arrival_open: "00:00",
      day_start: hhmm(-30),
      grace_minutes: 10,
      day_end: "23:58",
      late_from: "day_start",
      study_days: [0, 1, 2, 3, 4, 5, 6],
    },
  });
  check("owner saves school policy", !pol.error, pol.error?.message);

  // ---- boundaries via pure classifier ----
  const prev = async (t: string) =>
    (await sec.c.rpc("att_classify_preview", { _school: A, _at: t })).data;
  await admin
    .from("attendance_policies")
    .update({ day_start: "07:00", grace_minutes: 10 })
    .eq("id", pol.data);
  const p1 = await prev("07:10:59"),
    p2 = await prev("07:11:00"),
    p0 = await prev("06:59:00");
  check("07:10:59 is present (grace inclusive)", p1?.status === "present", p1);
  check(
    "07:11 is late 11 min from day start",
    p2?.status === "late" && p2?.late_minutes === 11,
    p2,
  );
  check("before start is present", p0?.status === "present", p0);
  await admin.from("attendance_policies").update({ late_from: "grace_end" }).eq("id", pol.data);
  const p3 = await prev("07:11:00");
  check("late_from=grace_end counts 1 min", p3?.late_minutes === 1, p3);
  const B1 = back();
  await admin
    .from("attendance_policies")
    .update({
      day_start: hhmm(-B1),
      grace_minutes: graceFor(B1),
      late_from: "day_start",
    })
    .eq("id", pol.data);

  // ---- cards + scan ----
  const card1 = (await owner.c.rpc("issue_student_card", { _student: s1.id })).data;
  const tok1 = (await owner.c.from("student_cards").select("token").eq("id", card1).single()).data!
    .token as string;
  check(
    "token is random (no student data)",
    /^[1-9][0-9]{9}$/.test(tok1) && !tok1.includes(s1.id.replace(/-/g, "").slice(0, 8)),
  );
  const gScan = await gu.c.rpc("scan_attendance", { _school: A, _token: tok1 });
  check("guardian cannot scan", !!gScan.error);
  const sc1 = (await sec.c.rpc("scan_attendance", { _school: A, _token: tok1 })).data;
  check(
    `first scan records late (start was ${B1} min ago)`,
    sc1?.result === "late" && sc1?.late_minutes >= B1 - 1,
    sc1,
  );
  const sc2 = (await sec.c.rpc("scan_attendance", { _school: A, _token: tok1 })).data;
  check("duplicate scan → already recorded", sc2?.result === "duplicate", sc2);
  const ins1 = (await admin.from("gate_movements").select("id").eq("student_id", s1.id)).data ?? [];
  check("duplicate creates no extra movement", ins1.length === 1, ins1.length);
  const auto1 =
    (await admin.from("student_cards").select("id").eq("student_id", s1.id).eq("status", "active"))
      .data ?? [];
  check("card auto-issued when student added", auto1.length === 1 && auto1[0].id === card1, auto1);
  const card1b = await owner.c.rpc("issue_student_card", { _student: s1.id });
  check(
    "issue without reason returns the existing card (no silent replacement)",
    card1b.data === card1,
    card1b,
  );
  const card1c = (
    await owner.c.rpc("issue_student_card", {
      _student: s1.id,
      _reason: "مفقودة",
    })
  ).data;
  const old = (await sec.c.rpc("scan_attendance", { _school: A, _token: tok1 })).data;
  check("revoked card rejected", old?.result === "rejected" && /ملغاة/.test(old?.message), old);
  check("replacement card issued", !!card1c);
  // other school's card
  const yB = await ins(owner2.c, B, "academic_years", {
    name: "1448",
    start_date: "2026-01-01",
    end_date: "2027-12-31",
    is_current: true,
  });
  void yB;
  const sB = await ins(owner2.c, B, "students", {
    full_name: "طالب فرع آخر",
    gender: "male",
  });
  const cB = (await owner2.c.rpc("issue_student_card", { _student: sB.id })).data;
  const tB = (await owner2.c.from("student_cards").select("token").eq("id", cB).single()).data!
    .token;
  const xs = (await sec.c.rpc("scan_attendance", { _school: A, _token: tB })).data;
  check("card from another school rejected", xs?.result === "rejected" && !xs?.name, xs);
  const crossRead =
    (await owner2.c.from("attendance_days").select("id").eq("school_id", A)).data ?? [];
  check("other org cannot read attendance", crossRead.length === 0);
  // present case
  await admin
    .from("attendance_policies")
    .update({ day_start: ahead(5) })
    .eq("id", pol.data);
  const c2 = (await owner.c.rpc("issue_student_card", { _student: s2.id })).data;
  const t2 = (await owner.c.from("student_cards").select("token").eq("id", c2).single()).data!
    .token;
  const scP = (await sec.c.rpc("scan_attendance", { _school: A, _token: t2 })).data;
  check("scan before start+grace → present", scP?.result === "present", scP);
  const notif =
    (
      await admin
        .from("notifications")
        .select("id")
        .eq("user_id", gu.id)
        .like("dedupe_key", "arrive:%")
    ).data ?? [];
  check("arrival notification once per child/day", notif.length === 2, notif.length);
  // holiday
  const hol = await admin
    .from("attendance_policies")
    .update({ holidays: [today()] })
    .eq("id", pol.data);
  const card3 = (await owner.c.rpc("issue_student_card", { _student: s3.id })).data;
  const t3 = (await owner.c.from("student_cards").select("token").eq("id", card3).single()).data!
    .token;
  const h = (await sec.c.rpc("scan_attendance", { _school: A, _token: t3 })).data;
  check(
    "holiday → scan rejected",
    !hol.error && h?.result === "rejected" && /ليس يوم دراسة/.test(h?.message),
    h,
  );
  await admin
    .from("attendance_policies")
    .update({
      holidays: [],
      day_start: hhmm(-back()),
      grace_minutes: graceFor(back()),
      absence_review_at: "00:00",
    })
    .eq("id", pol.data);

  // ---- absence review → late arrival; manual; correction keeps history ----
  // expected list comes from the enrollment valid on the date
  const tomorrow = new Date(riyadhNow().getTime() + 864e5).toISOString().slice(0, 10),
    yesterday = new Date(riyadhNow().getTime() - 864e5).toISOString().slice(0, 10);
  const sFut = await ins(owner.c, A, "students", {
    full_name: "تسكين قادم",
    gender: "male",
  });
  await ins(owner.c, A, "enrollments", {
    student_id: sFut.id,
    section_id: secA.id,
    year_id: year.id,
    start_date: tomorrow,
  });
  const sEnd = await ins(owner.c, A, "students", {
    full_name: "تسكين منتهٍ",
    gender: "male",
  });
  await admin.from("enrollments").insert({
    school_id: A,
    student_id: sEnd.id,
    section_id: secA.id,
    year_id: year.id,
    start_date: "2026-01-01",
    end_date: yesterday,
    status: "ended",
  });
  const sAbs = await mkStudent("غائب ثم وصل");
  await admin.from("student_guardians").insert({
    school_id: A,
    student_id: sAbs.id,
    guardian_id: g2.id,
    relationship: "أب",
    can_follow: true,
    can_pickup: true,
    verified: true,
  });
  await admin.from("attendance_policies").update({ absence_review_at: "23:59" }).eq("id", pol.data);
  const earlyRev = await sec.c.rpc("build_absence_review", {
    _school: A,
    _date: today(),
  });
  check(
    "no absence list before cutoff",
    !!earlyRev.error && /بعد الساعة/.test(earlyRev.error.message),
    earlyRev.error?.message,
  );
  const bEarly = (await sec.c.rpc("attendance_board", { _school: A, _date: today() })).data;
  check(
    "before cutoff: not-yet-recorded count, no pending",
    bEarly?.not_yet === 3 && bEarly?.pending_review === 0 && bEarly?.expected === 5,
    bEarly,
  );
  await admin.from("attendance_policies").update({ absence_review_at: "00:00" }).eq("id", pol.data);
  const tickAuth = await sec.c.rpc("att_tick");
  check("signed-in users cannot run the server tick", !!tickAuth.error);
  const nRev = (await sec.c.rpc("build_absence_review", { _school: A, _date: today() })).data;
  check("review list includes students without entry", nRev === 3, nRev);
  const pend =
    (
      await admin
        .from("attendance_days")
        .select("student_id")
        .eq("school_id", A)
        .eq("status", "pending_review")
    ).data ?? [];
  check(
    "future/ended enrollments excluded",
    !pend.some((r) => r.student_id === sFut.id || r.student_id === sEnd.id) && pend.length === 3,
    pend.length,
  );
  const nRev2 = (await sec.c.rpc("build_absence_review", { _school: A, _date: today() })).data;
  check("review list idempotent", nRev2 === 0, nRev2);
  const late3 = (await sec.c.rpc("scan_attendance", { _school: A, _token: t3 })).data;
  check("pending review then arrival → late", late3?.result === "late", late3);
  const ev =
    (
      await admin
        .from("attendance_events")
        .select("before")
        .eq("action", "late_arrival")
        .eq("school_id", A)
    ).data ?? [];
  check(
    "pending state kept in history",
    ev.length === 1 && ev[0].before?.status === "pending_review",
  );
  // escalation + approved absence then late arrival
  const dAbs = (await admin.from("attendance_days").select("id").eq("student_id", sAbs.id).single())
    .data!;
  check(
    "security cannot escalate",
    !!(await sec.c.rpc("escalate_absence", { _day: dAbs.id, _reason: "x" })).error,
  );
  check(
    "escalation needs reason",
    !!(await vp.c.rpc("escalate_absence", { _day: dAbs.id, _reason: "" })).error,
  );
  const esc = await vp.c.rpc("escalate_absence", {
    _day: dAbs.id,
    _reason: "غياب متكرر",
  });
  check("approver escalates to vice principal", !esc.error, esc.error?.message);
  const vpN =
    (
      await admin
        .from("notifications")
        .select("id")
        .eq("user_id", vp.id)
        .like("dedupe_key", `att-esc:${dAbs.id}%`)
    ).data ?? [];
  check("vice principal notified once", vpN.length === 1, vpN.length);
  await vp.c.rpc("resolve_absence", {
    _day: dAbs.id,
    _status: "absent",
    _reason: null,
  });
  const cAbs = (await owner.c.rpc("issue_student_card", { _student: sAbs.id })).data;
  const tAbs = (await owner.c.from("student_cards").select("token").eq("id", cAbs).single()).data!
    .token;
  const lateAbs = (await sec.c.rpc("scan_attendance", { _school: A, _token: tAbs })).data;
  check("approved absence then arrival → late", lateAbs?.result === "late", lateAbs);
  const evAbs =
    (await admin.from("attendance_events").select("action,before").eq("entity_id", dAbs.id)).data ??
    [];
  check(
    "absence decision kept in history",
    evAbs.some((e) => e.action === "resolve") &&
      evAbs.some((e) => e.action === "late_arrival" && e.before?.status === "absent"),
    evAbs,
  );
  const bAfter = (await sec.c.rpc("attendance_board", { _school: A, _date: today() })).data;
  const dAbs2 = (await admin.from("attendance_days").select("status").eq("id", dAbs.id).single())
    .data!;
  check(
    "not counted absent and present together",
    dAbs2.status === "late" && bAfter?.absent === 0,
    { dAbs2, bAfter },
  );
  await sec.c.rpc("build_absence_review", { _school: A, _date: today() });
  const absN =
    (await admin.from("notifications").select("id").like("dedupe_key", `absent:${sAbs.id}%`))
      .data ?? [];
  const dAbs3 = (await admin.from("attendance_days").select("status").eq("id", dAbs.id).single())
    .data!;
  check(
    "refresh keeps arrival; absence notice not repeated",
    dAbs3.status === "late" && absN.length === 1,
    { dAbs3, absN: absN.length },
  );
  const secManual = await sec.c.rpc("manual_attendance", {
    _student: sSelf.id,
    _status: "arrived",
    _reason: "نسي البطاقة",
  });
  check("security cannot record manual attendance", !!secManual.error);
  const noReason = await vp.c.rpc("manual_attendance", {
    _student: sSelf.id,
    _status: "arrived",
    _reason: "",
  });
  check("manual needs reason", !!noReason.error);
  const man = await vp.c.rpc("manual_attendance", {
    _student: sSelf.id,
    _status: "arrived",
    _reason: "نسي البطاقة",
  });
  check("vice principal manual attendance", !man.error, man.error?.message);
  const d1 = (
    await admin.from("attendance_days").select("id,status").eq("student_id", s1.id).single()
  ).data!;
  const corr = await sec.c.rpc("request_attendance_correction", {
    _day: d1.id,
    _new_status: "present",
    _new_late: 0,
    _reason: "عطل القارئ",
  });
  check("correction requested", !corr.error, corr.error?.message);
  const dup = await sec.c.rpc("request_attendance_correction", {
    _day: d1.id,
    _new_status: "present",
    _new_late: 0,
    _reason: "مرة ثانية",
  });
  check("second pending correction refused", !!dup.error);
  const secDec = await sec.c.rpc("decide_attendance_correction", {
    _id: corr.data,
    _approve: true,
    _note: null,
  });
  check("security cannot approve corrections", !!secDec.error);
  await vp.c.rpc("decide_attendance_correction", {
    _id: corr.data,
    _approve: true,
    _note: "موافق",
  });
  const d1b = (await admin.from("attendance_days").select("status").eq("id", d1.id).single()).data!;
  const cr = (
    await admin
      .from("attendance_corrections")
      .select("old_status,status")
      .eq("id", corr.data)
      .single()
  ).data!;
  check(
    "correction applied, original kept",
    d1b.status === "present" && cr.old_status === "late" && cr.status === "approved",
    { d1b, cr },
  );

  // ---- pickup / permission ----
  const unlinked = await gu.c.rpc("create_pickup_request", {
    _student: s3.id,
    _kind: "permission",
    _reason: "موعد",
    _planned_at: null,
    _person: null,
  });
  check("guardian cannot request for unlinked student", !!unlinked.error);
  const g2req = await gu2.c.rpc("create_pickup_request", {
    _student: s1.id,
    _kind: "permission",
    _reason: "x",
    _planned_at: null,
    _person: null,
  });
  check("other guardian refused", !!g2req.error);
  const ap3 = (
    await owner.c.rpc("add_authorized_pickup", {
      _student: s3.id,
      _name: "عم الطالب الثالث",
      _national_id: "1",
      _relationship: "عم",
      _phone: null,
    })
  ).data;
  const wrongPerson = await gu.c.rpc("create_pickup_request", {
    _student: s1.id,
    _kind: "permission",
    _reason: "موعد",
    _planned_at: null,
    _person: ap3,
  });
  check("pickup person of another student refused", !!wrongPerson.error);
  const gAdd = await gu.c.rpc("add_authorized_pickup", {
    _student: s1.id,
    _name: "شخص جديد",
    _national_id: null,
    _relationship: null,
    _phone: null,
  });
  check("guardian cannot add an unverified pickup person", !!gAdd.error);
  const ap1 = (
    await owner.c.rpc("add_authorized_pickup", {
      _student: s1.id,
      _name: "عم خالد",
      _national_id: "1099",
      _relationship: "عم",
      _phone: null,
    })
  ).data;
  const [ra, rb] = await Promise.all([
    gu.c.rpc("create_pickup_request", {
      _student: s1.id,
      _kind: "permission",
      _reason: "موعد طبي سري",
      _planned_at: null,
      _person: ap1,
    }),
    gu.c.rpc("create_pickup_request", {
      _student: s1.id,
      _kind: "permission",
      _reason: "موعد طبي سري",
      _planned_at: null,
      _person: ap1,
    }),
  ]);
  check("two concurrent requests → exactly one", [ra, rb].filter((r) => !r.error).length === 1, [
    ra.error?.message,
    rb.error?.message,
  ]);
  const req = (ra.data ?? rb.data) as string;
  const early = await sec.c.rpc("pickup_arrived", { _id: req });
  check("cannot start before approval", !!early.error);
  const secApprove = await sec.c.rpc("decide_pickup", {
    _id: req,
    _approve: true,
    _note: null,
  });
  check("security cannot approve permission", !!secApprove.error);
  const rejNoReason = await vp.c.rpc("decide_pickup", {
    _id: req,
    _approve: false,
    _note: "",
  });
  check("reject needs reason", !!rejNoReason.error);
  await vp.c.rpc("decide_pickup", { _id: req, _approve: true, _note: null });
  const secRows = (await sec.c.from("pickup_requests").select("reason").eq("id", req)).data ?? [];
  const secQ = (await sec.c.rpc("pickup_queue", { _school: A })).data ?? [];
  check(
    "security never sees the reason",
    secRows.length === 0 && secQ.length === 1 && !("reason" in secQ[0]),
    { secRows, k: Object.keys(secQ[0] ?? {}) },
  );
  const coRows = (await co.c.from("pickup_requests").select("id").eq("id", req)).data ?? [];
  const coDec = await co.c.rpc("decide_pickup", {
    _id: req,
    _approve: false,
    _note: "x",
  });
  check("counselor reads but cannot decide", coRows.length === 1 && !!coDec.error);
  const stuReq = await stu.c.rpc("create_pickup_request", {
    _student: sSelf.id,
    _kind: "permission",
    _reason: "x",
    _planned_at: null,
    _person: null,
  });
  check("student cannot request exit", !!stuReq.error);
  const noConf = await sec.c.rpc("pickup_arrived", { _id: req });
  check(
    "arrival needs explicit staff identity confirmation",
    !!noConf.error && /تأكيد/.test(noConf.error.message),
    noConf.error?.message,
  );
  await sec.c.rpc("pickup_arrived", { _id: req, _confirmed: true });
  const idc = (
    await admin
      .from("pickup_requests")
      .select("identity_checked_by,identity_checked_at")
      .eq("id", req)
      .single()
  ).data!;
  check(
    "identity check recorded (staff + time)",
    idc.identity_checked_by === sec.id && !!idc.identity_checked_at,
    idc,
  );
  const q1 = (
    await admin.from("call_queue").select("announce,status").eq("pickup_id", req).single()
  ).data!;
  check(
    "call queued without reason/family data",
    q1.status === "queued" &&
      !q1.announce.includes("طبي") &&
      !q1.announce.includes("أبو") &&
      q1.announce.includes("خالد المسح"),
    q1,
  );
  const tNot =
    (
      await admin
        .from("notifications")
        .select("id")
        .eq("user_id", te.id)
        .eq("dedupe_key", "pickup-prep:" + req)
    ).data ?? [];
  check("section teacher notified to prepare", tNot.length === 1);
  const tQ = (await te.c.rpc("pickup_queue", { _school: A })).data ?? [];
  check("teacher sees prep request of own student", tQ.length === 1);
  const handEarly = await sec.c.rpc("handover_pickup", { _id: req });
  check("handover refused before ready", !!handEarly.error);
  const tReady = await te.c.rpc("pickup_progress", { _id: req, _to: "ready" });
  check("teacher confirms ready", !tReady.error, tReady.error?.message);
  const nx = (await sec.c.rpc("call_next", { _school: A })).data ?? [];
  check("call_next gives one item", nx.length === 1);
  const nx2 = (await sec.c.rpc("call_next", { _school: A })).data ?? [];
  check("no overlap while playing", nx2.length === 0);
  await sec.c.rpc("call_result", {
    _id: nx[0].id,
    _action: "failed",
    _error: "NotAllowedError",
  });
  const fl = (
    await admin.from("call_queue").select("status,last_error").eq("id", nx[0].id).single()
  ).data!;
  check("audio failure recorded", fl.status === "failed" && fl.last_error === "NotAllowedError");
  const guCancelLate = await gu.c.rpc("cancel_pickup", {
    _id: req,
    _reason: null,
  });
  check("guardian cannot cancel after execution started", !!guCancelLate.error);
  const [h1, h2] = await Promise.all([
    sec.c.rpc("handover_pickup", { _id: req }),
    sec.c.rpc("handover_pickup", { _id: req }),
  ]);
  check("handover once only", [h1, h2].filter((r) => !r.error).length === 1, [
    h1.error?.message,
    h2.error?.message,
  ]);
  const outs =
    (await admin.from("gate_movements").select("kind").eq("student_id", s1.id).eq("kind", "out"))
      .data ?? [];
  check("handover records one exit", outs.length === 1);
  const day1 = (
    await admin.from("attendance_days").select("status").eq("student_id", s1.id).single()
  ).data!;
  check("early exit is not an absence", day1.status === "present");
  const pn = (await sec.c.rpc("present_now", { _school: A })).data ?? [];
  check(
    "present list excludes exited student",
    pn.some((r) => r.student_id === s1.id && r.last_kind === "out"),
  );
  const ret = await sec.c.rpc("record_return", {
    _student: s1.id,
    _note: "عاد بعد الموعد",
  });
  const pn2 = (await sec.c.rpc("present_now", { _school: A })).data ?? [];
  check(
    "return recorded separately, back inside",
    !ret.error && pn2.some((r) => r.student_id === s1.id && r.last_kind === "return"),
  );
  const ret2 = await sec.c.rpc("record_return", {
    _student: s1.id,
    _note: null,
  });
  check("second return refused", !!ret2.error);

  // cancel removes pending call
  const r2 = (
    await gu.c.rpc("create_pickup_request", {
      _student: s2.id,
      _kind: "permission",
      _reason: "ظرف",
      _planned_at: null,
      _person: null,
    })
  ).data;
  await vp.c.rpc("decide_pickup", { _id: r2, _approve: true, _note: null });
  await sec.c.rpc("pickup_arrived", { _id: r2, _confirmed: true });
  const gc = await gu.c.rpc("cancel_pickup", { _id: r2, _reason: null });
  const q2 = (await admin.from("call_queue").select("status").eq("pickup_id", r2).single()).data!;
  check("guardian cancels before preparing, call removed", !gc.error && q2.status === "cancelled", {
    e: gc.error?.message,
    q2,
  });
  const hc = await sec.c.rpc("handover_pickup", { _id: r2 });
  check("no handover after cancel", !!hc.error && /ملغى/.test(hc.error.message));
  const quick = await gu.c.rpc("create_pickup_request", {
    _student: s2.id,
    _kind: "quick",
    _reason: null,
    _planned_at: null,
    _person: null,
  });
  check("quick pickup refused during school hours", !!quick.error, quick.error?.message);

  // ---- one-time delegation ----
  const D = {
    name: "فهد سالم العتيبي",
    relationship: "صديق العائلة",
    phone: "0551234567",
    id_last4: "4321",
    ack: true,
  };
  const noAck = await gu.c.rpc("submit_pickup_request", {
    _student: s2.id,
    _kind: "permission",
    _reason: "موعد",
    _planned_at: null,
    _mode: "one_time",
    _person: null,
    _delegate: { ...D, ack: false },
  });
  check(
    "delegation needs guardian acknowledgement",
    !!noAck.error && /إقرار/.test(noAck.error.message),
    noAck.error?.message,
  );
  const r3 = (
    await gu.c.rpc("submit_pickup_request", {
      _student: s2.id,
      _kind: "permission",
      _reason: "موعد",
      _planned_at: null,
      _mode: "one_time",
      _person: null,
      _delegate: D,
    })
  ).data as string;
  check("one-time delegation request created", !!r3);
  const secPh = await sec.c.from("pickup_requests").select("delegate_phone").eq("id", r3);
  const coPh = await co.c
    .from("pickup_requests")
    .select("delegate_phone, delegate_id_last4")
    .eq("id", r3);
  check("security/counselor cannot read delegate phone or ID", !!secPh.error && !!coPh.error);
  const coDet = (await co.c.rpc("pickup_delegate_detail", { _id: r3 })).data,
    guDet = (await gu.c.rpc("pickup_delegate_detail", { _id: r3 })).data;
  check(
    "delegate detail only for requester/approver",
    coDet === null && guDet?.phone === "0551234567",
    { coDet, guDet },
  );
  await vp.c.rpc("decide_pickup", { _id: r3, _approve: true, _note: null });
  const arrPend = await sec.c.rpc("pickup_arrived", {
    _id: r3,
    _id_last4: "4321",
    _confirmed: true,
  });
  check(
    "exit approval alone does not authorize delegate",
    !!arrPend.error && /لم يُعتمد/.test(arrPend.error.message),
    arrPend.error?.message,
  );
  check(
    "security cannot approve delegate",
    !!(
      await sec.c.rpc("decide_delegate", {
        _id: r3,
        _approve: true,
        _note: null,
      })
    ).error,
  );
  await vp.c.rpc("decide_delegate", { _id: r3, _approve: true, _note: null });
  const upd = await gu.c.rpc("update_pickup_delegate", {
    _id: r3,
    _mode: "one_time",
    _person: null,
    _delegate: { ...D, phone: "0559999999" },
  });
  const afterUpd = (
    await admin.from("pickup_requests").select("status,delegate_status").eq("id", r3).single()
  ).data!;
  check(
    "changing recipient after approval re-opens review",
    !upd.error && afterUpd.status === "under_review" && afterUpd.delegate_status === "pending",
    { e: upd.error?.message, afterUpd },
  );
  await vp.c.rpc("decide_pickup", { _id: r3, _approve: true, _note: null });
  await vp.c.rpc("decide_delegate", { _id: r3, _approve: true, _note: null });
  const mis = (
    await sec.c.rpc("pickup_arrived", {
      _id: r3,
      _id_last4: "0000",
      _confirmed: true,
    })
  ).data;
  const misEv =
    (
      await admin
        .from("attendance_events")
        .select("id")
        .eq("entity_id", r3)
        .eq("action", "delegate_mismatch")
    ).data ?? [];
  const st3 = (await admin.from("pickup_requests").select("status").eq("id", r3).single()).data!;
  check(
    "non-matching recipient refused and logged",
    mis?.ok === false && misEv.length === 1 && st3.status === "approved",
    { mis, n: misEv.length, st3 },
  );
  const okArr = (
    await sec.c.rpc("pickup_arrived", {
      _id: r3,
      _id_last4: "4321",
      _confirmed: true,
    })
  ).data;
  check("matching recipient → arrival", okArr?.ok === true, okArr);
  await sec.c.rpc("pickup_progress", { _id: r3, _to: "ready" });
  const hd = await sec.c.rpc("handover_pickup", { _id: r3 });
  const used = (
    await admin.from("pickup_requests").select("delegate_used_at").eq("id", r3).single()
  ).data!;
  const hd2 = await sec.c.rpc("handover_pickup", { _id: r3 });
  check(
    "delegation used once on handover",
    !hd.error && !!used.delegate_used_at && !!hd2.error,
    hd.error?.message,
  );
  const asGuardian =
    (await admin.from("guardians").select("id").eq("school_id", A).eq("full_name", D.name)).data ??
    [];
  const asPicker =
    (await admin.from("authorized_pickups").select("id").eq("full_name", D.name)).data ?? [];
  check(
    "delegate never becomes guardian or permanent pickup",
    asGuardian.length === 0 && asPicker.length === 0,
  );
  const s1q = (await sec.c.rpc("pickup_queue", { _school: A })).data ?? [];
  check(
    "delegation not visible on the other child",
    !s1q.some((r) => r.student_id === s1.id && r.pickup_name === D.name),
  );
  // expiry + attachment
  const r5 = (
    await gu.c.rpc("submit_pickup_request", {
      _student: s2.id,
      _kind: "permission",
      _reason: "تقرير",
      _planned_at: null,
      _mode: "one_time",
      _person: null,
      _delegate: D,
    })
  ).data as string;
  const f = await gu.c.rpc("create_pickup_file", {
    _pickup: r5,
    _name: "تقرير.pdf",
    _mime: "application/pdf",
    _size: 1000,
  });
  check("guardian attaches file before decision", !f.error, f.error?.message);
  const fid = f.data?.[0]?.id;
  const secF = (await sec.c.from("files").select("id").eq("id", fid)).data ?? [],
    coF = (await co.c.from("files").select("id").eq("id", fid)).data ?? [],
    vpF = (await vp.c.from("files").select("id").eq("id", fid)).data ?? [];
  check(
    "attachment readable by approver only (not security/counselor)",
    secF.length === 0 && coF.length === 0 && vpF.length === 1,
    { s: secF.length, c: coF.length, v: vpF.length },
  );
  await vp.c.rpc("decide_pickup", { _id: r5, _approve: true, _note: null });
  await vp.c.rpc("decide_delegate", { _id: r5, _approve: true, _note: null });
  const lateF = await gu.c.rpc("create_pickup_file", {
    _pickup: r5,
    _name: "x.pdf",
    _mime: "application/pdf",
    _size: 10,
  });
  check("no attachment after decision", !!lateF.error);
  await admin
    .from("pickup_requests")
    .update({ delegate_valid_until: new Date(Date.now() - 60e3).toISOString() })
    .eq("id", r5);
  const exp = await sec.c.rpc("pickup_arrived", {
    _id: r5,
    _id_last4: "4321",
    _confirmed: true,
  });
  check(
    "expired delegation refused",
    !!exp.error && /انتهت/.test(exp.error.message),
    exp.error?.message,
  );
  const gc5 = await gu.c.rpc("cancel_pickup", { _id: r5, _reason: null });
  check("guardian cancels delegation request", !gc5.error, gc5.error?.message);
  // lockout after repeated mismatches, browser tampering, other day
  const r6 = (
    await gu.c.rpc("submit_pickup_request", {
      _student: s2.id,
      _kind: "permission",
      _reason: "موعد",
      _planned_at: null,
      _mode: "one_time",
      _person: null,
      _delegate: D,
    })
  ).data as string;
  await vp.c.rpc("decide_pickup", { _id: r6, _approve: true, _note: null });
  await vp.c.rpc("decide_delegate", { _id: r6, _approve: true, _note: null });
  const m1 = (
    await sec.c.rpc("pickup_arrived", {
      _id: r6,
      _id_last4: "1111",
      _confirmed: true,
    })
  ).data;
  const m2 = (
    await sec.c.rpc("pickup_arrived", {
      _id: r6,
      _id_last4: "2222",
      _confirmed: true,
    })
  ).data;
  const m3 = (
    await sec.c.rpc("pickup_arrived", {
      _id: r6,
      _id_last4: "3333",
      _confirmed: true,
    })
  ).data;
  const m4 = await sec.c.rpc("pickup_arrived", {
    _id: r6,
    _id_last4: "4321",
    _confirmed: true,
  });
  const lockEv =
    (
      await admin
        .from("attendance_events")
        .select("action")
        .eq("entity_id", r6)
        .in("action", ["delegate_mismatch", "delegate_locked"])
    ).data ?? [];
  check(
    "3 mismatches lock the delegation; correct digits then refused",
    m1?.attempts_left === 2 &&
      m2?.attempts_left === 1 &&
      m3?.locked === true &&
      !!m4.error &&
      /أُوقف/.test(m4.error.message) &&
      lockEv.length === 3,
    { m1, m2, m3, e: m4.error?.message, n: lockEv.length },
  );
  const lockN =
    (
      await admin
        .from("notifications")
        .select("id")
        .eq("user_id", vp.id)
        .eq("dedupe_key", `pickup-lock:${r6}:${vp.id}`)
    ).data ?? [];
  check("approver notified of lockout", lockN.length === 1);
  const tg = await gu.c
    .from("pickup_requests")
    .update({ status: "ready" })
    .eq("id", r6)
    .select("id");
  const ts = await sec.c
    .from("pickup_requests")
    .update({ status: "ready" })
    .eq("id", r6)
    .select("id");
  const st6 = (await admin.from("pickup_requests").select("status").eq("id", r6).single()).data!;
  check(
    "browser cannot jump status to ready",
    (!!tg.error || !tg.data?.length) &&
      (!!ts.error || !ts.data?.length) &&
      st6.status === "approved",
    { tg: tg.error?.message, ts: ts.error?.message, st6 },
  );
  await gu.c.rpc("update_pickup_delegate", {
    _id: r6,
    _mode: "one_time",
    _person: null,
    _delegate: { ...D, name: "شخص بديل كامل" },
  });
  const rs6 = (
    await admin
      .from("pickup_requests")
      .select("delegate_locked_at,delegate_failed_attempts,delegate_status")
      .eq("id", r6)
      .single()
  ).data!;
  check(
    "new recipient resets lockout and needs new review",
    rs6.delegate_locked_at === null &&
      rs6.delegate_failed_attempts === 0 &&
      rs6.delegate_status === "pending",
    rs6,
  );
  await vp.c.rpc("decide_pickup", { _id: r6, _approve: true, _note: null });
  await vp.c.rpc("decide_delegate", { _id: r6, _approve: true, _note: null });
  const yest = new Date(riyadhNow().getTime() - 86400e3).toISOString().slice(0, 10);
  await admin.from("pickup_requests").update({ req_date: yest }).eq("id", r6);
  const od = await sec.c.rpc("pickup_arrived", {
    _id: r6,
    _id_last4: "4321",
    _confirmed: true,
  });
  check(
    "delegation does not work on another day",
    !!od.error && /لهذا اليوم/.test(od.error.message),
    od.error?.message,
  );

  // branch comparison
  const cmp =
    (
      await owner.c.rpc("attendance_compare", {
        _org: org,
        _from: today(),
        _to: today(),
      })
    ).data ?? [];
  const cmpVp =
    (
      await vp.c.rpc("attendance_compare", {
        _org: org,
        _from: today(),
        _to: today(),
      })
    ).data ?? [];
  const cmpX =
    (
      await owner2.c.rpc("attendance_compare", {
        _org: org,
        _from: today(),
        _to: today(),
      })
    ).data ?? [];
  {
    const c = cmp[0] ?? {};
    check(
      "comparison counts: resolved+pending=records, unresolved=expected-resolved, rate only from resolved",
      c.resolved === c.records - c.pending &&
        c.unresolved === Math.max(c.expected - c.resolved, 0) &&
        (c.expected === 0
          ? c.completion_rate === null
          : Number(c.completion_rate) === Math.round((1000 * c.resolved) / c.expected) / 10),
      c,
    );
  }
  check(
    "branch comparison owner-only and isolated",
    cmp.length === 1 && cmp[0].late >= 1 && cmpVp.length === 0 && cmpX.length === 0,
    { cmp, v: cmpVp.length, x: cmpX.length },
  );

  // views
  const guDays = (await gu.c.from("attendance_days").select("student_id")).data ?? [];
  check(
    "guardian sees only own children",
    guDays.length === 2 && guDays.every((d) => [s1.id, s2.id].includes(d.student_id)),
    guDays.length,
  );
  const stDays = (await stu.c.from("attendance_days").select("student_id")).data ?? [];
  check("student sees only self", stDays.length === 1 && stDays[0].student_id === sSelf.id);
  const al =
    (
      await co.c.rpc("attendance_alerts", {
        _school: A,
        _from: today(),
        _to: today(),
        _min: 1,
      })
    ).data ?? [];
  check("counselor alerts list late/exit", al.length >= 1);
  const coManual = await co.c.rpc("manual_attendance", {
    _student: s3.id,
    _status: "excused",
    _reason: "x",
  });
  check("counselor cannot edit attendance", !!coManual.error);
  const board = (await vp.c.rpc("attendance_board", { _school: A, _date: today() })).data;
  check("board counts", board?.late >= 1 && board?.present >= 1, board);
  const polX = await owner2.c.rpc("attendance_policy", {
    _school: A,
    _date: today(),
  });
  check("school policy not readable directly by other signed-in users", !!polX.error);
  const gBoard = (await gu.c.rpc("attendance_board", { _school: A, _date: today() })).data;
  check("guardian has no board", gBoard === null);
} catch (e) {
  bad++;
  console.log("FAIL exception", e);
} finally {
  for (const o of orgs) await tr.purgeOrg(o);
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
}
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
