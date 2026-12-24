import "./lib/user-pool.ts";
// SUPERSEDED for writes: term gradebooks are a read-only archive (all gb_* writes revoked). Archive behaviour (read scope, write/approve/publish/reopen denial, student/guardian denial, data unchanged) is tested in scripts/hw-closure-e2e.ts (HC4). Keep this file only as a reference for reading legacy data.
// Grades / assessment / results lifecycle and permissions on isolated data only.
// Run: NODE_PATH=node_modules bun scripts/grades-e2e.ts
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
const tr = new TestRun(admin, "grades");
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
  const email = `gbe-${tag}-${run}@rikaz.test`;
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
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const day = (off: number) =>
  new Date(Date.now() + 3 * 3600e3 + off * 86400e3).toISOString().slice(0, 10);
const orgs: string[] = [];
try {
  const owner = await user("owner"),
    pr = await user("principal"),
    dh = await user("depthead"),
    dh2 = await user("depthead2"),
    te = await user("teacher"),
    te2 = await user("teacher2"),
    sup = await user("supervisor"),
    co = await user("counselor"),
    gu = await user("guardian"),
    gu2 = await user("guardian2"),
    stu = await user("student"),
    owner2 = await user("owner2");
  const org = (
    await owner.c.rpc("create_organization", {
      _org_name: "مؤسسة الدرجات",
      _school_name: "فرع د",
    })
  ).data;
  orgs.push(org);
  const A = (await owner.c.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  const org2 = (
    await owner2.c.rpc("create_organization", {
      _org_name: "مؤسسة أخرى",
      _school_name: "فرع ي",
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
  const term = await ins(owner.c, A, "terms", {
    name: "الأول",
    year_id: year.id,
  });
  const stage = await ins(owner.c, A, "stages", { name: "متوسط" });
  const grade = await ins(owner.c, A, "grades", {
    name: "الأول",
    stage_id: stage.id,
  });
  const secA = await ins(owner.c, A, "sections", {
    name: "أ",
    grade_id: grade.id,
    year_id: year.id,
    capacity: 30,
  });
  const mkStudent = async (n: string) => {
    const s = await ins(owner.c, A, "students", {
      full_name: n,
      gender: "male",
    });
    await ins(owner.c, A, "enrollments", {
      student_id: s.id,
      section_id: secA.id,
      year_id: year.id,
    });
    return s;
  };
  const s1 = await mkStudent("أحمد"),
    s2 = await mkStudent("بدر"),
    s3 = await mkStudent("تركي");
  const depMath = await ins(owner.c, A, "departments", { name: "الرياضيات" });
  const depSci = await ins(owner.c, A, "departments", { name: "العلوم" });
  const math = await ins(owner.c, A, "subjects", {
    name: "رياضيات",
    department_id: depMath.id,
  });
  const sci = await ins(owner.c, A, "subjects", {
    name: "علوم",
    department_id: depSci.id,
  });
  const cMath = await ins(owner.c, A, "courses", {
    year_id: year.id,
    term_id: term.id,
    subject_id: math.id,
    section_id: secA.id,
  });
  const cSci = await ins(owner.c, A, "courses", {
    year_id: year.id,
    term_id: term.id,
    subject_id: sci.id,
    section_id: secA.id,
  });
  for (const [u, role, dep] of [
    [pr, "principal", null],
    [dh, "dept_head", depMath.id],
    [dh2, "dept_head", depSci.id],
    [te, "teacher", null],
    [te2, "teacher", null],
    [sup, "supervisor", null],
    [co, "counselor", null],
    [gu, "guardian", null],
    [gu2, "guardian", null],
    [stu, "student", null],
  ] as const) {
    const r = await owner.c.rpc("invite_member", {
      _email: u.email,
      _school: A,
      _role: role,
      _department: dep,
    });
    if (r.error) throw new Error("invite " + r.error.message);
    await u.c.rpc("accept_my_invitations");
  }
  await admin.from("students").update({ user_id: stu.id }).eq("id", s1.id);
  const g1 = await ins(owner.c, A, "guardians", {
    full_name: "أبو أحمد",
    email: gu.email,
    user_id: gu.id,
  });
  await admin.from("student_guardians").insert({
    school_id: A,
    student_id: s1.id,
    guardian_id: g1.id,
    relationship: "أب",
    can_follow: true,
    verified: true,
  });
  const g2 = await ins(owner.c, A, "guardians", {
    full_name: "أبو بدر",
    email: gu2.email,
    user_id: gu2.id,
  });
  await admin.from("student_guardians").insert({
    school_id: A,
    student_id: s2.id,
    guardian_id: g2.id,
    relationship: "أب",
    can_follow: true,
    verified: false,
  });
  const tRow = await ins(owner.c, A, "teachers", {
    full_name: "معلم الرياضيات",
    email: te.email,
    department_id: depMath.id,
  });
  await admin.from("teachers").update({ user_id: te.id }).eq("id", tRow.id);
  const asg = await ins(owner.c, A, "teacher_assignments", {
    course_id: cMath.id,
    teacher_id: tRow.id,
    start_date: day(-30),
  });
  await owner.c.rpc("decide_assignment", { _id: asg.id, _approve: true });
  const t2Row = await ins(owner.c, A, "teachers", {
    full_name: "معلم العلوم",
    email: te2.email,
    department_id: depSci.id,
  });
  await admin.from("teachers").update({ user_id: te2.id }).eq("id", t2Row.id);
  const asg2 = await ins(owner.c, A, "teacher_assignments", {
    course_id: cSci.id,
    teacher_id: t2Row.id,
    start_date: day(-30),
    end_date: day(-1),
  });
  await owner.c.rpc("decide_assignment", { _id: asg2.id, _approve: true });

  // ---- 1. plans: valid vs inconsistent weights; only principal sets up ----
  const bad1 = await pr.c.rpc("gb_save_plan", {
    _id: null,
    _d: {
      school_id: A,
      year_id: year.id,
      name: "خطة ناقصة",
      total: 100,
      items: [
        { name: "أعمال", max_score: 50, weight: 30 },
        { name: "اختبار", max_score: 100, weight: 60 },
      ],
    },
  });
  const badAp = await pr.c.rpc("gb_approve_plan", { _id: bad1.data });
  check(
    "plan with weights ≠ total cannot be approved",
    !!badAp.error && /مجموع الأوزان/.test(badAp.error.message),
    badAp.error?.message,
  );
  const teP = await te.c.rpc("gb_save_plan", {
    _id: null,
    _d: { school_id: A, year_id: year.id, name: "x", items: [] },
  });
  const owP = await owner.c.rpc("gb_save_plan", {
    _id: null,
    _d: { school_id: A, year_id: year.id, name: "x", items: [] },
  });
  check("teacher and owner cannot create plans", !!teP.error && !!owP.error);
  const zeroMax = await pr.c.rpc("gb_save_plan", {
    _id: null,
    _d: {
      school_id: A,
      year_id: year.id,
      name: "صفر",
      items: [{ name: "a", max_score: 0, weight: 100 }],
    },
  });
  check("max score must be > 0", !!zeroMax.error);
  const plan = await pr.c.rpc("gb_save_plan", {
    _id: null,
    _d: {
      school_id: A,
      year_id: year.id,
      name: "الخطة العامة",
      total: 100,
      decimals: 2,
      absent_policy: "zero",
      exempt_policy: "redistribute",
      items: [
        { name: "أعمال", max_score: 50, weight: 30, source: "homework" },
        { name: "اختبار", max_score: 100, weight: 70 },
      ],
    },
  });
  check("valid plan saved", !plan.error, plan.error?.message);
  const ap = await pr.c.rpc("gb_approve_plan", { _id: plan.data });
  check("valid plan approved", !ap.error, ap.error?.message);
  const editAp = await pr.c.rpc("gb_save_plan", {
    _id: plan.data,
    _d: { name: "تعديل صامت" },
  });
  check(
    "approved plan cannot be edited silently",
    !!editAp.error && /إصدار/.test(editAp.error.message),
    editAp.error?.message,
  );
  const items = (
    await pr.c
      .from("grade_plan_items")
      .select("id, name")
      .eq("plan_id", plan.data)
      .order("sort_order")
  ).data!;
  const [iWork, iExam] = [items[0]!.id, items[1]!.id];

  // ---- 2. periods ----
  const badPer = await pr.c.rpc("gb_save_period", {
    _id: null,
    _d: {
      school_id: A,
      year_id: year.id,
      name: "خطأ",
      entry_start: day(5),
      entry_end: day(1),
    },
  });
  check("period end before start rejected", !!badPer.error);
  const per = await pr.c.rpc("gb_save_period", {
    _id: null,
    _d: {
      school_id: A,
      year_id: year.id,
      term_id: term.id,
      name: "الفترة الأولى",
      entry_start: day(-5),
      entry_end: day(10),
      publish_by: day(15),
    },
  });
  check("period saved by principal", !!per.data, per.error?.message);
  const P = per.data;

  // ---- 3. gradebook open: teacher with live assignment only ----
  const gbT2 = await te2.c.rpc("gb_open", { _course: cSci.id, _period: P });
  check("teacher with ended assignment cannot open gradebook", !!gbT2.error);
  const gbX = await te.c.rpc("gb_open", { _course: cSci.id, _period: P });
  check("teacher cannot open another teacher's course", !!gbX.error);
  const gbo = await te.c.rpc("gb_open", { _course: cMath.id, _period: P });
  check("teacher opens own course gradebook", !!gbo.data, gbo.error?.message);
  const G = gbo.data;
  const again = await te.c.rpc("gb_open", { _course: cMath.id, _period: P });
  check("opening twice returns the same gradebook", again.data === G);

  // ---- 4. entries: range, missing vs zero vs absent vs exempt ----
  const over = await te.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s1.id, item_id: iExam, status: "score", score: 101 }],
  });
  check("score above maximum rejected", !!over.error, over.error?.message);
  const neg = await te.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s1.id, item_id: iExam, status: "score", score: -1 }],
  });
  check("negative score rejected", !!neg.error);
  const prEnt = await pr.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s1.id, item_id: iExam, status: "score", score: 50 }],
  });
  const dhEnt = await dh.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s1.id, item_id: iExam, status: "score", score: 50 }],
  });
  check("principal and dept head cannot enter marks directly", !!prEnt.error && !!dhEnt.error);
  await te.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [
      { student_id: s1.id, item_id: iWork, status: "score", score: 40 },
      { student_id: s1.id, item_id: iExam, status: "score", score: 70 },
      { student_id: s2.id, item_id: iWork, status: "score", score: 0 },
      { student_id: s2.id, item_id: iExam, status: "absent" },
      { student_id: s3.id, item_id: iWork, status: "exempt" },
    ],
  });
  let sh = (await te.c.rpc("gb_sheet", { _gb: G })).data;
  const tot = (sid: string) => sh.students.find((s) => s.id === sid)?.total;
  check("weighted total 40/50×30 + 70/100×70 = 73", Number(tot(s1.id)) === 73, tot(s1.id));
  check("real zero + absent(zero policy) = 0, not null", Number(tot(s2.id)) === 0, tot(s2.id));
  check("missing exam keeps result incomplete (not zero)", tot(s3.id) === null, tot(s3.id));
  const sub1 = await te.c.rpc("gb_submit", { _gb: G });
  check(
    "submit blocked while cells are not entered",
    !!sub1.error && /غير مرصودة/.test(sub1.error.message),
    sub1.error?.message,
  );
  await te.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s3.id, item_id: iExam, status: "score", score: 80 }],
  });
  sh = (await te.c.rpc("gb_sheet", { _gb: G })).data;
  check(
    "exempt item redistributes declared weight: 80/100×70 ×100/70 = 80",
    Number(tot(s3.id)) === 80,
    tot(s3.id),
  );

  // ---- 5. homework link (published grades only) ----
  const hw = await admin
    .from("homework")
    .insert({
      school_id: A,
      course_id: cMath.id,
      section_id: secA.id,
      year_id: year.id,
      title: "واجب 1",
      due_at: new Date().toISOString(),
      max_score: 10,
      status: "published",
      created_by: te.id,
    })
    .select()
    .single();
  if (hw.error) throw new Error("hw " + hw.error.message);
  for (const [s, sc, pub] of [
    [s1, 8, true],
    [s2, 5, false],
  ] as const) {
    const sb = await admin
      .from("homework_submissions")
      .insert({
        homework_id: hw.data.id,
        student_id: s.id,
        school_id: A,
        status: "submitted",
      })
      .select()
      .single();
    const gr = await admin.from("homework_grades").insert({
      submission_id: sb.data!.id,
      homework_id: hw.data.id,
      student_id: s.id,
      attempt_no: 1,
      score: sc,
      rubric_version: 1,
      graded_by: te.id,
      status: pub ? "published" : "graded",
      published_at: pub ? new Date().toISOString() : null,
    });
    if (gr.error) throw new Error("hwg " + gr.error.message);
  }
  const manualLink = await te.c.rpc("gb_pull_homework", {
    _gb: G,
    _item: iExam,
    _homework: [hw.data.id],
  });
  check("homework link refused on a manual item", !!manualLink.error);
  const link = await te.c.rpc("gb_pull_homework", {
    _gb: G,
    _item: iWork,
    _homework: [hw.data.id],
  });
  check("homework link uses only published grades (1 student)", link.data === 1, link);
  const e1 = (
    await te.c
      .from("gradebook_entries")
      .select("score, source")
      .eq("gradebook_id", G)
      .eq("student_id", s1.id)
      .eq("item_id", iWork)
      .single()
  ).data;
  const e2 = (
    await te.c
      .from("gradebook_entries")
      .select("score, source")
      .eq("gradebook_id", G)
      .eq("student_id", s2.id)
      .eq("item_id", iWork)
      .single()
  ).data;
  check(
    "linked 8/10 → 40/50 marked homework; unpublished student untouched",
    Number(e1?.score) === 40 &&
      e1?.source === "homework" &&
      Number(e2?.score) === 0 &&
      e2?.source === "manual",
    { e1, e2 },
  );

  // ---- 6. visibility before publish ----
  const coSee =
    (await co.c.from("gradebook_entries").select("id").eq("gradebook_id", G)).data ?? [];
  const supSee =
    (await sup.c.from("gradebook_entries").select("id").eq("gradebook_id", G)).data ?? [];
  const guSee = (await gu.c.from("gradebook_entries").select("id")).data ?? [];
  const stuRes = (await stu.c.from("grade_results").select("id")).data ?? [];
  const xSee = (await owner2.c.from("gradebooks").select("id").eq("id", G)).data ?? [];
  const dh2See = (await dh2.c.from("gradebooks").select("id").eq("id", G)).data ?? [];
  check(
    "counselor, unassigned supervisor, guardian, other org, other dept head see no marks",
    !coSee.length && !supSee.length && !guSee.length && !xSee.length && !dh2See.length,
    {
      co: coSee.length,
      sup: supSee.length,
      gu: guSee.length,
      x: xSee.length,
      dh2: dh2See.length,
    },
  );
  check("student sees nothing before publish", !stuRes.length);
  const ownSee = (await owner.c.from("gradebooks").select("id").eq("id", G)).data ?? [];
  const ownEdit = await owner.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s1.id, item_id: iExam, status: "score", score: 1 }],
  });
  check("owner can follow but not edit marks", ownSee.length === 1 && !!ownEdit.error);

  // ---- 7. workflow: submit → dept review (return/accept) → approve → publish ----
  const sub2 = await te.c.rpc("gb_submit", { _gb: G });
  check("teacher submits complete gradebook", !sub2.error, sub2.error?.message);
  const dhNote = (await dh.c.from("notifications").select("id").eq("kind", "grades")).data ?? [];
  check("math dept head notified of submission", dhNote.length >= 1);
  const lockedEdit = await te.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s1.id, item_id: iExam, status: "score", score: 1 }],
  });
  check("no edits while under review", !!lockedEdit.error);
  const wrongDh = await dh2.c.rpc("gb_review", {
    _gb: G,
    _accept: true,
    _reason: null,
  });
  check("other department head cannot review", !!wrongDh.error);
  const noReason = await dh.c.rpc("gb_review", {
    _gb: G,
    _accept: false,
    _reason: "",
  });
  check("return requires a reason", !!noReason.error);
  const earlyApprove = await pr.c.rpc("gb_approve", {
    _gb: G,
    _accept: true,
    _reason: null,
  });
  check("principal cannot approve before dept review", !!earlyApprove.error);
  await dh.c.rpc("gb_review", {
    _gb: G,
    _accept: false,
    _reason: "راجع درجة تركي",
  });
  const st1 = (await te.c.from("gradebooks").select("status, return_reason").eq("id", G).single())
    .data;
  check(
    "returned to teacher with reason",
    st1?.status === "returned" && st1?.return_reason === "راجع درجة تركي",
    st1,
  );
  await te.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s3.id, item_id: iExam, status: "score", score: 85 }],
  });
  await te.c.rpc("gb_submit", { _gb: G });
  const rev = await dh.c.rpc("gb_review", {
    _gb: G,
    _accept: true,
    _reason: null,
  });
  check("dept head accepts review", !rev.error, rev.error?.message);
  const teApprove = await te.c.rpc("gb_approve", {
    _gb: G,
    _accept: true,
    _reason: null,
  });
  const dhApprove = await dh.c.rpc("gb_approve", {
    _gb: G,
    _accept: true,
    _reason: null,
  });
  check("only principal approves", !!teApprove.error && !!dhApprove.error);
  const appr = await pr.c.rpc("gb_approve", {
    _gb: G,
    _accept: true,
    _reason: null,
  });
  check("principal approves and locks", !appr.error, appr.error?.message);
  const afterLock = await te.c.rpc("gb_set_entries", {
    _gb: G,
    _rows: [{ student_id: s1.id, item_id: iExam, status: "score", score: 1 }],
  });
  check("teacher cannot edit after approval", !!afterLock.error);
  const teP2 = await te.c.rpc("gb_publish", { _gb: G });
  check("teacher cannot publish", !!teP2.error);
  const pub = await pr.c.rpc("gb_publish", { _gb: G });
  check("principal publishes to 3 students", pub.data === 3, pub);

  // ---- 8. published visibility ----
  const stuR = (await stu.c.from("grade_results").select("student_id, total")).data ?? [];
  check(
    "student sees only own published result (73)",
    stuR.length === 1 && stuR[0].student_id === s1.id && Number(stuR[0].total) === 73,
    stuR,
  );
  const guR = (await gu.c.from("grade_results").select("student_id")).data ?? [];
  const gu2R = (await gu2.c.from("grade_results").select("student_id")).data ?? [];
  check(
    "guardian sees only verified child; unverified link sees nothing",
    guR.length === 1 && guR[0].student_id === s1.id && gu2R.length === 0,
    { guR, gu2R },
  );
  const guEntries = (await gu.c.from("gradebook_entries").select("id")).data ?? [];
  check("guardian never reads the class gradebook", guEntries.length === 0);
  const guNote = (await gu.c.from("notifications").select("title").eq("kind", "grades")).data ?? [];
  check("family notified on publish", guNote.length >= 1);

  // ---- 9. corrections after lock ----
  const noRs = await te.c.rpc("gb_request_correction", {
    _gb: G,
    _student: s1.id,
    _item: iExam,
    _status: "score",
    _score: 90,
    _reason: "",
    _evidence: null,
  });
  check("correction requires reason", !!noRs.error);
  const cr = await te.c.rpc("gb_request_correction", {
    _gb: G,
    _student: s1.id,
    _item: iExam,
    _status: "score",
    _score: 90,
    _reason: "خطأ في الجمع",
    _evidence: "ورقة 12",
  });
  check("teacher requests correction", !!cr.data, cr.error?.message);
  const dup = await te.c.rpc("gb_request_correction", {
    _gb: G,
    _student: s1.id,
    _item: iExam,
    _status: "score",
    _score: 91,
    _reason: "x",
    _evidence: null,
  });
  check("duplicate pending correction refused", !!dup.error);
  const teDec = await te.c.rpc("gb_decide_correction", {
    _id: cr.data,
    _approve: true,
    _note: null,
  });
  check("teacher cannot approve own correction", !!teDec.error);
  const dec = await pr.c.rpc("gb_decide_correction", {
    _id: cr.data,
    _approve: true,
    _note: "",
  });
  check("principal approves correction", !dec.error, dec.error?.message);
  const stuR2 = (await stu.c.from("grade_results").select("total, version")).data ?? [];
  check(
    "student sees new version (24 + 63 = 87), old hidden",
    stuR2.length === 1 && Number(stuR2[0].total) === 87 && stuR2[0].version === 2,
    stuR2,
  );
  const hist =
    (
      await pr.c
        .from("grade_results")
        .select("version, superseded_at")
        .eq("gradebook_id", G)
        .eq("student_id", s1.id)
        .order("version")
    ).data ?? [];
  check(
    "previous published copy kept as superseded",
    hist.length === 2 && !!hist[0].superseded_at && !hist[1].superseded_at,
    hist,
  );
  const ev = (
    await pr.c
      .from("gradebook_events")
      .select("details")
      .eq("gradebook_id", G)
      .eq("action", "correction_applied")
      .single()
  ).data;
  check(
    "correction log keeps old and new values and reason",
    Number(ev?.details?.old?.score) === 70 &&
      Number(ev?.details?.new?.score) === 90 &&
      ev?.details?.reason === "خطأ في الجمع",
    ev,
  );

  // ---- 10. reopen scoped to one gradebook ----
  const noR = await pr.c.rpc("gb_reopen", { _gb: G, _reason: "", _hours: 24 });
  check("reopen requires a reason", !!noR.error);
  await pr.c.rpc("gb_reopen", {
    _gb: G,
    _reason: "إعادة رصد طالب",
    _hours: 24,
  });
  const st2 = (await te.c.from("gradebooks").select("status, reopen_until").eq("id", G).single())
    .data;
  check(
    "reopened gradebook is editable by teacher",
    st2?.status === "returned" && !!st2?.reopen_until,
    st2,
  );
  const stillPub = (await stu.c.from("grade_results").select("total")).data ?? [];
  check("published result stays visible while reopened", stillPub.length === 1);

  // ---- 11. period lock blocks entry; reopen needs reason ----
  await pr.c.rpc("gb_set_period_status", {
    _id: P,
    _status: "locked",
    _reason: null,
  });
  const unlockNoReason = await pr.c.rpc("gb_set_period_status", {
    _id: P,
    _status: "open",
    _reason: "",
  });
  check("unlocking a locked period requires a reason", !!unlockNoReason.error);

  // ---- 12. reports scoped ----
  const ov = (await pr.c.rpc("gb_overview", { _school: A, _period: P })).data ?? [];
  const ovDh = (await dh.c.rpc("gb_overview", { _school: A, _period: P })).data ?? [];
  const ovCo = (await co.c.rpc("gb_overview", { _school: A, _period: P })).data ?? [];
  check(
    "overview: principal both courses, dept head own dept only, counselor none",
    ov.length === 2 && ovDh.length === 1 && ovDh[0].course_id === cMath.id && ovCo.length === 0,
    { p: ov.length, d: ovDh.length, c: ovCo.length },
  );
  const m = ov.find((r) => r.course_id === cMath.id);
  check(
    "overview counts: 3 students, 6 cells, average from computed only",
    Number(m?.students) === 3 && Number(m?.cells) === 6 && Number(m?.computed) === 3,
    m,
  );
  const org1 = (await owner.c.rpc("gb_org_summary", { _org: org })).data ?? [];
  const orgX = (await owner2.c.rpc("gb_org_summary", { _org: org })).data ?? [];
  check("org summary owner-only", org1.length === 1 && orgX.length === 0);
  const crr = (await pr.c.rpc("gb_corrections_report", { _school: A, _period: P })).data ?? [];
  check(
    "corrections report lists the applied correction",
    crr.length === 1 && crr[0].status === "approved",
  );

  // ===================== G9–G14 =====================
  // subject plan (two homework items + manual exam, absent → incomplete) takes precedence over the school plan for new math gradebooks
  const sp = await pr.c.rpc("gb_save_plan", {
    _id: null,
    _d: {
      school_id: A,
      year_id: year.id,
      scope: "subject",
      subject_id: math.id,
      name: "خطة الرياضيات",
      total: 100,
      decimals: 2,
      absent_policy: "incomplete",
      items: [
        { name: "واجبات أ", max_score: 50, weight: 30, source: "homework" },
        { name: "واجبات ب", max_score: 20, weight: 20, source: "homework" },
        { name: "اختبار", max_score: 100, weight: 50 },
      ],
    },
  });
  await pr.c.rpc("gb_approve_plan", { _id: sp.data });
  const per2 = await pr.c.rpc("gb_save_period", {
    _id: null,
    _d: {
      school_id: A,
      year_id: year.id,
      term_id: term.id,
      name: "الفترة الثانية",
      entry_start: day(-5),
      entry_end: day(10),
    },
  });
  const G2 = (await te.c.rpc("gb_open", { _course: cMath.id, _period: per2.data })).data;
  let sh2 = (await te.c.rpc("gb_sheet", { _gb: G2 })).data;
  check(
    "new gradebook uses the subject plan",
    sh2.plan.id === sp.data && sh2.items.length === 3,
    sh2.plan?.name,
  );
  const [hA, hB, hX] = sh2.items.map((i) => i.id);

  // ---- G10: row-level save, conflicts, revision ----
  const r1 = (
    await te.c.rpc("gb_save_entries", {
      _gb: G2,
      _rows: [
        {
          student_id: s1.id,
          item_id: hX,
          status: "score",
          score: 60,
          base: null,
        },
        {
          student_id: s2.id,
          item_id: hX,
          status: "score",
          score: 150,
          base: null,
        },
      ],
    })
  ).data;
  check(
    "bulk save keeps valid rows and reports the failing student/item",
    r1?.saved === 1 &&
      r1?.errors?.length === 1 &&
      r1.errors[0].student_id === s2.id &&
      r1.errors[0].code === "range",
    r1,
  );
  sh2 = (await te.c.rpc("gb_sheet", { _gb: G2 })).data;
  check(
    "revision and last save recorded",
    sh2.gradebook.revision === 1 && !!sh2.gradebook.last_saved_at,
    sh2.gradebook.revision,
  );
  const base1 = sh2.entries.find((e) => e.student_id === s1.id && e.item_id === hX).at;
  const stale = (
    await te.c.rpc("gb_save_entries", {
      _gb: G2,
      _rows: [
        {
          student_id: s1.id,
          item_id: hX,
          status: "score",
          score: 65,
          base: null,
        },
      ],
    })
  ).data;
  const kept = (
    await te.c
      .from("gradebook_entries")
      .select("score")
      .eq("gradebook_id", G2)
      .eq("student_id", s1.id)
      .eq("item_id", hX)
      .single()
  ).data;
  check(
    "second window with stale base gets a conflict; newer value kept",
    stale?.errors?.[0]?.code === "conflict" && Number(kept?.score) === 60,
    { stale, kept },
  );
  const fresh = (
    await te.c.rpc("gb_save_entries", {
      _gb: G2,
      _rows: [
        {
          student_id: s1.id,
          item_id: hX,
          status: "score",
          score: 65,
          base: base1,
        },
      ],
    })
  ).data;
  check("save with current base succeeds", fresh?.saved === 1 && !fresh.errors.length, fresh);
  const dupRows = await te.c.rpc("gb_save_entries", {
    _gb: G2,
    _rows: [
      { student_id: s2.id, item_id: hX, status: "score", score: 1 },
      { student_id: s2.id, item_id: hX, status: "score", score: 2 },
    ],
  });
  check(
    "duplicate student/item in one batch rejected",
    !!dupRows.error && /تكرار/.test(dupRows.error.message),
    dupRows.error?.message,
  );

  // ---- G12: import batches ----
  const impBad = (
    await te.c.rpc("gb_save_entries", {
      _gb: G2,
      _rows: [
        { student_id: s2.id, item_id: hX, status: "score", score: 50 },
        {
          student_id: crypto.randomUUID(),
          item_id: hX,
          status: "score",
          score: 50,
        },
      ],
      _source: "import",
      _atomic: true,
      _batch: "file-1",
    })
  ).data;
  const s2x =
    (
      await te.c
        .from("gradebook_entries")
        .select("id")
        .eq("gradebook_id", G2)
        .eq("student_id", s2.id)
        .eq("item_id", hX)
    ).data ?? [];
  check(
    "import with an out-of-course student saves nothing",
    impBad?.saved === 0 && impBad?.errors?.[0]?.code === "student" && s2x.length === 0,
    impBad,
  );
  const impOk = (
    await te.c.rpc("gb_save_entries", {
      _gb: G2,
      _rows: [
        { student_id: s2.id, item_id: hX, status: "score", score: 50 },
        { student_id: s3.id, item_id: hX, status: "absent" },
      ],
      _source: "import",
      _atomic: true,
      _batch: "file-2",
    })
  ).data;
  check("valid import applied", impOk?.saved === 2, impOk);
  const impAgain = await te.c.rpc("gb_save_entries", {
    _gb: G2,
    _rows: [{ student_id: s2.id, item_id: hX, status: "score", score: 50 }],
    _source: "import",
    _atomic: true,
    _batch: "file-2",
  });
  check(
    "same import file cannot run twice",
    !!impAgain.error && /مسبقًا/.test(impAgain.error.message),
    impAgain.error?.message,
  );

  // ---- G11: homework link preview, methods, double counting, drift ----
  const hw2 = await admin
    .from("homework")
    .insert({
      school_id: A,
      course_id: cMath.id,
      section_id: secA.id,
      year_id: year.id,
      title: "واجب 2",
      due_at: new Date().toISOString(),
      max_score: 20,
      status: "published",
      created_by: te.id,
    })
    .select()
    .single();
  const hw2g: Record<string, string> = {};
  for (const [s, sc] of [
    [s1, 10],
    [s2, 20],
  ] as const) {
    const sb = await admin
      .from("homework_submissions")
      .insert({
        homework_id: hw2.data!.id,
        student_id: s.id,
        school_id: A,
        status: "submitted",
      })
      .select()
      .single();
    const gr = await admin
      .from("homework_grades")
      .insert({
        submission_id: sb.data!.id,
        homework_id: hw2.data!.id,
        student_id: s.id,
        attempt_no: 1,
        score: sc,
        rubric_version: 1,
        graded_by: te.id,
        status: "published",
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    hw2g[s.id] = gr.data!.id;
  }
  const hws = [hw.data.id, hw2.data!.id];
  const pv = (
    await te.c.rpc("gb_homework_preview", {
      _gb: G2,
      _item: hA,
      _homework: hws,
      _method: "average",
      _missing: "available",
    })
  ).data;
  const pvs = (sid: string) => pv?.students?.find((x) => x.student_id === sid);
  check(
    "preview average: (0.8+0.5)/2 × 50 = 32.5; s2 only published hw2 → 50; s3 nothing → stays not entered",
    Number(pvs(s1.id)?.value) === 32.5 &&
      Number(pvs(s2.id)?.value) === 50 &&
      pvs(s3.id)?.value === null,
    pv?.students,
  );
  check(
    "preview explains why: unpublished grade / not submitted",
    pvs(s2.id)?.lacking?.[0]?.reason === "unpublished" &&
      pvs(s3.id)?.lacking?.length === 2 &&
      pvs(s3.id).lacking[0].reason === "not_submitted",
    { s2: pvs(s2.id)?.lacking, s3: pvs(s3.id)?.lacking },
  );
  const pvSum = (
    await te.c.rpc("gb_homework_preview", {
      _gb: G2,
      _item: hA,
      _homework: hws,
      _method: "sum",
      _missing: "require_all",
    })
  ).data;
  const ps = (sid: string) => pvSum?.students?.find((x) => x.student_id === sid);
  check(
    "sum + require all: s1 18/30 × 50 = 30; s2 lacks one → not entered (never zero)",
    Number(ps(s1.id)?.value) === 30 && ps(s2.id)?.value === null,
    pvSum?.students,
  );
  const dupHw = await te.c.rpc("gb_homework_preview", {
    _gb: G2,
    _item: hA,
    _homework: [hw.data.id, hw.data.id],
  });
  check("same homework twice in one item rejected", !!dupHw.error);
  const pulled = await te.c.rpc("gb_pull_homework", {
    _gb: G2,
    _item: hA,
    _homework: hws,
    _method: "sum",
    _missing: "require_all",
  });
  check("pull writes only computable students (1)", pulled.data === 1, pulled);
  const twice = await te.c.rpc("gb_homework_preview", {
    _gb: G2,
    _item: hB,
    _homework: [hw2.data!.id],
  });
  check(
    "homework already counted in another item refused",
    !!twice.error && /مرتين/.test(twice.error.message),
    twice.error?.message,
  );
  const src = (
    await te.c
      .from("gradebook_entries")
      .select("hw_method, hw_source")
      .eq("gradebook_id", G2)
      .eq("student_id", s1.id)
      .eq("item_id", hA)
      .single()
  ).data;
  check(
    "source method and grade versions stored",
    src?.hw_method === "sum:require_all" && src?.hw_source?.length === 2,
    src,
  );

  // fill the rest, add a family note, submit, review
  await te.c.rpc("gb_set_entries", {
    _gb: G2,
    _rows: [
      { student_id: s2.id, item_id: hA, status: "score", score: 25 },
      { student_id: s3.id, item_id: hA, status: "score", score: 20 },
      { student_id: s1.id, item_id: hB, status: "score", score: 10 },
      { student_id: s2.id, item_id: hB, status: "score", score: 10 },
      { student_id: s3.id, item_id: hB, status: "score", score: 10 },
    ],
  });
  const note = await te.c.rpc("gb_set_note", {
    _gb: G2,
    _student: s1.id,
    _note: "أحسنت في الاختبار",
  });
  check("teacher saves a family note", !note.error, note.error?.message);
  check(
    "submit allowed (absent is a decision, not missing)",
    !(await te.c.rpc("gb_submit", { _gb: G2 })).error,
  );
  await dh.c.rpc("gb_review", { _gb: G2, _accept: true, _reason: null });
  await admin.from("homework_grades").update({ score: 18, rev: 2 }).eq("id", hw2g[s1.id]!);
  sh2 = (await pr.c.rpc("gb_sheet", { _gb: G2 })).data;
  check(
    "homework source change after review is flagged, value not changed",
    sh2.drift.length === 1 &&
      Number(sh2.drift[0].stored) === 30 &&
      Number(sh2.drift[0].current) === 43.33,
    sh2.drift,
  );
  const apDrift = await pr.c.rpc("gb_approve", {
    _gb: G2,
    _accept: true,
    _reason: null,
  });
  check(
    "approval blocked while a homework source changed",
    !!apDrift.error && /واجبات مصدر/.test(apDrift.error.message),
    apDrift.error?.message,
  );
  await admin.from("homework_grades").update({ score: 10, rev: 3 }).eq("id", hw2g[s1.id]!);
  const rv = sh2.gradebook.revision;
  const apStale = await pr.c.rpc("gb_approve", {
    _gb: G2,
    _accept: true,
    _reason: null,
    _revision: rv - 1,
  });
  check(
    "approving a stale on-screen version is refused",
    !!apStale.error && /نسخة/.test(apStale.error.message),
    apStale.error?.message,
  );
  const apOk = await pr.c.rpc("gb_approve", {
    _gb: G2,
    _accept: true,
    _reason: null,
    _revision: rv,
  });
  check("approval binds the reviewed version", !apOk.error, apOk.error?.message);
  const bound = (
    await pr.c
      .from("gradebooks")
      .select("revision, reviewed_revision, approved_revision")
      .eq("id", G2)
      .single()
  ).data;
  check(
    "reviewed = approved = current revision",
    bound?.reviewed_revision === bound?.revision && bound?.approved_revision === bound?.revision,
    bound,
  );

  // ---- G13: publish preview, incomplete confirmation, idempotent publish ----
  const prev = (await pr.c.rpc("gb_publish_preview", { _gb: G2 })).data;
  check(
    "publish preview: 3 students, 1 incomplete (absent, incomplete policy)",
    prev?.students === 3 && prev?.complete === 2 && prev?.incomplete?.length === 1,
    prev,
  );
  const tePrev = await te.c.rpc("gb_publish_preview", { _gb: G2 });
  check("teacher cannot see publish preview", !!tePrev.error);
  const pubNo = await pr.c.rpc("gb_publish", { _gb: G2 });
  check(
    "incomplete results need explicit confirmation",
    !!pubNo.error && /غير مكتملة/.test(pubNo.error.message),
    pubNo.error?.message,
  );
  await admin.from("student_guardians").insert({
    school_id: A,
    student_id: s3.id,
    guardian_id: g1.id,
    relationship: "أب",
    can_follow: true,
    verified: true,
  });
  const notesBefore = (
    (await gu.c.from("notifications").select("id").eq("kind", "grades")).data ?? []
  ).length;
  const pub2 = await pr.c.rpc("gb_publish", {
    _gb: G2,
    _allow_incomplete: true,
  });
  check("published with incomplete shown", pub2.data === 3, pub2);
  const notesMid = ((await gu.c.from("notifications").select("id").eq("kind", "grades")).data ?? [])
    .length;
  const pub3 = await pr.c.rpc("gb_publish", {
    _gb: G2,
    _allow_incomplete: true,
  });
  const notesAfter = (
    (await gu.c.from("notifications").select("id").eq("kind", "grades")).data ?? []
  ).length;
  const verCount = (
    (await pr.c.from("grade_results").select("id").eq("gradebook_id", G2)).data ?? []
  ).length;
  check(
    "repeat publish: no new version, no new notification",
    pub3.data === 0 && verCount === 3 && notesAfter === notesMid && notesMid === notesBefore + 2,
    { pub3: pub3.data, verCount, notesBefore, notesMid, notesAfter },
  );

  // ---- G14: family view ----
  const famR =
    (await gu.c.from("grade_results").select("student_id, note, complete").eq("gradebook_id", G2))
      .data ?? [];
  check(
    "guardian with two children sees both, not the third",
    famR.length === 2 && famR.every((r) => [s1.id, s3.id].includes(r.student_id)),
    famR,
  );
  check(
    "note visible to family after publish; incomplete flagged",
    famR.find((r) => r.student_id === s1.id)?.note === "أحسنت في الاختبار" &&
      famR.find((r) => r.student_id === s3.id)?.complete === false,
    famR,
  );
  const stuNote =
    (await stu.c.from("grade_results").select("student_id").eq("gradebook_id", G2)).data ?? [];
  check("student sees only own result", stuNote.length === 1 && stuNote[0].student_id === s1.id);
  const famNotes = (await gu.c.from("gradebook_notes").select("note")).data ?? [];
  check("family cannot read the internal notes table", famNotes.length === 0);

  // ---- G9: deadline exceptions (period past its dates) ----
  const per3 = await pr.c.rpc("gb_save_period", {
    _id: null,
    _d: {
      school_id: A,
      year_id: year.id,
      term_id: term.id,
      name: "الفترة المنتهية",
      entry_start: day(-10),
      entry_end: day(-2),
    },
  });
  const G3 = (await te.c.rpc("gb_open", { _course: cMath.id, _period: per3.data })).data;
  const late = await te.c.rpc("gb_save_entries", {
    _gb: G3,
    _rows: [{ student_id: s1.id, item_id: hX, status: "score", score: 50 }],
  });
  check(
    "entry refused after the period end date (server clock)",
    !!late.error,
    late.error?.message,
  );
  const teEx = await te.c.rpc("gb_grant_exception", {
    _gb: G3,
    _student: s1.id,
    _reason: "مرض",
    _until: new Date(Date.now() + 86400e3).toISOString(),
  });
  const noReasonEx = await pr.c.rpc("gb_grant_exception", {
    _gb: G3,
    _student: s1.id,
    _reason: "",
    _until: new Date(Date.now() + 86400e3).toISOString(),
  });
  const pastEx = await pr.c.rpc("gb_grant_exception", {
    _gb: G3,
    _student: s1.id,
    _reason: "مرض",
    _until: new Date(Date.now() - 1000).toISOString(),
  });
  check(
    "exception: teacher cannot grant; reason and future expiry required",
    !!teEx.error && !!noReasonEx.error && !!pastEx.error,
  );
  const ex = await pr.c.rpc("gb_grant_exception", {
    _gb: G3,
    _student: s1.id,
    _reason: "غياب بعذر طبي",
    _until: new Date(Date.now() + 86400e3).toISOString(),
  });
  check("principal grants a one-student exception", !!ex.data, ex.error?.message);
  const exSave = (
    await te.c.rpc("gb_save_entries", {
      _gb: G3,
      _rows: [
        { student_id: s1.id, item_id: hX, status: "score", score: 50 },
        { student_id: s2.id, item_id: hX, status: "score", score: 50 },
      ],
    })
  ).data;
  check(
    "exception opens only that student",
    exSave?.saved === 1 &&
      exSave?.errors?.[0]?.student_id === s2.id &&
      exSave.errors[0].code === "window",
    exSave,
  );
  await pr.c.rpc("gb_revoke_exception", {
    _id: ex.data,
    _reason: "انتهى العذر",
  });
  const afterRevoke = await te.c.rpc("gb_save_entries", {
    _gb: G3,
    _rows: [{ student_id: s1.id, item_id: hX, status: "score", score: 40 }],
  });
  check("revoked exception closes entry again", !!afterRevoke.error);
  await pr.c.rpc("gb_set_period_status", {
    _id: per3.data,
    _status: "locked",
    _reason: null,
  });
  const lockedEx = await pr.c.rpc("gb_grant_exception", {
    _gb: G3,
    _student: null,
    _reason: "x",
    _until: new Date(Date.now() + 86400e3).toISOString(),
  });
  check("no exceptions on a locked period", !!lockedEx.error);

  // ---- alternative review path: department without an active head ----
  const depArt = await ins(owner.c, A, "departments", { name: "الفنون" });
  const art = await ins(owner.c, A, "subjects", {
    name: "فنية",
    department_id: depArt.id,
  });
  const cArt = await ins(owner.c, A, "courses", {
    year_id: year.id,
    term_id: term.id,
    subject_id: art.id,
    section_id: secA.id,
  });
  const asgArt = await ins(owner.c, A, "teacher_assignments", {
    course_id: cArt.id,
    teacher_id: tRow.id,
    start_date: day(-30),
  });
  await owner.c.rpc("decide_assignment", { _id: asgArt.id, _approve: true });
  const GA = (await te.c.rpc("gb_open", { _course: cArt.id, _period: per2.data })).data;
  const sha = (await te.c.rpc("gb_sheet", { _gb: GA })).data;
  check(
    "department without a head is flagged",
    sha?.gradebook?.dept_missing === true && sha?.gradebook?.has_dept === false,
    sha?.gradebook,
  );
  await te.c.rpc("gb_set_entries", {
    _gb: GA,
    _rows: [s1, s2, s3].flatMap((s) =>
      sha.items.map((i) => ({
        student_id: s.id,
        item_id: i.id,
        status: "score",
        score: 10,
      })),
    ),
  });
  const prNotesB = ((await pr.c.from("notifications").select("id").eq("kind", "grades")).data ?? [])
    .length;
  await te.c.rpc("gb_submit", { _gb: GA });
  const prNotesA = ((await pr.c.from("notifications").select("id").eq("kind", "grades")).data ?? [])
    .length;
  check("administration notified instead of a missing dept head", prNotesA === prNotesB + 1, {
    prNotesB,
    prNotesA,
  });
  const prRev = await pr.c.rpc("gb_review", {
    _gb: GA,
    _accept: true,
    _reason: null,
  });
  check(
    "principal reviews when no dept head exists (not skipped)",
    !prRev.error,
    prRev.error?.message,
  );
} catch (e) {
  bad++;
  console.log("FAIL exception", e);
} finally {
  for (const o of orgs) await tr.purgeOrg(o);
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
}
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
