import "./lib/user-pool.ts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { runSanadTool, type SanadContext } from "../src/lib/sanad-tools.server";
import { runSanadAgent } from "../src/lib/sanad-agent.server";
import { isConnectionTestBackend } from "../src/lib/connection-test-policy";
if (!isConnectionTestBackend(process.env["SUPABASE_URL"])) throw Error("Test backend only");
const url = process.env["SUPABASE_URL"]!,
  key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
const admin = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const tracker = new TestRun(admin, "sanad-services");
const path = "/tmp/browser/sanad-services/fixture.json";
const must = <T>(r: { data: T; error: { message: string } | null }, label = "RPC"): T => {
  if (r.error) throw Error(label + ": " + r.error.message);
  return r.data;
};
let count = 0;
const check = (label: string, ok: boolean) => {
  if (!ok) throw Error(label);
  count++;
  console.log("PASS", label);
};
const object = (v: unknown) => v as Record<string, unknown>;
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
if (process.argv.includes("--teardown")) {
  const f = JSON.parse(readFileSync(path, "utf8")) as {
    orgs: string[];
    schools: string[];
    users: string[];
  };
  f.schools.forEach((s) => tracker.addSchool(s));
  f.users.forEach((u) => tracker.addUser(u));
  await tracker.deleteNotifications();
  for (const org of f.orgs) await tracker.purgeOrg(org);
  for (const u of f.users) await admin.auth.admin.deleteUser(u);
  console.log("SERVICES_FIXTURE_REMOVED");
  process.exit(0);
}
const orgs: string[] = [];
let keep = false;
async function user(tag: string) {
  const email = `sanad-services-${tag}-${Date.now()}@rikaz.test`,
    password = crypto.randomUUID();
  const u = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  tracker.addUser(u.user.id);
  const db = client();
  must(await db.auth.signInWithPassword({ email, password }));
  return { db, id: u.user.id, email, password };
}
try {
  const owner = await user("owner"),
    counselor = await user("counselor"),
    teacher = await user("teacher"),
    vice = await user("vice"),
    foreign = await user("foreign");
  const org = must(
    await owner.db.rpc("create_organization", {
      _org_name: "اختبار سند للبدلاء والإرشاد",
      _school_name: "مدرسة سند للخدمات",
    }),
  ) as string;
  orgs.push(org);
  const school = must(await owner.db.from("schools").select("id").eq("org_id", org).single())
    .id as string;
  tracker.addSchool(school);
  const otherOrg = must(
    await foreign.db.rpc("create_organization", {
      _org_name: "اختبار سند الآخر",
      _school_name: "مدرسة أخرى",
    }),
  ) as string;
  orgs.push(otherOrg);
  const otherSchool = must(
    await foreign.db.from("schools").select("id").eq("org_id", otherOrg).single(),
  ).id as string;
  tracker.addSchool(otherSchool);
  const branch = must(
    await owner.db.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "فرع سند الثاني",
    }),
  );
  const branchId = typeof branch === "string" ? branch : String(object(branch)["id"]);
  if (!branchId || branchId === "undefined") throw Error("branch identity");
  tracker.addSchool(branchId);
  for (const [u, role] of [
    [counselor, "counselor"],
    [teacher, "teacher"],
    [vice, "vice_principal"],
  ] as const)
    must(
      await admin
        .from("memberships")
        .insert({ user_id: u.id, org_id: org, school_id: school, role }),
    );
  must(
    await admin.rpc("_test_sandbox_register", {
      _org: org,
      _label: "sanad-services",
    }),
  );
  const today = must(await owner.db.rpc("school_today", {})) as string,
    dow = new Date(today + "T12:00:00Z").getUTCDay();
  const tomorrow = new Date(Date.parse(today + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
  async function ins(table: string, p: Record<string, unknown>, db: SupabaseClient = owner.db) {
    return object(
      must(
        await db
          .from(table)
          .insert({ school_id: school, ...p })
          .select(table === "teachers" ? "id,full_name" : "*")
          .single(),
        table,
      ),
    );
  }
  const year = String(
    (
      await ins("academic_years", {
        name: "2026/2027",
        start_date: "2026-08-01",
        end_date: "2027-07-31",
        is_current: true,
      })
    )["id"],
  );
  must(await owner.db.rpc("school_year_approve", { _school: school, _year: year }));
  const term = await ins("terms", {
    year_id: year,
    name: "الفصل الدراسي الأول",
    start_date: "2026-08-01",
    end_date: "2027-07-31",
  });
  const stage = await ins("stages", { name: "المتوسطة" }),
    grade = await ins("grades", { stage_id: stage["id"], name: "أول" });
  must(
    await owner.db.rpc("school_year_structure_add", {
      _school: school,
      _year: year,
      _kind: "stage",
      _name: "المتوسطة",
      _stage: null,
      _order: 0,
    }),
  );
  must(
    await owner.db.rpc("school_year_structure_add", {
      _school: school,
      _year: year,
      _kind: "grade",
      _name: "أول",
      _stage: stage["id"],
      _order: 0,
    }),
  );
  const section = await ins("sections", {
    year_id: year,
    term_id: term["id"],
    grade_id: grade["id"],
    name: "أ",
    capacity: 20,
  });
  const sectionB = await ins("sections", {
    year_id: year,
    term_id: term["id"],
    grade_id: grade["id"],
    name: "ب",
    capacity: 20,
  });
  const student = await ins(
    "students",
    {
      full_name: "طالب الخدمات الاصطناعي",
      csmart_no: "88001",
      is_synthetic: true,
    },
    admin,
  );
  must(
    await admin.from("enrollments").insert({
      school_id: school,
      year_id: year,
      section_id: section["id"],
      student_id: student["id"],
      status: "active",
    }),
  );
  const absent = await ins(
      "teachers",
      { full_name: "معلم غائب اصطناعي", user_id: teacher.id, status: "active" },
      admin,
    ),
    free = await ins("teachers", { full_name: "معلم بديل متاح", status: "active" }, admin),
    busy = await ins("teachers", { full_name: "معلم مشغول", status: "active" }, admin);
  await ins("school_day_settings", { study_days: [0, 1, 2, 3, 4] });
  const period = await ins("periods", {
    name: "الحصة الأولى",
    sort_order: 1,
    start_time: "07:00",
    end_time: "07:45",
    kind: "lesson",
  });
  const subject = await ins("subjects", { name: "علوم سند" });
  const course = await ins("courses", {
    year_id: year,
    section_id: section["id"],
    subject_id: subject["id"],
    weekly_periods: 1,
  });
  const courseB = await ins("courses", {
    year_id: year,
    section_id: sectionB["id"],
    subject_id: subject["id"],
    weekly_periods: 1,
  });
  for (const [c, t] of [
    [course, absent],
    [courseB, busy],
  ]) {
    const a = await ins(
      "teacher_assignments",
      { course_id: c!["id"], teacher_id: t!["id"], start_date: "2026-08-01" },
      admin,
    );
    must(await owner.db.rpc("decide_assignment", { _id: a["id"], _approve: true }));
  }
  const tt = await ins("timetables", {
    year_id: year,
    name: "جدول خدمات سند",
    created_by: owner.id,
  });
  const slot = await ins("timetable_slots", {
    timetable_id: tt["id"],
    day: dow,
    period_id: period["id"],
    course_id: course["id"],
    section_id: section["id"],
    teacher_id: absent["id"],
  });
  await ins("timetable_slots", {
    timetable_id: tt["id"],
    day: dow,
    period_id: period["id"],
    course_id: courseB["id"],
    section_id: sectionB["id"],
    teacher_id: busy["id"],
  });
  must(
    await owner.db.rpc("publish_timetable", {
      _id: tt["id"],
      _effective_from: today,
    }),
  );
  must(await owner.db.rpc("tt_activate", { _id: tt["id"] }));
  const absence = must(
    await owner.db.rpc("record_absence", {
      _teacher: absent["id"],
      _date: today,
      _note: "غياب اصطناعي",
    }),
  ) as string;
  const ctx: SanadContext = {
    orgId: org,
    userId: owner.id,
    schoolId: school,
    yearId: year,
    roleLabel: "مدير النظام",
  };
  const ctxFor = (id: string) => ({
    ...ctx,
    userId: id,
    roleLabel: "اختبار صلاحية",
  });
  const read = async (db: SupabaseClient, name: string, p: Record<string, unknown>) =>
    object(
      (await runSanadTool(db, name, p, ctxFor((await db.auth.getUser()).data.user!.id))).output,
    );
  const prep = async (db: SupabaseClient, kind: string, p: Record<string, unknown>) => {
    const out = await runSanadTool(
      db,
      `prepare_${kind}`,
      p,
      ctxFor((await db.auth.getUser()).data.user!.id),
    );
    if (!out.action || !("kind" in out.action) || out.action.kind !== "academic")
      throw Error("no preview " + kind);
    return out.action;
  };
  const execute = async (db: SupabaseClient, id: string) =>
    object(must(await db.rpc("sanad_academic_execute", { _action: id })));
  const modelPrepare = async (
    db: SupabaseClient,
    kind: string,
    payload: Record<string, unknown>,
  ) => {
    const actor = (await db.auth.getUser()).data.user!.id;
    const reply = await runSanadAgent(
      db,
      [
        {
          role: "user",
          text: `جهز معاينة فقط باستخدام prepare_${kind} بهذه القيم دون تغيير أو تخمين: ${JSON.stringify(payload)}. السجلات من اختبار معزول. اقرأ الهوية والإصدار عند الحاجة ثم توقف عند المعاينة.`,
        },
      ],
      ctxFor(actor),
    );
    if (!reply.action)
      console.log("MODEL_DIAGNOSTIC", kind, reply.text, JSON.stringify(reply.tools));
    check(
      "real Gemini prepares " + kind,
      !!reply.action &&
        "operation" in reply.action &&
        reply.action.operation === kind &&
        reply.tools.some((t) => t.name === `prepare_${kind}` && t.status === "completed"),
    );
    return reply.action!;
  };
  const denied = async (label: string, fn: () => Promise<unknown>) => {
    let refused = false;
    try {
      await fn();
    } catch {
      refused = true;
    }
    check(label, refused);
  };
  check(
    "populated active published timetable",
    must(await owner.db.from("timetable_slots").select("id").eq("timetable_id", tt["id"]))
      .length === 2,
  );
  check(
    "absence identifies a real uncovered period",
    (await read(owner.db, "substitute_needs", { date: today }))["needsSubstitute"] === 1,
  );
  const available = await read(owner.db, "substitute_available", {
    slotId: slot["id"],
    date: today,
    query: "",
  });
  check(
    "available teacher returned and busy teacher excluded",
    (available["teachers"] as Array<Record<string, unknown>>).some(
      (t) => t["teacher_id"] === free["id"],
    ) &&
      !(available["teachers"] as Array<Record<string, unknown>>).some(
        (t) => t["teacher_id"] === busy["id"],
      ),
  );
  const assign = {
    absenceId: absence,
    slotId: slot["id"],
    teacherId: free["id"],
    reason: "تغطية الغياب التجريبي",
  };
  await denied("conflicting teacher assignment refused", () =>
    prep(owner.db, "substitute_assign", { ...assign, teacherId: busy["id"] }),
  );
  await denied("teacher cannot assign a substitute", () =>
    prep(teacher.db, "substitute_assign", assign),
  );
  check(
    "vice has native substitute authority",
    must(await vice.db.rpc("can_manage_school", { _school: school })) === true,
  );
  const vicePreview = await prep(vice.db, "substitute_assign", assign);
  check(
    "Sanad preserves native vice substitution authority",
    vicePreview.operation === "substitute_assign",
  );
  const baseAttempt = await vice.db
    .from("timetable_slots")
    .update({ day: (dow + 1) % 5 })
    .eq("id", slot["id"])
    .select("id");
  check(
    "vice cannot edit the published base timetable",
    !!baseAttempt.error || (baseAttempt.data ?? []).length === 0,
  );
  must(
    await admin
      .from("memberships")
      .update({ is_active: false })
      .eq("user_id", vice.id)
      .eq("org_id", org),
  );
  check(
    "revoked vice cannot confirm substitution",
    (await execute(vice.db, vicePreview.actionId))["status"] === "failed",
  );
  must(
    await admin
      .from("memberships")
      .update({ is_active: true })
      .eq("user_id", vice.id)
      .eq("org_id", org),
  );
  await denied("foreign user cannot prepare", () => prep(foreign.db, "substitute_assign", assign));
  const response = await runSanadAgent(
    owner.db,
    [
      {
        role: "user",
        text: `جهز معاينة تكليف البديل فقط باستخدام prepare_substitute_assign بالقيم التالية دون تغييرها: ${JSON.stringify(assign)}. استخدم القراءة للتحقق؛ لا تنفذ.`,
      },
    ],
    ctx,
  );
  check(
    "real Gemini prepares a native substitute assignment",
    response.action !== null &&
      "operation" in response.action &&
      response.action.operation === "substitute_assign" &&
      response.tools.some(
        (t) => t.name === "prepare_substitute_assign" && t.status === "completed",
      ),
  );
  const assignment = object(await execute(owner.db, response.action!.actionId!));
  check("independent confirmation assigns", assignment["status"] === "succeeded");
  check(
    "saved substitution names selected teacher",
    must(
      await owner.db
        .from("substitutions")
        .select("substitute_teacher_id,status")
        .eq("id", assignment["substitutionId"])
        .single(),
    ).substitute_teacher_id === free["id"],
  );
  check(
    "retry same action replays",
    (await execute(owner.db, response.action!.actionId!))["replayed"] === true,
  );
  check(
    "single substitution after replay",
    must(await admin.from("substitutions").select("id").eq("absence_id", absence)).length === 1,
  );
  check(
    "base timetable remains unchanged",
    must(await owner.db.from("timetable_slots").select("teacher_id").eq("id", slot["id"]).single())
      .teacher_id === absent["id"],
  );
  const cancel = {
    substitutionId: assignment["substitutionId"],
    reason: "انتهاء التجربة",
  };
  const cancelled = await modelPrepare(owner.db, "substitute_cancel", cancel);
  check(
    "preview does not cancel",
    must(
      await owner.db
        .from("substitutions")
        .select("status")
        .eq("id", assignment["substitutionId"])
        .single(),
    ).status === "active",
  );
  check(
    "confirmed cancellation saved",
    (await execute(owner.db, cancelled.actionId))["status"] === "succeeded",
  );
  check(
    "cancelled state read back",
    must(
      await owner.db
        .from("substitutions")
        .select("status")
        .eq("id", assignment["substitutionId"])
        .single(),
    ).status === "cancelled",
  );
  // Ready confidential case uses the unchanged native service, not an assistant table writer.
  const caseData = {
    kind: "case",
    status: "open",
    student_id: student["id"],
    category: "behavioral",
    title: "حالة سند الاصطناعية",
    description: "يحتاج دعمًا في الانتظام الدراسي صباحًا",
    record_date: today,
    goals: ["الانتظام الصباحي"],
    plan: {
      source: "observation",
      facts: "تأخر أربع مرات",
      statements: "تأخر وسيلة النقل",
      assessment: "يحتاج تنظيم الوصول والمتابعة",
      track: "school",
      goal_details: [
        {
          actions: "جلسة فردية أسبوعية",
          owner: "الموجّه",
          due: tomorrow,
          indicator: "انتظام الحضور أربعة أسابيع",
        },
      ],
    },
  };
  const caseId = must(
    await counselor.db.rpc("edu_save", {
      _school: school,
      _id: null,
      _rev: null,
      _p: caseData,
    }),
  ) as string;
  check(
    "complete native case is open",
    object(must(await counselor.db.rpc("edu_detail", { _id: caseId })))["status"] === "open",
  );
  const caseRead = await read(counselor.db, "guidance_record", { id: caseId });
  check(
    "AI gets goals without confidential plans or notes",
    !JSON.stringify(caseRead).includes("تأخر وسيلة النقل") &&
      !JSON.stringify(caseRead).includes("assessment") &&
      Array.isArray(object(caseRead["record"])["goals"]),
  );
  for (const [u, label] of [
    [teacher, "teacher"],
    [vice, "vice"],
    [foreign, "foreign"],
  ] as const)
    await denied(label + " cannot read confidential case", () =>
      read(u.db, "guidance_record", { id: caseId }),
    );
  const session = {
    caseId,
    status: "planned",
    date: tomorrow,
    startTime: "09:30",
    place: "مكتب التوجيه",
    activity: "متابعة الانتظام الصباحي",
    achieved: "",
    note: "",
    nextStep: "",
    goalIndex: 0,
  };
  for (const [u, label] of [
    [teacher, "teacher"],
    [vice, "vice"],
    [foreign, "foreign"],
  ] as const)
    await denied(label + " cannot prepare session", () =>
      prep(u.db, "guidance_session_save", session),
    );
  const sessionPreview = await prep(counselor.db, "guidance_session_save", session);
  check(
    "preview has no session side effect",
    (object(must(await counselor.db.rpc("edu_detail", { _id: caseId })))["sessions"] as unknown[])
      .length === 0,
  );
  const scheduled = await execute(counselor.db, sessionPreview.actionId);
  check("session saved on independent confirmation", scheduled["status"] === "succeeded");
  const sid = (scheduled["sessionIds"] as string[])[0]!;
  check(
    "appointment has exact date and activity",
    (
      object(must(await counselor.db.rpc("edu_detail", { _id: caseId })))["sessions"] as Array<
        Record<string, unknown>
      >
    ).some(
      (s) =>
        s["id"] === sid && s["session_date"] === tomorrow && s["activity"] === session.activity,
    ),
  );
  check(
    "session replay returns original",
    (await execute(counselor.db, sessionPreview.actionId))["replayed"] === true,
  );
  const record = {
    sessionId: sid,
    d: {
      status: "cancelled",
      reason: "ظرف اختبار اصطناعي",
      activity: "",
      achieved: "",
      note: "",
      next_step: "",
    },
  };
  const recordPreview = await modelPrepare(counselor.db, "guidance_session_record", record);
  check(
    "appointment result recorded",
    (await execute(counselor.db, recordPreview.actionId))["status"] === "succeeded",
  );
  await denied("recorded sessions remain immutable", () =>
    prep(counselor.db, "guidance_session_record", record),
  );
  const rev = object(must(await counselor.db.rpc("edu_detail", { _id: caseId })))["rev"];
  const follow = {
    caseId,
    rev,
    goalIndex: 0,
    progress: "partial",
    note: "تحسن الانتظام مع بقاء تأخر واحد هذا الأسبوع",
  };
  const fp = await modelPrepare(counselor.db, "guidance_follow", follow);
  check(
    "follow-up confirmed",
    (await execute(counselor.db, fp.actionId))["status"] === "succeeded",
  );
  check(
    "progress and evidence persist",
    (
      object(must(await counselor.db.rpc("edu_detail", { _id: caseId })))["followups"] as Array<
        Record<string, unknown>
      >
    ).some((f) => f["progress"] === "partial" && f["note"] === follow.note),
  );
  await denied("stale revision refused", () => prep(counselor.db, "guidance_follow", follow));
  const liveRev = object(must(await counselor.db.rpc("edu_detail", { _id: caseId })))["rev"];
  const stale = await prep(counselor.db, "guidance_follow", {
    ...follow,
    rev: liveRev,
    note: "معاينة قبل تعديل الحالة",
  });
  must(
    await counselor.db.rpc("edu_case_follow", {
      _id: caseId,
      _rev: liveRev,
      _p: {
        goal_index: 0,
        progress: "partial",
        note: "تغيير أصلي بعد المعاينة",
      },
    }),
  );
  check(
    "changed case invalidates preview",
    (await execute(counselor.db, stale.actionId))["status"] === "failed",
  );
  const revoked = await prep(counselor.db, "guidance_session_save", session);
  must(
    await admin
      .from("memberships")
      .update({ is_active: false })
      .eq("user_id", counselor.id)
      .eq("org_id", org),
  );
  check(
    "permission revoked after preview blocks execution",
    (await execute(counselor.db, revoked.actionId))["status"] === "failed",
  );
  await denied("revoked counselor cannot read", () =>
    read(counselor.db, "guidance_record", { id: caseId }),
  );
  must(
    await admin
      .from("memberships")
      .update({ is_active: true })
      .eq("user_id", counselor.id)
      .eq("org_id", org),
  );
  const otherYear = must(
    await owner.db
      .from("academic_years")
      .insert({
        school_id: branchId,
        name: "2026/2027",
        start_date: "2026-08-01",
        end_date: "2027-07-31",
        is_current: true,
      })
      .select("id")
      .single(),
  ).id as string;
  must(
    await owner.db.rpc("school_year_approve", {
      _school: branchId,
      _year: otherYear,
    }),
  );
  const branchCtx = { ...ctx, schoolId: branchId, yearId: otherYear };
  await denied("owner cannot move case to another selected branch", () =>
    runSanadTool(owner.db, "prepare_guidance_session_save", session, branchCtx),
  );
  await denied("owner cannot cancel other branch substitution", () =>
    runSanadTool(owner.db, "prepare_substitute_cancel", cancel, branchCtx),
  );
  const referral = {
    referralId: null,
    rev: null,
    studentId: student["id"],
    status: "draft",
    title: "إحالة سند الاصطناعية",
    description: "ملاحظة واقعية عن تأخر الطالب خلال الأسبوع",
    category: "academic",
    date: today,
    observedOn: today,
    priorSupport: "حديث فردي",
  };
  const rp = await modelPrepare(teacher.db, "guidance_referral_save", referral);
  const rr = await execute(teacher.db, rp.actionId);
  check("assigned teacher creates native draft referral", rr["status"] === "succeeded");
  const referralId = rr["guidanceId"] as string,
    ref = object(must(await teacher.db.rpc("edu_detail", { _id: referralId })));
  const resend = await modelPrepare(teacher.db, "guidance_referral_save", {
    ...referral,
    referralId,
    rev: ref["rev"],
    status: "sent",
  });
  check(
    "teacher updates and sends referral",
    (await execute(teacher.db, resend.actionId))["status"] === "succeeded",
  );
  check(
    "teacher limited detail hides plans and case links",
    object(must(await teacher.db.rpc("edu_detail", { _id: referralId })))["limited"] === true,
  );
  const modelSession = await runSanadAgent(
    counselor.db,
    [
      {
        role: "user",
        text: `اقرأ الحالة ثم جهز جلسة إرشادية فقط باستخدام prepare_guidance_session_save بهذه القيم: ${JSON.stringify({ ...session, status: "done", date: today, activity: "مراجعة خطة الانتظام", note: "ملاحظة اصطناعية مدخلة من المستخدم", achieved: "حضر الجلسة", nextStep: "متابعة الأسبوع القادم" })}. لا تخمن خطة أو ملاحظة ولا تنفذ.`,
      },
    ],
    ctxFor(counselor.id),
  );
  check(
    "real Gemini prepares counseling session",
    modelSession.action !== null &&
      "operation" in modelSession.action &&
      modelSession.action.operation === "guidance_session_save",
  );
  check(
    "real-model session confirmed and persisted",
    (await execute(counselor.db, modelSession.action!.actionId!))["status"] === "succeeded",
  );
  const hashed = must(
    await admin
      .from("sanad_academic_actions")
      .select("before_state")
      .eq("id", modelSession.action!.actionId!)
      .single(),
  );
  check(
    "preview state contains fingerprint not confidential plan",
    JSON.stringify(hashed.before_state).includes("fingerprint") &&
      !JSON.stringify(hashed.before_state).includes("assessment"),
  );
  check(
    "zero financial collections",
    must(await admin.from("sf_collections").select("id").eq("school_id", school)).length === 0,
  );
  check(
    "zero Wafeq operations",
    must(await admin.from("wf_operations").select("id").in("school_id", [school, branchId]))
      .length === 0,
  );
  check(
    "successful writes audited",
    must(await admin.from("sanad_audit").select("tool,result").eq("org_id", org)).filter(
      (r) => r.tool.endsWith(".execute") && r.result === "completed",
    ).length >= 8,
  );
  console.log(`SERVICES_E2E ${count}/${count}`);
  if (process.argv.includes("--keep")) {
    mkdirSync("/tmp/browser/sanad-services", { recursive: true });
    writeFileSync(
      path,
      JSON.stringify(
        {
          orgs,
          schools: [...tracker.schools],
          users: [...tracker.users],
          org,
          school,
          year,
          owner: { id: owner.id, email: owner.email, password: owner.password },
          counselor: {
            id: counselor.id,
            email: counselor.email,
            password: counselor.password,
          },
          caseId,
          slotId: slot["id"],
          teacherId: free["id"],
          absenceId: absence,
          today,
          tomorrow,
          session,
          assign,
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    keep = true;
  }
} finally {
  if (!keep) {
    await tracker.deleteNotifications();
    for (const org of orgs) await tracker.purgeOrg(org);
    for (const id of tracker.users) await admin.auth.admin.deleteUser(id);
  }
}
