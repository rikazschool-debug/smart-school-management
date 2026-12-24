import "./lib/user-pool.ts";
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
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY,
  SR = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const admin = createClient(process.env.SUPABASE_URL!, SR, {
  auth: { persistSession: false },
});
const run = Date.now();
const pw = "Test-" + crypto.randomUUID();
let ok = 0,
  bad = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) {
    ok++;
  } else {
    bad++;
  }
  console.log(cond ? "PASS" : "FAIL", name, cond ? "" : JSON.stringify(extra));
};
async function user(tag: string) {
  const email = `e2e-${tag}-${run}@rikaz.test`;
  const { error } = await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: tag },
  });
  if (error) throw error;
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  tr?.addUser(s.data.user!.id);
  return { c, email, id: s.data.user!.id };
}
import { TestRun } from "./lib/test-run";
const tr = new TestRun(admin, "rls-e2e");
const owner = await user("owner"),
  teacherU = await user("teacher"),
  guardU = await user("guardian"),
  studU = await user("student"),
  outsider = await user("outsider");
for (const u of [owner, teacherU, guardU, studU, outsider]) tr.addUser(u.id);

// 1. org/school/year/section/subject
const { data: orgId, error: oe } = await owner.c.rpc("create_organization", {
  _org_name: "مجموعة اختبار",
  _school_name: "مدرسة أ",
});
check("create org", !oe, oe);
const { data: sch } = await owner.c.from("schools").select("id").eq("org_id", orgId).single();
const S = sch!.id;
tr.addSchool(S);
const ins = async (t: string, v: unknown) => {
  const r = await owner.c
    .from(t)
    .insert({ ...v, school_id: S })
    .select(t === "teachers" ? "id, school_id, user_id, full_name, email, phone, status" : "*")
    .single();
  if (r.error) console.log(t, r.error);
  return r.data;
};
// Dates derive from the run's Riyadh "today" so tests never age out (past/present/future boundaries stay covered).
const riyToday = () => new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Riyadh" }));
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const TODAY = riyToday();
const SUNDAY = plus(TODAY, (7 - TODAY.getDay()) % 7); // next Sunday on/after today
const year = await ins("academic_years", {
  name: "1447",
  start_date: iso(plus(TODAY, -60)),
  end_date: iso(plus(TODAY, 220)),
  is_current: true,
});
const stage = await ins("stages", { name: "المتوسطة" });
const grade = await ins("grades", { name: "أول", stage_id: stage.id });
const allocation = await owner.c.rpc(
  "school_year_grades_set" as never,
  { _school: S, _year: year.id, _grades: [grade.id] } as never,
);
if (allocation.error) throw new Error("Synthetic year grade allocation failed");
const term = await ins("terms", {
  name: "الفصل الدراسي الأول",
  year_id: year.id,
  start_date: iso(plus(TODAY, -60)),
  end_date: iso(plus(TODAY, 80)),
});
const sec = await ins("sections", {
  name: "أ",
  grade_id: grade.id,
  year_id: year.id,
  term_id: term?.id,
  capacity: 1,
});
const dept = await ins("departments", { name: "الرياضيات" });
const subj = await ins("subjects", { name: "رياضيات", department_id: dept.id });
check("academic setup", !!(year && sec && subj));

// 2. teacher + assignment approval
const teacher = await ins("teachers", {
  full_name: "أ. خالد",
  email: teacherU.email,
});
await owner.c.rpc("invite_member", {
  _email: teacherU.email,
  _school: S,
  _role: "teacher",
});
const tm0 = await teacherU.c.from("memberships").select("id").eq("school_id", S);
check("invite alone grants no membership", tm0.data?.length === 0, tm0);
await teacherU.c.rpc("accept_my_invitations"); // links user_id
const course = await ins("courses", {
  year_id: year.id,
  subject_id: subj.id,
  section_id: sec.id,
});
const asg = await ins("teacher_assignments", {
  course_id: course.id,
  teacher_id: teacher.id,
});
const d1 = await owner.c.rpc("decide_assignment", {
  _id: asg.id,
  _approve: true,
});
check("approve assignment", !d1.error, d1.error);
const d2 = await owner.c.rpc("decide_assignment", {
  _id: asg.id,
  _approve: true,
});
check("re-approve rejected (no duplicate)", !!d2.error);
const { count: roomCount } = await admin
  .from("classrooms")
  .select("id", { count: "exact", head: true })
  .eq("course_id", course.id);
check("exactly one classroom", roomCount === 1, roomCount);

// 3. student/guardian/link/enroll
const stu = await ins("students", { full_name: "سارة", email: studU.email });
const stu2 = await ins("students", { full_name: "ريم" });
const g = await ins("guardians", {
  full_name: "أبو سارة",
  email: guardU.email,
});
await owner.c.rpc("invite_member", {
  _email: guardU.email,
  _school: S,
  _role: "guardian",
});
await owner.c.rpc("invite_member", {
  _email: studU.email,
  _school: S,
  _role: "student",
});
await guardU.c.rpc("accept_my_invitations");
await studU.c.rpc("accept_my_invitations");
const link = await ins("student_guardians", {
  student_id: stu.id,
  guardian_id: g.id,
  relationship: "father",
});
const gBefore = await guardU.c.from("students").select("id").eq("id", stu.id);
check("guardian cannot see before verification", gBefore.data?.length === 0, gBefore);
await owner.c.rpc("verify_guardian_link", { _id: link.id });
const e1 = await owner.c.from("enrollments").insert({
  student_id: stu.id,
  section_id: sec.id,
  year_id: year.id,
  school_id: S,
});
check("enroll student", !e1.error, e1.error);
const e2 = await owner.c.from("enrollments").insert({
  student_id: stu2.id,
  section_id: sec.id,
  year_id: year.id,
  school_id: S,
});
check("capacity enforced", !!e2.error && e2.error.message.includes("سعة"), e2.error);
const e3 = await owner.c.from("enrollments").insert({
  student_id: stu.id,
  section_id: sec.id,
  year_id: year.id,
  school_id: S,
});
check("no double active enrollment", !!e3.error);

// 4. visibility across dashboards
const tv = await teacherU.c.from("students").select("id, full_name");
check(
  "teacher sees own section student only",
  tv.data?.length === 1 && tv.data[0].id === stu.id,
  tv,
);
const ta = await teacherU.c.from("teacher_assignments").select("id, status");
check("teacher sees assignment", ta.data?.length === 1, ta);
const gv = await guardU.c.from("students").select("id");
check("guardian sees child", gv.data?.length === 1, gv);
const sv = await studU.c.from("students").select("id");
check("student sees self only", sv.data?.length === 1 && sv.data[0].id === stu.id, sv);
const room = await admin.from("classrooms").select("id").eq("course_id", course.id).single();
const mem = await teacherU.c.rpc("classroom_members", {
  _classroom: room.data!.id,
});
check("classroom members = teacher + student", mem.data?.length === 2, mem);
const sroom = await studU.c.from("classrooms").select("id");
check("student sees classroom", sroom.data?.length === 1, sroom);

// 6. outsider denial
const o1 = await outsider.c.from("students").select("id");
const o2 = await outsider.c.from("schools").select("id");
check("outsider sees no students/schools", o1.data?.length === 0 && o2.data?.length === 0, [
  o1,
  o2,
]);
const o3 = await outsider.c.from("students").insert({ school_id: S, full_name: "x" });
check("outsider cannot insert student", !!o3.error);
const om = await outsider.c.rpc("classroom_members", {
  _classroom: room.data!.id,
});
check("outsider cannot list classroom", !!om.error);

// 7. self escalation
const m1 = await outsider.c.from("memberships").insert({
  user_id: outsider.id,
  org_id: orgId,
  school_id: S,
  role: "principal",
});
check("cannot self-insert membership", !!m1.error);
const m2 = await outsider.c.rpc("invite_member", {
  _email: outsider.email,
  _school: S,
  _role: "principal",
});
check("cannot self-invite", !!m2.error);
const m3 = await teacherU.c.rpc("invite_member", {
  _email: teacherU.email,
  _school: S,
  _role: "principal",
});
check("teacher cannot escalate", !!m3.error);
const m4 = await outsider.c.from("platform_admins").insert({ user_id: outsider.id });
check("cannot become platform admin", !!m4.error);
const m5 = await teacherU.c
  .from("memberships")
  .update({ role: "principal" })
  .eq("user_id", teacherU.id)
  .select();
check("teacher cannot change own role", !m5.data?.length, m5);

// 8. invitations: token, wrong email, unverified, revoked, expired, reuse
const tokOf = async (id: string) =>
  (await owner.c.from("invitations").select("token").eq("id", id).single()).data!.token;
const i1 = await owner.c.rpc("invite_member", {
  _email: `inv-a-${run}@rikaz.test`,
  _school: S,
  _role: "teacher",
});
const t1 = await tokOf(i1.data);
const a1 = await outsider.c.rpc("accept_invitation", { _token: t1 });
check(
  "reject invite for another email",
  !!a1.error && a1.error.message.includes("بريد آخر"),
  a1.error,
);
const i2 = await owner.c.rpc("invite_member", {
  _email: outsider.email,
  _school: S,
  _role: "counselor",
});
const t2 = await tokOf(i2.data);
await owner.c.rpc("revoke_invitation", { _id: i2.data });
const a2 = await outsider.c.rpc("accept_invitation", { _token: t2 });
check("reject revoked invite", !!a2.error && a2.error.message.includes("ملغاة"), a2.error);
const r2 = await owner.c.rpc("resend_invitation", { _id: i2.data });
const a2old = await outsider.c.rpc("accept_invitation", { _token: t2 });
check("old token dead after resend", !!a2old.error, a2old.error);
await admin
  .from("invitations")
  .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
  .eq("id", i2.data);
const a3 = await outsider.c.rpc("accept_invitation", { _token: r2.data });
check("reject expired invite", !!a3.error && a3.error.message.includes("انتهت"), a3.error);
const auto = await outsider.c.rpc("accept_my_invitations");
check("expired not auto-accepted", auto.data === 0, auto);
await owner.c.rpc("resend_invitation", { _id: i2.data });
const t4 = await tokOf(i2.data);
const a4 = await outsider.c.rpc("accept_invitation", { _token: t4 });
check("accept valid invite", !a4.error, a4.error);
const om2 = await outsider.c.from("memberships").select("role").eq("school_id", S);
check(
  "membership role comes from invite",
  om2.data?.length === 1 && om2.data[0].role === "counselor",
  om2,
);
const a5 = await outsider.c.rpc("accept_invitation", { _token: t4 });
check("invite cannot be reused", !!a5.error, a5.error);
const ue = `e2e-unconf-${run}@rikaz.test`;
const cu = await admin.auth.admin.createUser({
  email: ue,
  password: pw,
  email_confirm: false,
});
const i6 = await owner.c.rpc("invite_member", {
  _email: ue,
  _school: S,
  _role: "teacher",
});
const pre = await owner.c.rpc("invitation_preview", {
  _token: await tokOf(i6.data),
});
check(
  "preview hides full email",
  !!pre.data?.[0]?.email_hint && !pre.data[0].email_hint.includes(ue),
  pre,
);
const mu = await admin.from("memberships").select("id").eq("user_id", cu.data.user!.id);
check("unconfirmed email gets no membership on invite", mu.data?.length === 0, mu);
const rv = await teacherU.c.rpc("revoke_invitation", { _id: i6.data });
check("teacher cannot revoke invites", !!rv.error);
await admin.auth.admin.deleteUser(cu.data.user!.id);
const ce = await outsider.c.rpc("check_enrollment");
check("trigger fn not callable", !!ce.error);

// 9. timetable: draft visibility, conflicts, publish, revision, substitution
const D = iso(SUNDAY); // Sunday, never before today
const D2 = iso(plus(SUNDAY, 7));
await ins("school_day_settings", { study_days: [0, 1, 2, 3, 4] });
const p1 = await ins("periods", {
  sort_order: 1,
  name: "الحصة الأولى",
  start_time: "07:00",
  end_time: "07:45",
});
const p2 = await ins("periods", {
  sort_order: 2,
  name: "الحصة الثانية",
  start_time: "07:50",
  end_time: "08:35",
});
const brk = await ins("periods", {
  sort_order: 3,
  name: "الفسحة",
  start_time: "08:35",
  end_time: "09:00",
  kind: "break",
});
const room1 = await ins("rooms", { name: "قاعة 1" });
const tch2 = await ins("teachers", { full_name: "أ. سالم" });
const subj2 = await ins("subjects", { name: "علوم" });
const course2 = await ins("courses", {
  year_id: year.id,
  subject_id: subj2.id,
  section_id: sec.id,
});
const asg2 = await ins("teacher_assignments", {
  course_id: course2.id,
  teacher_id: tch2.id,
});
await owner.c.rpc("decide_assignment", { _id: asg2.id, _approve: true });
const sec2 = await ins("sections", {
  name: "ب",
  grade_id: grade.id,
  year_id: year.id,
  term_id: term?.id,
  capacity: 30,
});
const course3 = await ins("courses", {
  year_id: year.id,
  subject_id: subj.id,
  section_id: sec2.id,
});
const asg3 = await ins("teacher_assignments", {
  course_id: course3.id,
  teacher_id: teacher.id,
});
await owner.c.rpc("decide_assignment", { _id: asg3.id, _approve: true });
const tt = await ins("timetables", {
  year_id: year.id,
  name: "الجدول الأساسي",
});
const slot = (v: unknown) =>
  owner.c
    .from("timetable_slots")
    .insert({ timetable_id: tt.id, school_id: S, ...v })
    .select()
    .single();
const sA = await slot({
  day: 0,
  period_id: p1.id,
  course_id: course.id,
  teacher_id: teacher.id,
  room_id: room1.id,
});
check("add slot", !sA.error, sA.error);
const cT = await slot({
  day: 0,
  period_id: p1.id,
  course_id: course3.id,
  teacher_id: teacher.id,
});
check("teacher conflict rejected", !!cT.error && cT.error.message.includes("المعلم"), cT.error);
const cS = await slot({
  day: 0,
  period_id: p1.id,
  course_id: course2.id,
  teacher_id: tch2.id,
});
check("section conflict rejected", !!cS.error && cS.error.message.includes("الشعبة"), cS.error);
const cR = await slot({
  day: 0,
  period_id: p1.id,
  course_id: course3.id,
  teacher_id: tch2.id,
  room_id: room1.id,
});
check(
  "teacher not assigned rejected",
  !!cR.error && cR.error.message.includes("غير مكلف"),
  cR.error,
);
const t3 = await ins("teachers", { full_name: "أ. ماجد" });
const sec3 = await ins("sections", {
  name: "ج",
  grade_id: grade.id,
  year_id: year.id,
  term_id: term?.id,
  capacity: 30,
});
const course4 = await ins("courses", {
  year_id: year.id,
  subject_id: subj.id,
  section_id: sec3.id,
});
const asg4 = await ins("teacher_assignments", {
  course_id: course4.id,
  teacher_id: t3.id,
});
await owner.c.rpc("decide_assignment", { _id: asg4.id, _approve: true });
const { count: rooms2 } = await admin
  .from("classrooms")
  .select("id", { count: "exact", head: true })
  .eq("school_id", S);
const cR2 = await slot({
  day: 0,
  period_id: p1.id,
  course_id: course4.id,
  teacher_id: t3.id,
  room_id: room1.id,
});
check("room conflict rejected", !!cR2.error && cR2.error.message.includes("القاعة"), cR2.error);
const cB = await slot({
  day: 0,
  period_id: brk.id,
  course_id: course.id,
  teacher_id: teacher.id,
});
check("break period rejected", !!cB.error);
const cF = await slot({
  day: 5,
  period_id: p2.id,
  course_id: course.id,
  teacher_id: teacher.id,
});
check("non-study day rejected", !!cF.error);
await slot({
  day: 0,
  period_id: p2.id,
  course_id: course2.id,
  teacher_id: tch2.id,
});
await slot({
  day: 0,
  period_id: p2.id,
  course_id: course3.id,
  teacher_id: teacher.id,
});
const dT = await teacherU.c.from("timetable_slots").select("id");
const dS = await studU.c.from("timetable_slots").select("id");
check("draft hidden from teacher & student", dT.data?.length === 0 && dS.data?.length === 0, [
  dT,
  dS,
]);
// publishing requires every course's weekly count to be met: align this minimal fixture's requirements with what it places
for (const [cid, n] of [
  [course.id, 1],
  [course2.id, 1],
  [course3.id, 1],
  [course4.id, 0],
] as const)
  await admin.from("courses").update({ weekly_periods: n }).eq("id", cid);
const pub = await owner.c.rpc("publish_timetable", {
  _id: tt.id,
  _effective_from: D,
});
check("publish v1", pub.data === 1, pub);
const pubAgain = await owner.c.rpc("publish_timetable", {
  _id: tt.id,
  _effective_from: D,
});
check("double publish rejected", !!pubAgain.error);
const vT = await teacherU.c.from("timetable_slots").select("id, section_id");
check("teacher sees own published slots", vT.data?.length === 2, vT);
const vS = await studU.c.from("timetable_slots").select("id");
check("student sees section slots only", vS.data?.length === 2, vS);
const vG = await guardU.c.from("timetable_slots").select("id");
check("guardian sees child section slots", vG.data?.length === 2, vG);
const editPub = await owner.c
  .from("timetable_slots")
  .update({ room_id: null })
  .eq("id", sA.data!.id)
  .select();
check("published slot locked", !!editPub.error || !editPub.data?.length, editPub);
const flip = await owner.c
  .from("timetables")
  .update({ status: "published" })
  .eq("id", tt.id)
  .select();
check("cannot publish by direct update", !flip.data?.length, flip);
const r1 = await owner.c.rpc("start_timetable_revision", { _id: tt.id });
const rv2 = await owner.c.rpc("start_timetable_revision", { _id: tt.id });
check("revision draft idempotent", !!r1.data && r1.data === rv2.data, [r1, rv2]);
await owner.c
  .from("timetable_slots")
  .update({ period_id: p2.id, day: 1 })
  .eq("timetable_id", r1.data)
  .eq("course_id", course.id);
const stale = await ins("timetables", {
  year_id: year.id,
  name: "مسودة قديمة",
});
const stalePub = await owner.c.rpc("publish_timetable", {
  _id: stale.id,
  _effective_from: D,
});
check("unbased draft cannot overwrite published", !!stalePub.error, stalePub.error);
const pub2 = await owner.c.rpc("publish_timetable", {
  _id: r1.data,
  _effective_from: D2,
});
check("publish v2", pub2.data === 2, pub2);
const v1slots = await owner.c.from("timetable_slots").select("id").eq("timetable_id", tt.id);
check("v1 preserved", v1slots.data?.length === 3, v1slots);
const { count: rooms3 } = await admin
  .from("classrooms")
  .select("id", { count: "exact", head: true })
  .eq("school_id", S);
check("no new classroom from timetable edits", rooms3 === rooms2, [rooms2, rooms3]);
// one active approved timetable per branch (tt_activate): publishing alone does not make a version current
const cur0 = await owner.c.rpc("current_timetable", { _school: S, _date: D });
check("published but not activated is not current", cur0.data === null, cur0);
const act1 = await owner.c.rpc("tt_activate", { _id: tt.id });
const cur1 = await owner.c.rpc("current_timetable", { _school: S, _date: D });
const cur2 = await owner.c.rpc("current_timetable", { _school: S, _date: D2 });
check(
  "the single activated version is current on every date",
  !act1.error && cur1.data === tt.id && cur2.data === tt.id,
  [act1.error, cur1, cur2],
);
// substitution on Nov 1 (v1)
const ab = await owner.c.rpc("record_absence", {
  _teacher: teacher.id,
  _date: D,
  _note: "ظرف",
});
const ab2 = await owner.c.rpc("record_absence", {
  _teacher: teacher.id,
  _date: D,
});
check("absence idempotent", ab.data === ab2.data, [ab, ab2]);
const aff = await owner.c.rpc("affected_slots", { _absence: ab.data });
check("affected slots = 2", aff.data?.length === 2, aff);
const firstSlot = aff.data!.find((x) => x.period_id === p1.id).slot_id;
const avail = await owner.c.rpc("available_substitutes", {
  _slot: firstSlot,
  _date: D,
});
check(
  "tch2 available p1",
  avail.data?.some((x) => x.teacher_id === tch2.id),
  avail,
);
const secondSlot = aff.data!.find((x) => x.period_id === p2.id).slot_id;
const busy = await owner.c.rpc("assign_substitute", {
  _absence: ab.data,
  _slot: secondSlot,
  _substitute: tch2.id,
});
check("busy substitute rejected", !!busy.error, busy.error);
const sub1 = await owner.c.rpc("assign_substitute", {
  _absence: ab.data,
  _slot: firstSlot,
  _substitute: tch2.id,
  _reason: "تغطية",
});
const sub1b = await owner.c.rpc("assign_substitute", {
  _absence: ab.data,
  _slot: firstSlot,
  _substitute: tch2.id,
});
check("assign substitute idempotent", !sub1.error && sub1.data === sub1b.data, [sub1, sub1b]);
const nS = await studU.c.from("notifications").select("dedupe_key").like("dedupe_key", "sub:%");
check("student notified once", nS.data?.length === 1, nS);
const baseSame = await owner.c
  .from("timetable_slots")
  .select("teacher_id")
  .eq("id", firstSlot)
  .single();
check("base timetable unchanged", baseSame.data?.teacher_id === teacher.id, baseSame);
const tSub = await teacherU.c.rpc("assign_substitute", {
  _absence: ab.data,
  _slot: secondSlot,
  _substitute: t3.id,
});
check("teacher cannot assign substitutes", !!tSub.error);
const can1 = await owner.c.rpc("cancel_substitution", {
  _id: sub1.data,
  _reason: "",
});
check("cancel needs reason", !!can1.error);
await owner.c.rpc("cancel_substitution", {
  _id: sub1.data,
  _reason: "عاد المعلم",
});
await owner.c.rpc("cancel_substitution", {
  _id: sub1.data,
  _reason: "عاد المعلم",
});
const nC = await studU.c.from("notifications").select("id").like("dedupe_key", "sub:%:off");
check("cancel notified once", nC.data?.length === 1, nC);
const nT1 = await teacherU.c.from("notifications").select("dedupe_key").like("dedupe_key", "tt:%");
check("teacher notified once when v1 became active", nT1.data?.length === 1, nT1);
const act2 = await owner.c.rpc("tt_activate", { _id: r1.data });
await owner.c.rpc("tt_activate", { _id: r1.data });
const cur3 = await owner.c.rpc("current_timetable", { _school: S, _date: D2 });
const nT = await teacherU.c.from("notifications").select("dedupe_key").like("dedupe_key", "tt:%");
check(
  "activating v2 switches the current version and notifies once more (2)",
  !act2.error && cur3.data === r1.data && nT.data?.length === 2,
  [act2.error, cur3.data, nT],
);
const otherN = await studU.c.from("notifications").select("user_id");
check(
  "notifications are own only",
  otherN.data?.every((n) => n.user_id === studU.id),
  otherN,
);
const oT = await outsider.c.from("timetable_slots").select("id");
check("other-role member without link sees no slots", oT.data?.length === 0, oT);

// 10. posts, comments, files
const post = await teacherU.c
  .from("classroom_posts")
  .insert({
    classroom_id: room.data!.id,
    title: "مرحبًا",
    body: "أهلًا",
    school_id: S,
  })
  .select()
  .single();
check("teacher creates draft post", !post.error, post.error);
const sp0 = await studU.c.from("classroom_posts").select("id");
check("student cannot see draft", sp0.data?.length === 0, sp0);
await teacherU.c.from("classroom_posts").update({ status: "published" }).eq("id", post.data!.id);
await teacherU.c
  .from("classroom_posts")
  .update({ status: "published", title: "مرحبًا بكم" })
  .eq("id", post.data!.id);
const sp1 = await studU.c.from("classroom_posts").select("id");
check("student sees published", sp1.data?.length === 1, sp1);
const gp = await guardU.c.from("classroom_posts").select("id");
check("guardian doesn't see student-only post", gp.data?.length === 0, gp);
const np = await studU.c.from("notifications").select("id").like("dedupe_key", "post:%");
check("post notified once", np.data?.length === 1, np);
const sc = await studU.c
  .from("post_comments")
  .insert({ post_id: post.data!.id, body: "شكرًا", school_id: S })
  .select()
  .single();
check("student comments", !sc.error, sc.error);
const nCm = await teacherU.c.from("notifications").select("id").like("dedupe_key", "cmt:%");
check("author notified of comment", nCm.data?.length === 1, nCm);
await teacherU.c
  .from("classroom_posts")
  .update({ audience: "students_guardians" })
  .eq("id", post.data!.id);
const gp2 = await guardU.c.from("classroom_posts").select("id");
const gc = await guardU.c.from("post_comments").select("id");
check(
  "guardian sees family post but not discussion",
  gp2.data?.length === 1 && gc.data?.length === 0,
  [gp2, gc],
);
const gcI = await guardU.c
  .from("post_comments")
  .insert({ post_id: post.data!.id, body: "x", school_id: S });
check("guardian cannot comment", !!gcI.error);
const badF = await teacherU.c.rpc("create_post_file", {
  _post: post.data!.id,
  _name: "x.exe",
  _mime: "application/x-msdownload",
  _size: 10,
});
check("disallowed type rejected", !!badF.error);
const big = await teacherU.c.rpc("create_post_file", {
  _post: post.data!.id,
  _name: "a.pdf",
  _mime: "application/pdf",
  _size: 50 * 1048576,
});
check("oversize rejected", !!big.error);
const fr = await teacherU.c.rpc("create_post_file", {
  _post: post.data!.id,
  _name: "ورقة.pdf",
  _mime: "application/pdf",
  _size: 9,
});
const fpath = fr.data?.[0]?.storage_path;
const up = await teacherU.c.storage
  .from("rikaz-files")
  .upload(fpath, new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
    contentType: "application/pdf",
  });
check("teacher uploads file", !up.error, up.error);
const sdl = await studU.c.storage.from("rikaz-files").download(fpath);
check("student downloads file", !sdl.error, sdl.error);
const odl = await outsider.c.storage.from("rikaz-files").download(fpath);
check("outsider blocked even with path", !!odl.error);
const osu = await outsider.c.storage.from("rikaz-files").createSignedUrl(fpath, 60);
check("outsider cannot sign url", !!osu.error);
const sneaky = await studU.c.storage.from("rikaz-files").upload(`${S}/sneaky`, new Blob(["x"]));
check("upload without record rejected", !!sneaky.error);
// supervisor scope: only assigned teachers and their classes
const supU = await user("supervisor");
await owner.c.rpc("invite_member", {
  _email: supU.email,
  _school: S,
  _role: "supervisor",
});
await supU.c.rpc("accept_my_invitations");
const supSee = async () => ({
  st: (await supU.c.from("students").select("id")).data?.length,
  po: (await supU.c.from("classroom_posts").select("id")).data?.length,
  sl: (await supU.c.from("timetable_slots").select("id")).data?.length,
  f: !(await supU.c.storage.from("rikaz-files").createSignedUrl(fpath, 60)).error,
});
const sup0 = await supSee();
check(
  "unassigned supervisor sees no students/posts/slots/files",
  sup0.st === 0 && sup0.po === 0 && sup0.sl === 0 && !sup0.f,
  sup0,
);
const supSelf = await supU.c.from("supervisor_teachers").insert({
  school_id: S,
  supervisor_user_id: supU.id,
  teacher_id: teacher.id,
});
check("supervisor cannot self-assign", !!supSelf.error);
const supLink = await ins("supervisor_teachers", {
  supervisor_user_id: supU.id,
  teacher_id: teacher.id,
});
const sup1 = await supSee();
check(
  "assigned supervisor sees that teacher's class, students, slots, files",
  sup1.st === 1 && sup1.po === 1 && (sup1.sl ?? 0) > 0 && sup1.f,
  sup1,
);
const supC = await supU.c
  .from("post_comments")
  .insert({ post_id: post.data!.id, body: "x", school_id: S });
check("supervisor cannot comment on class posts", !!supC.error);
await admin.from("supervisor_teachers").delete().eq("id", supLink.id);
const sup2 = await supSee();
check(
  "unassigned again -> access gone",
  sup2.st === 0 && sup2.po === 0 && sup2.sl === 0 && !sup2.f,
  sup2,
);
// transfer: move student out -> loses access
await admin
  .from("enrollments")
  .update({ status: "ended", end_date: iso(plus(TODAY, -1)) })
  .eq("student_id", stu.id);
const sp2 = await studU.c.from("classroom_posts").select("id");
const sdl2 = await studU.c.storage.from("rikaz-files").createSignedUrl(fpath, 60); // the app opens files only via signed URLs
const vS2 = await studU.c.from("timetable_slots").select("id");
check(
  "transferred student loses posts/files/schedule",
  sp2.data?.length === 0 && !!sdl2.error && vS2.data?.length === 0,
  [sp2, sdl2.error, vS2],
);
await admin.from("enrollments").update({ status: "active" }).eq("student_id", stu.id);
// teacher change: end assignment -> post kept, teacher loses edit
await owner.c.rpc("end_assignment", { _id: asg.id });
const te = await teacherU.c
  .from("classroom_posts")
  .update({ title: "تعديل" })
  .eq("id", post.data!.id)
  .select();
check("ended teacher cannot edit", !te.data?.length, te);
const kept = await owner.c
  .from("classroom_posts")
  .select("author_user_id")
  .eq("id", post.data!.id)
  .single();
check("post kept & attributed", kept.data?.author_user_id === teacherU.id, kept);
await admin.storage.from("rikaz-files").remove([fpath]);

console.log(`\n${ok} passed, ${bad} failed`);
// cleanup test users' data
await tr.deleteNotifications();
for (const t of [
  "files",
  "post_comments",
  "classroom_posts",
  "substitutions",
  "teacher_absences",
  "timetable_slots",
  "timetables",
  "teacher_unavailability",
  "supervisor_teachers",
  "rooms",
  "periods",
  "school_day_settings",
  "file_policies",
])
  await admin.from(t).delete().eq("school_id", S);
await admin.from("classrooms").delete().eq("school_id", S);
for (const t of [
  "enrollments",
  "student_guardians",
  "teacher_assignments",
  "courses",
  "students",
  "guardians",
  "teachers",
  "subjects",
  "departments",
  "sections",
  "grades",
  "stages",
  "terms",
  "academic_years",
])
  await admin.from(t).delete().eq("school_id", S);
await admin.from("invitations").delete().eq("org_id", orgId);
await admin.from("memberships").delete().eq("org_id", orgId);
await admin.from("schools").delete().eq("org_id", orgId);
await admin.from("organizations").delete().eq("id", orgId);
await tr.purgeOrg(orgId);
for (const u of [owner, teacherU, guardU, studU, outsider, supU])
  await admin.auth.admin.deleteUser(u.id);
