import "./lib/user-pool.ts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { runSanadTool } from "../src/lib/sanad-tools.server";
import { runSanadAgent } from "../src/lib/sanad-agent.server";
import type { SanadContext } from "../src/lib/sanad-tools.server";
import { acadClient, acadRow } from "./lib/academic-fixture";
// Extends only sanad-agent-e2e --keep's registered synthetic fixture. Always tear it down after browser acceptance.
const path = "/tmp/browser/sanad-academic/fixture.json";
const fx = JSON.parse(readFileSync(path, "utf8")) as {
  org: string;
  school: string;
  schools: string[];
  year: string;
  studentId: string;
  studentNumber: string;
  studentName: string;
  browserSection: string;
  users: string[];
  owner: { id: string; email: string; password: string };
  writes?: Record<string, unknown>;
};
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"]!,
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"]!;
if (url !== "https://czoaudsfbinpkwqsmhrd.supabase.co" || process.env["SUPABASE_URL"] !== url)
  throw new Error("Test backend only");
const admin = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const client = () =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init = {}) => {
        const h = new Headers(init.headers);
        if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
const must = <T>(r: { data: T; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new Error(what + ": " + r.error.message);
  return r.data;
};
let passed = 0,
  failed = 0;
const check = (name: string, condition: boolean, evidence?: unknown) => {
  if (condition) passed++;
  else failed++;
  console.log(condition ? "PASS" : "FAIL", name, condition ? "" : JSON.stringify(evidence));
};
const owner = client();
must(await owner.auth.signInWithPassword(fx.owner), "owner sign in");
const ctx: SanadContext = {
  orgId: fx.org,
  userId: fx.owner.id,
  schoolId: fx.school,
  yearId: fx.year,
  roleLabel: "مدير النظام",
};
const stamp = Date.now();
const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10),
  dow = new Date(Date.now() + 3 * 3600000).getUTCDay();
const save = () => writeFileSync(path, JSON.stringify(fx));
async function user(tag: string, role: string) {
  const email = `sanad-write-${tag}-${stamp}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: fx.owner.password,
      email_confirm: true,
      user_metadata: { full_name: `سند ${tag}` },
    }),
    "create user",
  ).user!;
  fx.users.push(u.id);
  save();
  const c = client();
  must(await c.auth.signInWithPassword({ email, password: fx.owner.password }), "sign in");
  must(
    await admin
      .from("memberships")
      .insert({ user_id: u.id, org_id: fx.org, school_id: fx.school, role }),
    "membership",
  );
  return { c, id: u.id, email, role };
}
const ins = async (table: string, p: Record<string, unknown>, c: SupabaseClient = admin) =>
  must(
    await acadClient(table, c, owner)
      .from(table)
      .insert(await acadRow(owner, table, p))
      .select("id")
      .single(),
    table,
  ).id as string;
type Result = {
  status: string;
  code?: string;
  homeworkId?: string;
  sheetId?: string;
  transferId?: string;
  replayed?: boolean;
  rev?: number;
};
async function prepare(
  c: SupabaseClient,
  operation: string,
  payload: Record<string, unknown>,
  context = ctx,
) {
  const r = await runSanadTool(c, "prepare_academic_change", { operation, payload }, context);
  const id = r.action?.actionId;
  if (!id) throw new Error("No preview " + operation);
  return id;
}
async function execute(c: SupabaseClient, id: string) {
  return must(await c.rpc("sanad_academic_execute", { _action: id }), "execute") as Result;
}
async function run(
  c: SupabaseClient,
  operation: string,
  payload: Record<string, unknown>,
  context = ctx,
) {
  let id: string;
  if (process.env["SANAD_AI"] === "1") {
    const reply = await runSanadAgent(
      c,
      [
        {
          role: "user",
          text:
            `جهّز معاينة واحدة فقط باستخدام ${operation === "homework_save" && payload["note"] ? "prepare_homework_revision" : "prepare_" + operation} من هذه البيانات الصريحة التي حددتها. استخدمها حرفيًا ولا تنفذ ولا تضف حقولًا. المدرسة والعام هما السياق الحالي: ` +
            JSON.stringify(payload),
        },
      ],
      context,
    );
    check(
      operation + " real Gemini tool preview",
      reply.action != null &&
        "kind" in reply.action &&
        reply.action.kind === "academic" &&
        reply.action.operation === operation,
      reply.tools,
    );
    if (!reply.action?.actionId) throw new Error("Real model did not prepare " + operation);
    id = reply.action.actionId;
    const stored = must(
      await admin.from("sanad_academic_actions").select("payload").eq("id", id).single(),
      "model payload",
    );
    check(operation + " exact model payload", isDeepStrictEqual(stored.payload, payload));
  } else id = await prepare(c, operation, payload, context);
  const r = await execute(c, id);
  check(operation + " confirmed execution", r.status === "succeeded", r);
  return { id, r };
}
try {
  const teacher = await user("teacher", "teacher"),
    other = await user("other", "teacher");
  const roles = [teacher, other];
  for (const role of [
    "principal",
    "vice_principal",
    "counselor",
    "guardian",
    "student",
    "security",
  ])
    roles.push(await user(role, role));
  const section = fx.browserSection;
  const stage = must(
    await admin.from("sections").select("grade_id,grades(stage_id)").eq("id", section).single(),
    "grade",
  );
  const subject = await ins("subjects", {
    school_id: fx.school,
    name: "رياضيات سند " + stamp,
  });
  const course = await ins("courses", {
    school_id: fx.school,
    year_id: fx.year,
    section_id: section,
    subject_id: subject,
    weekly_periods: 2,
  });
  const teacherId = await ins("teachers", {
    school_id: fx.school,
    full_name: "معلم سند الاصطناعي " + stamp,
    user_id: teacher.id,
  });
  const assignment = await ins("teacher_assignments", {
    school_id: fx.school,
    teacher_id: teacherId,
    course_id: course,
    start_date: "2026-08-01",
  });
  must(
    await owner.rpc("decide_assignment", { _id: assignment, _approve: true }),
    "assignment approve",
  );
  // All writes use a new synthetic student, never the prior fixture's financial student.
  const student = await ins("students", {
    school_id: fx.school,
    full_name: "طالب الكتابة الاصطناعي " + stamp,
    is_synthetic: true,
    status: "active",
  });
  await ins("enrollments", {
    school_id: fx.school,
    student_id: student,
    section_id: section,
    year_id: fx.year,
    status: "active",
    start_date: "2026-08-01",
  });
  const teacherCtx = { ...ctx, userId: teacher.id, roleLabel: "معلم" };
  const d = {
    course_id: course,
    title: "واجب سند " + stamp,
    instructions: "حل المسائل",
    available_from: new Date(Date.now() - 60000).toISOString(),
    due_at: new Date(Date.now() + 86400000).toISOString(),
    max_score: 10,
    audience: "all",
    students: [],
    submission_types: ["paper"],
    criteria: [],
    late_policy: "none",
    late_until: null,
    allow_resubmit: false,
    max_attempts: 1,
  };
  const preview = await prepare(teacher.c, "homework_save", { id: null, d }, teacherCtx);
  check(
    "draft preview creates no homework",
    must(await admin.from("homework").select("id").eq("title", d.title), "no draft").length === 0,
  );
  const created = await execute(teacher.c, preview);
  check(
    "homework creation and real row",
    created.status === "succeeded" && !!created.homeworkId,
    created,
  );
  const hw = created.homeworkId!;
  const replay = await execute(teacher.c, preview);
  check(
    "homework retry one row",
    replay.replayed === true &&
      must(await admin.from("homework").select("id").eq("title", d.title), "retry rows").length ===
        1,
    replay,
  );
  const edit = await run(
    teacher.c,
    "homework_save",
    { id: hw, d: { ...d, title: d.title + " تعديل" } },
    teacherCtx,
  );
  check(
    "edited homework stored",
    must(
      await admin.from("homework").select("title").eq("id", hw).single(),
      "edited",
    ).title.endsWith("تعديل"),
  );
  await run(teacher.c, "homework_publish", { id: hw }, teacherCtx);
  check(
    "published target persisted",
    must(
      await admin.from("homework_targets").select("student_id").eq("homework_id", hw),
      "targets",
    ).some((v) => v.student_id === student),
  );
  must(
    await teacher.c.rpc("record_paper_submission", {
      _hw: hw,
      _student: student,
      _received: null,
      _note: "استلام اصطناعي",
    }),
    "paper",
  );
  const sub = must(
    await admin
      .from("homework_submissions")
      .select("id")
      .eq("homework_id", hw)
      .eq("student_id", student)
      .single(),
    "sub",
  ).id;
  await run(
    teacher.c,
    "grade_save",
    {
      submissionId: sub,
      rev: null,
      score: 7,
      criteria: [],
      feedback: "درجة أولى",
    },
    teacherCtx,
  );
  let grade = must(
    await admin
      .from("homework_grades")
      .select("id,rev,score,published_at")
      .eq("submission_id", sub)
      .single(),
    "grade",
  );
  check("homework grade immediately visible", grade.score === 7 && !!grade.published_at, grade);
  await run(
    teacher.c,
    "grade_save",
    {
      submissionId: sub,
      rev: grade.rev,
      score: 8,
      criteria: [],
      feedback: "تصحيح موثق",
    },
    teacherCtx,
  );
  grade = must(
    await admin
      .from("homework_grades")
      .select("id,rev,score,published_at")
      .eq("submission_id", sub)
      .single(),
    "grade2",
  );
  check(
    "grade edit history preserved",
    grade.score === 8 &&
      must(
        await admin.from("homework_grade_history").select("id").eq("grade_id", grade.id),
        "history",
      ).length >= 1,
  );
  await run(
    teacher.c,
    "homework_save",
    {
      id: hw,
      d: {
        course_id: course,
        title: d.title + " مراجعة منشورة",
        instructions: "تعليمات معدلة موثقة",
      },
      note: "تعديل تعليمات الواجب",
    },
    teacherCtx,
  );
  check(
    "published revision preserves submission and score",
    must(
      await admin.from("homework_submissions").select("id").eq("id", sub).single(),
      "preserved submission",
    ).id === sub &&
      must(
        await admin.from("homework_grades").select("score").eq("submission_id", sub).single(),
        "preserved grade",
      ).score === 8,
  );
  const immutable = await teacher.c.rpc("sanad_academic_prepare", {
    _kind: "homework_save",
    _p: { id: hw, d: { ...d, max_score: 100 }, note: "محاولة تغيير الدرجة" },
    _school: fx.school,
    _year: fx.year,
  });
  check(
    "published grading rubric cannot change after submission",
    (immutable.data as Result)?.status === "failed",
  );
  const q = [
    {
      type: "single",
      prompt: "2 + 3 = ؟",
      points: 10,
      options: ["4", "5"],
      correct: [1],
      answer: "",
    },
  ];
  const exam = await run(
    teacher.c,
    "exam_save",
    {
      id: null,
      d: { ...d, title: "اختبار سند " + stamp },
      questions: q,
      delivery: "paper",
      duration: 20,
      count: 1,
    },
    teacherCtx,
  );
  const ex = exam.r.homeworkId!;
  await run(
    teacher.c,
    "exam_save",
    {
      id: ex,
      d: { ...d, title: "اختبار سند " + stamp + " تعديل" },
      questions: q,
      delivery: "paper",
      duration: 25,
      count: 1,
    },
    teacherCtx,
  );
  check(
    "exam paper saved by original service",
    !!must(
      await admin.from("exam_papers").select("homework_id").eq("homework_id", ex).single(),
      "paper",
    ).homework_id,
  );
  await run(teacher.c, "homework_publish", { id: ex }, teacherCtx);
  must(
    await teacher.c.rpc("record_paper_submission", {
      _hw: ex,
      _student: student,
      _received: null,
      _note: "اختبار ورقي اصطناعي",
    }),
    "exam submission",
  );
  const exSub = must(
    await admin
      .from("homework_submissions")
      .select("id")
      .eq("homework_id", ex)
      .eq("student_id", student)
      .single(),
    "exam sub",
  ).id;
  await run(
    teacher.c,
    "grade_save",
    {
      submissionId: exSub,
      rev: null,
      score: 9,
      criteria: [],
      feedback: "نتيجة أولية",
    },
    teacherCtx,
  );
  let eg = must(
    await admin
      .from("homework_grades")
      .select("rev,published_at,exam_reviewed_at,exam_approved_at")
      .eq("submission_id", exSub)
      .single(),
    "exam grade",
  );
  check("test grade not auto published", !eg.published_at && !eg.exam_approved_at, eg);
  const early = await teacher.c.rpc("sanad_academic_prepare", {
    _kind: "exam_approve",
    _p: { submissionId: exSub, rev: eg.rev },
    _school: fx.school,
    _year: fx.year,
  });
  check("approval before review refused", (early.data as Result)?.status === "failed", early);
  await run(teacher.c, "exam_review", { submissionId: exSub, rev: eg.rev }, teacherCtx);
  eg = must(
    await admin
      .from("homework_grades")
      .select("rev,published_at,exam_reviewed_at,exam_approved_at")
      .eq("submission_id", exSub)
      .single(),
    "reviewed",
  );
  await run(teacher.c, "exam_approve", { submissionId: exSub, rev: eg.rev }, teacherCtx);
  eg = must(
    await admin
      .from("homework_grades")
      .select("rev,published_at,exam_reviewed_at,exam_approved_at")
      .eq("submission_id", exSub)
      .single(),
    "approved",
  );
  await run(teacher.c, "exam_publish", { submissionId: exSub, rev: eg.rev }, teacherCtx);
  check(
    "test result published after all stages",
    !!must(
      await admin
        .from("homework_grades")
        .select("published_at")
        .eq("submission_id", exSub)
        .single(),
      "published",
    ).published_at,
  );
  // Real current published first-period timetable; no simulated clock.
  must(
    await owner
      .from("school_day_settings")
      .upsert({ school_id: fx.school, study_days: [0, 1, 2, 3, 4, 5, 6] }),
    "school study days",
  );
  const period = await ins(
    "periods",
    {
      school_id: fx.school,
      sort_order: 1,
      name: "الحصة الأولى",
      start_time: "07:30",
      end_time: "08:15",
    },
    owner,
  );
  const period2 = await ins(
    "periods",
    {
      school_id: fx.school,
      sort_order: 2,
      name: "الحصة الثانية",
      start_time: "08:20",
      end_time: "09:05",
    },
    owner,
  );
  const tt = await ins(
    "timetables",
    {
      school_id: fx.school,
      year_id: fx.year,
      name: "جدول سند " + stamp,
      created_by: fx.owner.id,
    },
    owner,
  );
  const slot = await ins(
    "timetable_slots",
    {
      school_id: fx.school,
      timetable_id: tt,
      period_id: period,
      course_id: course,
      section_id: section,
      teacher_id: teacherId,
      day: dow,
    },
    owner,
  );
  await ins(
    "timetable_slots",
    {
      school_id: fx.school,
      timetable_id: tt,
      period_id: period2,
      course_id: course,
      section_id: section,
      teacher_id: teacherId,
      day: dow,
    },
    owner,
  );
  must(
    await owner.rpc("publish_timetable", { _id: tt, _effective_from: today }),
    "publish timetable",
  );
  must(await owner.rpc("tt_activate", { _id: tt }), "activate timetable");
  const opened = await run(
    teacher.c,
    "attendance_open",
    { slotId: slot, date: today, reason: null },
    teacherCtx,
  );
  const sheet = opened.r.sheetId!;
  let sh = must(await teacher.c.rpc("la_get", { _id: sheet }), "sheet") as {
    rev: number;
  };
  await run(
    teacher.c,
    "attendance_save",
    {
      sheetId: sheet,
      rev: sh.rev,
      marks: [{ student_id: student, status: "absent", note: "غياب اصطناعي" }],
      reason: null,
    },
    teacherCtx,
  );
  sh = must(await teacher.c.rpc("la_get", { _id: sheet }), "sheet saved") as {
    rev: number;
  };
  await run(teacher.c, "attendance_approve", { sheetId: sheet, rev: sh.rev }, teacherCtx);
  check(
    "approved absence appears in daily register",
    must(
      await admin
        .from("attendance_days")
        .select("status")
        .eq("student_id", student)
        .eq("date", today)
        .single(),
      "daily",
    ).status === "absent",
  );
  sh = must(await teacher.c.rpc("la_get", { _id: sheet }), "sheet approved") as { rev: number };
  const noreason = await teacher.c.rpc("sanad_academic_prepare", {
    _kind: "attendance_save",
    _p: {
      sheetId: sheet,
      rev: sh.rev,
      marks: [{ student_id: student, status: "present" }],
      reason: null,
    },
    _school: fx.school,
    _year: fx.year,
  });
  check(
    "approved sheet correction requires reason",
    (noreason.data as Result)?.status === "failed",
    noreason,
  );
  await run(
    teacher.c,
    "attendance_save",
    {
      sheetId: sheet,
      rev: sh.rev,
      marks: [{ student_id: student, status: "present" }],
      reason: "تصحيح اصطناعي موثق",
    },
    teacherCtx,
  );
  check(
    "corrected day and immutable event",
    must(
      await admin
        .from("attendance_days")
        .select("status")
        .eq("student_id", student)
        .eq("date", today)
        .single(),
      "corrected",
    ).status === "present" &&
      must(
        await admin
          .from("lesson_attendance_events")
          .select("id")
          .eq("session_id", sheet)
          .eq("action", "correct"),
        "events",
      ).length > 0,
  );
  // Role matrix: no new grants. Assigned teacher/owner only for coursework; default others refused.
  for (const u of roles) {
    const r = await u.c.rpc("sanad_academic_prepare", {
      _kind: "homework_save",
      _p: { id: null, d },
      _school: fx.school,
      _year: fx.year,
    });
    check(
      u.role + " " + (u === other ? "other-course " : "") + "homework authority",
      !!(r.data as { actionId?: string })?.actionId === (u === teacher),
      r.data,
    );
    const a = await u.c.rpc("sanad_academic_prepare", {
      _kind: "attendance_open",
      _p: { slotId: slot, date: today, reason: null },
      _school: fx.school,
      _year: fx.year,
    });
    check(
      u.role + " attendance taker authority",
      !!(a.data as { actionId?: string })?.actionId === (u === teacher),
      a.data,
    );
    const g = await u.c.rpc("sanad_academic_prepare", {
      _kind: "grade_save",
      _p: {
        submissionId: sub,
        rev: grade.rev,
        score: 8,
        criteria: [],
        feedback: "فحص الدور",
      },
      _school: fx.school,
      _year: fx.year,
    });
    check(
      u.role + " grade authority",
      !!(g.data as { actionId?: string })?.actionId === (u === teacher),
      g.data,
    );
  }
  // Lifetime, stale and actor boundaries. These fixtures change only synthetic rows.
  const stale = await prepare(
    teacher.c,
    "grade_save",
    {
      submissionId: sub,
      rev: grade.rev,
      score: 6,
      criteria: [],
      feedback: "معاينة قديمة",
    },
    teacherCtx,
  );
  must(
    await teacher.c.rpc("grade_submission", {
      _sub: sub,
      _score: 5,
      _criteria: [],
      _feedback: "تعديل أحدث",
      _final: true,
      _rev: grade.rev,
    }),
    "newer grade",
  );
  check(
    "stale grade cannot overwrite newer grade",
    (await execute(teacher.c, stale)).status === "failed",
  );
  const exp = await prepare(
    teacher.c,
    "homework_save",
    { id: null, d: { ...d, title: d.title + " منتهي" } },
    teacherCtx,
  );
  must(
    await admin
      .from("sanad_academic_actions")
      .update({ expires_at: "2020-01-01T00:00:00Z" })
      .eq("id", exp),
    "expire",
  );
  check("expired preview refused", (await execute(teacher.c, exp)).status === "failed");
  const revoked = await prepare(
    teacher.c,
    "homework_save",
    { id: null, d: { ...d, title: d.title + " مسحوب" } },
    teacherCtx,
  );
  must(
    await admin.from("teacher_assignments").update({ end_date: "2026-12-21" }).eq("id", assignment),
    "revoke assignment",
  );
  check(
    "assignment revocation after preview refused",
    (await execute(teacher.c, revoked)).status === "failed",
  );
  must(
    await admin.from("teacher_assignments").update({ end_date: null }).eq("id", assignment),
    "restore assignment",
  );
  check(
    "other actor cannot execute preview",
    !!(await other.c.rpc("sanad_academic_execute", { _action: edit.id })).error,
  );
  const badBranch = await owner.rpc("sanad_academic_prepare", {
    _kind: "homework_save",
    _p: { id: null, d },
    _school: fx.schools.find((s) => s !== fx.school),
    _year: fx.year,
  });
  check("school-year mismatch refused", (badBranch.data as Result)?.status === "failed");
  // A one-student promotion to the exact next catalog grade in a prepared 2027/2028 year.
  const originalFees = must(
    await admin
      .from("sf_obligations")
      .select("id,year_id,amount,kind,term")
      .eq("student_id", student),
    "original tuition",
  );
  const nextGrade = await ins(
    "grades",
    {
      school_id: fx.school,
      stage_id: (stage.grades as unknown as { stage_id: string }).stage_id,
      name: "ثاني",
      sort_order: 2,
    },
    owner,
  );
  must(
    await owner.from("grades").update({ sort_order: 1 }).eq("id", stage.grade_id),
    "source grade order",
  );
  const newYear = await ins(
    "academic_years",
    {
      school_id: fx.school,
      name: "2027/2028",
      start_date: "2027-08-01",
      end_date: "2028-07-31",
      is_current: false,
    },
    owner,
  );
  must(
    await owner.rpc("school_year_grades_set", {
      _school: fx.school,
      _year: newYear,
      _grades: [nextGrade],
    }),
    "offer next grade",
  );
  const nextSection = await ins(
    "sections",
    {
      school_id: fx.school,
      year_id: newYear,
      grade_id: nextGrade,
      name: "ترقية سند",
      capacity: 30,
    },
    owner,
  );
  const promotion = await run(owner, "promotion", {
    studentId: student,
    toYearId: newYear,
    sectionId: nextSection,
  });
  check(
    "promotion retains source and new-year records",
    must(
      await admin.from("enrollments").select("year_id,status").eq("student_id", student),
      "promotion enrollments",
    ).length === 2 &&
      must(await admin.from("promo_items").select("id").eq("student_id", student), "promotion item")
        .length === 1,
  );
  check("promotion retry not duplicated", (await execute(owner, promotion.id)).replayed === true);
  const branch = fx.schools.find((s) => s !== fx.school)!;
  const branchYear = await ins(
    "academic_years",
    {
      school_id: branch,
      name: "2026/2027 نقل",
      start_date: "2026-08-01",
      end_date: "2027-07-31",
      is_current: false,
    },
    owner,
  );
  must(
    await owner.rpc("school_year_approve", {
      _school: branch,
      _year: branchYear,
    }),
    "branch current year",
  );
  const bs = await ins("stages", { school_id: branch, name: "الابتدائية" }, owner);
  const bg = await ins("grades", { school_id: branch, stage_id: bs, name: "أول" }, owner);
  must(
    await owner.rpc("school_year_grades_set", {
      _school: branch,
      _year: branchYear,
      _grades: [bg],
    }),
    "branch grade",
  );
  const bsection = await ins(
    "sections",
    {
      school_id: branch,
      year_id: branchYear,
      grade_id: bg,
      name: "استقبال سند",
      capacity: 30,
    },
    owner,
  );
  const moving = await ins("students", {
    school_id: fx.school,
    full_name: "طالب نقل سند " + stamp,
    is_synthetic: true,
    status: "active",
  });
  await ins("enrollments", {
    school_id: fx.school,
    student_id: moving,
    section_id: section,
    year_id: fx.year,
    status: "active",
    start_date: "2026-08-01",
  });
  const transfer = await run(owner, "transfer_create", {
    studentId: moving,
    toSchoolId: branch,
    effective: today,
    reason: "نقل اصطناعي معتمد",
  });
  const transferId = transfer.r.transferId!;
  check(
    "transfer request does not move student",
    must(await admin.from("students").select("school_id").eq("id", moving).single(), "not moved")
      .school_id === fx.school,
  );
  const t = must(
    await admin.from("ad_transfers").select("rev").eq("id", transferId).single(),
    "transfer",
  );
  const accepted = await run(
    owner,
    "transfer_accept",
    { transferId, rev: t.rev, sectionId: bsection, note: "قبول اصطناعي" },
    { ...ctx, schoolId: branch, yearId: branchYear },
  );
  check(
    "acceptance keeps same ID and moves once",
    must(await admin.from("students").select("school_id").eq("id", moving).single(), "moved")
      .school_id === branch &&
      must(
        await admin
          .from("enrollments")
          .select("id")
          .eq("student_id", moving)
          .eq("school_id", branch)
          .eq("status", "active"),
        "receiver",
      ).length === 1,
  );
  check(
    "transfer acceptance replay preserved",
    (await execute(owner, accepted.id)).replayed === true,
  );
  check(
    "no fee duplication for academic student",
    JSON.stringify(
      must(
        await admin
          .from("sf_obligations")
          .select("id,year_id,amount,kind,term")
          .eq("student_id", student),
        "preserved fees",
      ),
    ) === JSON.stringify(originalFees),
  );
  check(
    "zero Wafeq operations",
    must(await admin.from("wf_operations").select("id").in("school_id", fx.schools), "no wafeq")
      .length === 0,
  );
  fx.writes = {
    course,
    hw,
    ex,
    student,
    teacher: { id: teacher.id, email: teacher.email },
    sheet,
    slot,
    newYear,
    nextSection,
    branch,
    branchYear,
    transferId,
  };
  save();
  console.log("RESULT", passed, "passed,", failed, "failed");
} catch (e) {
  failed++;
  console.error("WRITE-E2E-ERROR", e);
  console.log("RESULT", passed, "passed,", failed, "failed");
} finally {
  save();
}
process.exitCode = failed ? 1 : 0;
