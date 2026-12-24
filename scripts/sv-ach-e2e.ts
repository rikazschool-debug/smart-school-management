import "./lib/user-pool.ts";
// Supervision library: الخطة الشاملة لتحسين مستوى التحصيل الدراسي (reference pages 14–32) on the TEST database only.
// Synthetic svach- accounts: owner adopts the eight new base templates → each form is opened, gated on required
// fields, filled, submitted, and approved where the template asks for approval; table rows round-trip; strangers refused.
// Run: NODE_PATH=node_modules bun scripts/sv-ach-e2e.ts [--keep]   [--teardown removes svach- data]
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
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
if (!URL?.includes("czoaudsfbinpkwqsmhrd")) throw Error("test DB only");
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const serviceUrl = process.env["SUPABASE_URL"],
  serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!serviceUrl?.includes("czoaudsfbinpkwqsmhrd") || !serviceKey)
  throw Error("test service DB only");
const admin = createClient(serviceUrl, serviceKey, {
  auth: { persistSession: false },
});
const run = Date.now(),
  pw = "Svach-" + crypto.randomUUID();
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e: unknown = "") => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e).slice(0, 300));
};
const must = <T>(r: { data: T; error: unknown }, what: string): T => {
  if (r.error) throw new Error(what + ": " + JSON.stringify(r.error));
  return r.data;
};

// CJK / fullwidth ranges: the only non-Arabic characters that ever slipped into a label were Chinese.
const CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;

const KEYS = [
  "achievement_plan",
  "achievement_diagnosis",
  "enrichment_tracking",
  "remedial_student_card",
  "achievement_change_card",
  "results_decision_log",
  "achievement_final_report",
  "trip_report",
] as const;
type Key = (typeof KEYS)[number];

// Valid data for every required field of each template, written from the reference rows.
const DATA: Record<Key, Record<string, unknown>> = {
  achievement_plan: {
    plan_teacher: "أ. نورة المعلمة",
    plan_subject: "علوم — ثاني",
    plan_school: "مدرسة التوصيات",
    plan_from: "2026-12-06",
    plan_to: "2027-02-25",
    plan_extend: "نعم",
    plan_vision:
      "بيئة تعليمية محفزة تضمن تحسن مستويات التحصيل لجميع الطلاب وتنمية قدراتهم وفق إمكاناتهم.",
    plan_mission: "برامج علاجية وإثرائية مبنية على نتائج التقويم والتشخيص مع متابعة أثرها دوريا.",
    plan_goals: [
      {
        goal: "رفع تحصيل منخفضي الأداء",
        indicator: "نتيجة الاختبار البعدي",
        baseline: "45",
        target: "70",
      },
    ],
    plan_diagnosis: {
      picked: [
        "تحليل نتائج الاختبارات السابقة والفصلية",
        "تنفيذ اختبار تشخيصي في المهارات والمعارف الأساسية",
      ],
    },
    plan_classes: [
      {
        c0: "منخفضو التحصيل",
        c1: "لم يحققوا الحد الأدنى من إتقان المهارات الأساسية",
        c2: "6",
        c3: "طالب ١، طالب ٢",
      },
    ],
    plan_remedial: {
      picked: ["تحديد المهارات الأساسية غير المتقنة", "إعداد خطة علاجية فردية"],
    },
    plan_remedial_notes: "حصتان علاجيتان أسبوعيا مع تغذية راجعة فورية وإعادة تقويم بعد كل مرحلة.",
    plan_enrichment: {
      picked: ["التعلم القائم على المشروعات", "مهام التحدي المتدرج"],
    },
    plan_enrichment_notes: "مشروع تطبيقي شهري ومهام تحدي بمستويين لكل وحدة.",
    plan_measure: {
      picked: ["القياس القبلي", "القياس التكويني المرحلي", "القياس البعدي"],
    },
    plan_measure_notes: "اختبار تشخيصي، بطاقات رصد التغير، اختبار بعدي من نفس سلّم التقدير.",
    plan_duties: [
      "إجراء التشخيص وتحليل النتائج",
      "إعداد الخطط العلاجية والإثرائية",
      "توثيق الأثر بعد كل تدخل",
    ],
  },
  achievement_diagnosis: {
    diag_subject: "علوم",
    diag_class: "ثاني/أ",
    diag_teacher: "أ. نورة المعلمة",
    diag_date: "2026-12-06",
    diag_table: [
      {
        c0: "طالب ١",
        c1: "38",
        c2: "الكسور، التراكيز",
        c3: "منخفض",
        c4: "علاجي",
      },
      { c0: "طالب ٢", c1: "72", c2: "قراءة النتائج", c3: "متوسط", c4: "تعزيز" },
      { c0: "طالب ٣", c1: "95", c2: "لا شيء", c3: "مرتفع", c4: "إثرائي" },
    ],
    diag_summary: "أكثر الفجوات تكرارا: الكسور وقراءة النتائج، وهي أساس التدخل العلاجي.",
  },
  enrichment_tracking: {
    enr_subject: "علوم",
    enr_class: "ثاني/أ",
    enr_teacher: "أ. نورة المعلمة",
    enr_period: "الفصل الأول",
    enr_table: [
      {
        c0: "طالب ٣",
        c1: "بحث علمي",
        c2: "البحث والاستقصاء",
        c3: "متميز",
        c4: "أنجز التقرير قبل الموعد",
      },
    ],
    enr_notes: "يحتاج مهمة تحدي أعلى في الوحدة القادمة.",
  },
  remedial_student_card: {
    rem_student: "طالب ١",
    rem_class: "ثاني/أ",
    rem_subject: "علوم",
    rem_table: [
      {
        c0: "الكسور",
        c1: "2 من 5",
        c2: "بطاقات عمل + تصحيح فوري",
        c3: "4 من 5",
        c4: "تحسن بعد أسبوعين",
      },
    ],
    rem_notes: "استمر التدخل حتى إتقان المهارة.",
  },
  achievement_change_card: {
    chg_subject: "علوم",
    chg_class: "ثاني/أ",
    chg_period: "الفصل الأول",
    chg_table: [
      {
        c0: "طالب ١",
        c1: "38",
        c2: "49",
        c3: "58",
        c4: "66",
        c5: "28",
        c6: "تحسن واضح",
      },
    ],
    chg_notes: "التحسن واضح ويستمر التدخل حتى الإتقان.",
  },
  results_decision_log: {
    dec_cases: {
      picked: ["تحسن واضح — فاعلية التدخل التعليمي — الاستمرار والانتقال لمستوى أعلى"],
    },
    dec_table: [
      {
        c0: "تحسن واضح",
        c1: "فاعلية التدخل التعليمي",
        c2: "الاستمرار والانتقال لمستوى أعلى",
      },
    ],
    dec_decision: "الاستمرار على نفس الخطة مع رفع مستوى مهام التحدي.",
  },
  achievement_final_report: {
    fr_teacher: "أ. نورة المعلمة",
    fr_subject: "علوم — ثاني",
    fr_remedial_count: "6",
    fr_enrichment_count: "3",
    fr_period: "الفصل الأول",
    fr_remedial: "تحسن مستوى 5 طلاب، أتقن 4 المهارات المستهدفة، ويحتاج 2 استمرار التدخل.",
    fr_enrichment: "شارك 3 طلاب في مشروعين، وأبرز المهارات: البحث والاستقصاء والتفكير الناقد.",
    fr_changes: "ارتفعت المشاركة الصفية وقلّ الأخطاء المتكررة في الكسور.",
    fr_difficulties: "ضيق زمن الحصص العلاجية.",
    fr_recs: "تخصيص حصة إضافية أسبوعيا وتوسيع برنامج الإثراء.",
    fr_teacher_sign: { name: "أ. نورة المعلمة", date: "2027-02-25" },
    fr_principal_sign: { name: "مديرة المدرسة", date: "2027-02-26" },
  },
  trip_report: {
    tr_student: "طالب ١",
    tr_class: "ثاني/أ",
    tr_trip: "رحلة علمية للمختبر",
    tr_date: "2027-01-15",
    tr_saw: "١- تجارب فيزيائية حيّة\n٢- مختبرا الكيمياء\n٣- قاعة العروض العلمية",
    tr_learned: "١- كيف تُقاس الكثافة\n٢- العمل ضمن فريق\n٣- توثيق النتائج",
    tr_adjust: "١- وقت أطول للتجربة\n٢- شرح مبسط للمفاهيم\n٣- رحلة أطول",
    tr_sign: { name: "ولي أمر طالب ١", date: "2027-01-16" },
  },
};
// Templates whose approval stage the principal must clear (spec.approve === "principal").
const NEEDS_APPROVAL: Key[] = ["achievement_plan", "achievement_final_report"];

async function teardown() {
  const uids: string[] = [];
  for (let page = 1; ; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    const us = data?.users ?? [];
    us.filter((u) => u.email?.startsWith("svach-")).forEach((u) => uids.push(u.id));
    if (us.length < 1000) break;
  }
  if (!uids.length) return console.log("nothing to clean");
  const { data: os } = await admin
    .from("organizations")
    .select("id")
    .in("created_by", uids)
    .like("name", "مؤسسة أثر التحصيل %");
  const tr = new TestRun(admin, "sv-ach-e2e");
  uids.forEach((u) => tr.addUser(u));
  for (const o of os ?? []) {
    const { data: ss } = await admin.from("schools").select("id").eq("org_id", o.id);
    const sids = (ss ?? []).map((x) => x.id);
    sids.forEach((x) => tr.addSchool(x));
    for (const t of ["sv_events", "sv_scheduled_visits"])
      await admin.from(t).delete().eq("org_id", o.id);
    const { data: rs } = await admin.from("sv_records").select("id").eq("org_id", o.id);
    if (rs?.length) {
      await admin
        .from("sv_record_versions")
        .delete()
        .in(
          "record_id",
          rs.map((r) => r.id),
        );
      await admin
        .from("sv_record_links")
        .delete()
        .in(
          "record_id",
          rs.map((r) => r.id),
        );
    }
    for (const t of ["sv_records", "sv_delegations", "sv_assignments", "sv_forms"])
      await admin.from(t).delete().eq("org_id", o.id);
    await admin.from("evt_items").delete().eq("org_id", o.id);
    if (sids.length) {
      await admin.from("edu_records").delete().in("school_id", sids);
      await admin.from("supervisor_teachers").delete().in("school_id", sids);
    }
    await admin.from("perm_overrides").delete().eq("org_id", o.id);
  }
  await tr.deleteNotifications();
  for (const o of os ?? []) await tr.purgeOrg(o.id);
  for (const u of uids) await admin.auth.admin.deleteUser(u);
  console.log(`removed ${uids.length} users, ${os?.length ?? 0} orgs`);
}
async function user(tag: string, name: string) {
  const email = `svach-${tag}-${run}@rikaz.test`;
  must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: name },
    }),
    "user " + tag,
  );
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  if (!s.data.user) throw Error("No test session");
  await admin.from("profiles").upsert({ id: s.data.user.id, full_name: name });
  return { c, email, id: s.data.user.id };
}

async function main() {
  const owner = await user("owner", "مدير نظام الأثر"),
    sup = await user("sup", "أ. سلمى المشرفة"),
    t1 = await user("t1", "أ. نورة المعلمة"),
    t2 = await user("t2", "أ. هند معلمة أخرى"),
    pr = await user("pr", "مديرة المدرسة"),
    out = await user("out", "زائر من خارج المجموعة");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `مؤسسة أثر التحصيل ${run}`,
      _school_name: "مدرسة التوصيات",
    }),
    "org",
  ) as string;
  const A = must(await owner.c.from("schools").select("id").eq("org_id", org).single(), "school")
    .id as string;
  const ins = async (t: string, v: unknown) =>
    must(
      await acadClient(t, t === "teachers" ? admin : owner.c, owner.c)
        .from(t)
        .insert(await acadRow(owner.c, t, { ...v, school_id: A }))
        .select()
        .single(),
      t,
    );
  const year = await ins("academic_years", {
    name: "1448",
    start_date: "2026-08-20",
    end_date: "2027-06-10",
    is_current: true,
  });
  const term = await ins("terms", {
    year_id: year.id,
    name: "الأول",
    start_date: "2026-08-20",
    end_date: "2027-01-10",
  });
  const stage = await ins("stages", { name: "المتوسطة" });
  const grade = await ins("grades", { name: "ثاني", stage_id: stage.id });
  must(
    await owner.c.rpc("school_year_grades_set", {
      _school: A,
      _year: year.id,
      _grades: [grade.id],
    }),
    "offered grades",
  );
  const sec = await ins("sections", {
    name: "أ",
    grade_id: grade.id,
    year_id: year.id,
    term_id: term.id,
    capacity: 30,
  });
  const dep = await ins("departments", { name: "العلوم" });
  const subj = await ins("subjects", { name: "علوم", department_id: dep.id });
  const course = await ins("courses", {
    year_id: year.id,
    subject_id: subj.id,
    section_id: sec.id,
  });
  const te1 = await ins("teachers", {
    full_name: "أ. نورة المعلمة",
    email: t1.email,
  });
  await admin.from("teachers").update({ user_id: t1.id }).eq("id", te1.id);
  const te2 = await ins("teachers", { full_name: "أ. هند", email: t2.email });
  await admin.from("teachers").update({ user_id: t2.id }).eq("id", te2.id);
  for (const [u, role] of [
    [sup, "supervisor"],
    [pr, "principal"],
    [t1, "teacher"],
    [t2, "teacher"],
  ] as const)
    must(
      await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: A, role }),
      "member " + role,
    );
  // the supervisor needs a live assignment covering the teacher and the course before opening any record
  await admin.from("teacher_assignments").insert({
    school_id: A,
    course_id: course.id,
    teacher_id: te1.id,
    start_date: "2026-08-20",
    status: "approved",
  });
  // ...and the teacher on the supervisor's own list, which is what the remedial section reads
  await admin.from("supervisor_teachers").insert({
    school_id: A,
    supervisor_user_id: sup.id,
    teacher_id: te1.id,
  });
  must(
    await owner.c.rpc("sv_asg_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: A,
        supervisor_id: sup.id,
        teacher_ids: [te1.id],
        course_ids: [course.id],
        subject_ids: [subj.id],
        starts_at: new Date(Date.now() - 60000).toISOString(),
        ends_at: new Date(Date.now() + 86400000 * 3).toISOString(),
        reason: "اختبار نماذج أثر التحصيل",
      },
    }),
    "assignment",
  );

  // school B lives in the same organization but is deliberately left out of every form's availability.
  // It gets its own academic rows and a live supervisor assignment, so the only thing keeping these
  // forms away from it is availability — not a missing assignment or a missing teacher.
  const B = must(
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مدرسة خارج الإتاحة",
    }),
    "second school",
  ) as string;
  for (const [u, role] of [
    [sup, "supervisor"],
    [pr, "principal"],
    [t1, "teacher"],
  ] as const)
    must(
      await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: B, role }),
      "B member " + role,
    );
  const insB = async (t: string, v: unknown) =>
    must(
      await acadClient(t, t === "teachers" ? admin : owner.c, owner.c)
        .from(t)
        .insert(await acadRow(owner.c, t, { ...v, school_id: B }))
        .select()
        .single(),
      `B ${t}`,
    );
  // some of these rows already exist for a new school (the org's year is offered to every school), so each
  // one is looked up first and only created when missing.
  const findOr = async (t: string, match: [string, unknown][], values: unknown, label: string) => {
    let q = owner.c.from(t).select("*");
    for (const [k, v] of match) q = q.eq(k, v);
    const ex = await q.limit(1).maybeSingle();
    if (ex.error) throw new Error(label + " lookup: " + JSON.stringify(ex.error));
    if (ex.data) return ex.data;
    return await insB(t, values);
  };
  const yearB = await findOr(
    "academic_years",
    [
      ["school_id", B],
      ["name", "1448"],
    ],
    {
      name: "1448",
      start_date: "2026-08-20",
      end_date: "2027-06-10",
      is_current: true,
    },
    "B year",
  );
  if (!yearB.is_current)
    must(
      await owner.c.rpc("school_year_approve", { _school: B, _year: yearB.id }),
      "B current year",
    );
  const termB = await findOr(
    "terms",
    [
      ["school_id", B],
      ["year_id", yearB.id],
    ],
    {
      year_id: yearB.id,
      name: "الأول",
      start_date: "2026-08-20",
      end_date: "2027-01-10",
    },
    "B term",
  );
  const stageB = await findOr(
    "stages",
    [
      ["school_id", B],
      ["name", "المتوسطة"],
    ],
    { name: "المتوسطة" },
    "B stage",
  );
  const gradeB = await findOr(
    "grades",
    [
      ["stage_id", stageB.id],
      ["name", "ثاني"],
    ],
    { name: "ثاني", stage_id: stageB.id },
    "B grade",
  );
  must(
    await owner.c.rpc("school_year_grades_set", {
      _school: B,
      _year: yearB.id,
      _grades: [gradeB.id],
    }),
    "B offered grades",
  );
  const secB = await findOr(
    "sections",
    [
      ["school_id", B],
      ["name", "أ"],
      ["year_id", yearB.id],
    ],
    {
      name: "أ",
      grade_id: gradeB.id,
      year_id: yearB.id,
      term_id: termB.id,
      capacity: 30,
    },
    "B section",
  );
  const depB = await findOr(
    "departments",
    [
      ["school_id", B],
      ["name", "العلوم"],
    ],
    { name: "العلوم" },
    "B department",
  );
  const subjB = await findOr(
    "subjects",
    [
      ["school_id", B],
      ["name", "علوم"],
    ],
    { name: "علوم", department_id: depB.id },
    "B subject",
  );
  const courseB = await findOr(
    "courses",
    [
      ["school_id", B],
      ["year_id", yearB.id],
      ["subject_id", subjB.id],
      ["section_id", secB.id],
    ],
    { year_id: yearB.id, subject_id: subjB.id, section_id: secB.id },
    "B course",
  );
  const teB =
    (
      await admin
        .from("teachers")
        .select("*")
        .eq("school_id", B)
        .eq("email", `svach-b-${run}@rikaz.test`)
        .limit(1)
        .maybeSingle()
    ).data ??
    (await insB("teachers", {
      full_name: "أ. نورة المعلمة",
      email: `svach-b-${run}@rikaz.test`,
    }));
  await admin.from("teachers").update({ user_id: t1.id }).eq("id", teB.id);
  await admin.from("teacher_assignments").insert({
    school_id: B,
    course_id: courseB.id,
    teacher_id: teB.id,
    start_date: "2026-08-20",
    status: "approved",
  });
  must(
    await owner.c.rpc("sv_asg_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: B,
        supervisor_id: sup.id,
        teacher_ids: [teB.id],
        course_ids: [courseB.id],
        subject_ids: [subjB.id],
        starts_at: new Date(Date.now() - 60000).toISOString(),
        ends_at: new Date(Date.now() + 86400000 * 3).toISOString(),
        reason: "اختبار إتاحة نماذج أثر التحصيل",
      },
    }),
    "B assignment",
  );

  // 1. the eight reference forms are published base templates and the owner adopts them
  const forms = must(await owner.c.rpc("sv_form_list", { _org: org }), "forms") as unknown[];
  const adopted: Record<string, unknown> = {};
  for (const key of KEYS) {
    const f = forms.find((x) => x.key === key && x.is_template && x.status === "published");
    check(
      `${key}: published base template exists`,
      !!f,
      f && { version: f.version, status: f.status },
    );
    if (!f) continue;
    check(
      `${key}: template carries no stray non-Arabic text`,
      !CJK.test(JSON.stringify(f.spec)),
      "CJK character in template spec",
    );
    adopted[key] = must(
      await owner.c.rpc("sv_form_adopt", { _org: org, _template: f.id }),
      "adopt " + key,
    );
    const copy = must(
      await owner.c.rpc("sv_form_list", { _org: org }),
      "forms after adopt",
    ) as unknown[];
    const c = copy.find((x) => x.key === key && !x.is_template && x.status === "published");
    check(`${key}: org copy created by adoption`, !!c, c ?? "no org copy");
    check(
      `${key}: adopted copy keeps the same field count`,
      (c?.spec?.sections ?? []).flatMap((s) => s.fields).length ===
        (f.spec?.sections ?? []).flatMap((s) => s.fields).length,
    );
  }
  for (const key of KEYS) if (!adopted[key]) check(`${key}: adopted`, false, "not adopted");

  // 1b. availability from the library screen: school A only, with explicit fill / review / approval roles
  const access: Record<string, { formId: string; rev: number }> = {};
  for (const key of KEYS) {
    const c = (
      must(await owner.c.rpc("sv_form_list", { _org: org }), "forms for access") as unknown[]
    ).find((x) => x.key === key && !x.is_template && x.status === "published");
    if (!c) {
      check(`${key}: availability needs an adopted copy`, false, "no org copy");
      continue;
    }
    must(
      await owner.c.rpc("sv_form_access_save", {
        _form: c.id,
        _rev: 0,
        _schools: [A],
        _create: ["supervisor", "teacher"],
        _review: "principal",
        _approve: NEEDS_APPROVAL.includes(key) ? "org_owner" : "none",
      }),
      "access " + key,
    );
    const a = must(await owner.c.rpc("sv_form_access_get", { _form: c.id }), "access get " + key);
    check(
      `${key}: availability stored for school A only`,
      a.configured === true && (a.school_ids ?? []).length === 1 && a.school_ids[0] === A,
      a,
    );
    check(
      `${key}: fill roles and review/approval read back`,
      JSON.stringify(a.create_roles) === JSON.stringify(["supervisor", "teacher"]) &&
        a.review_role === "principal" &&
        a.approve_role === (NEEDS_APPROVAL.includes(key) ? "org_owner" : "none"),
      a,
    );
    const stale = await owner.c.rpc("sv_form_access_save", {
      _form: c.id,
      _rev: 0,
      _schools: [A, B],
      _create: ["supervisor"],
      _review: "principal",
      _approve: NEEDS_APPROVAL.includes(key) ? "org_owner" : "none",
    });
    check(
      `${key}: a stale availability revision is refused`,
      !!stale.error,
      stale.error ?? "overwrote with rev 0",
    );
    const forced = await owner.c.rpc("sv_form_access_save", {
      _form: c.id,
      _rev: a.rev,
      _schools: [A],
      _create: ["supervisor", "teacher"],
      _review: "principal",
      _approve: NEEDS_APPROVAL.includes(key) ? "none" : "org_owner",
    });
    check(
      `${key}: availability cannot add or remove the approval stage the template declares`,
      !!forced.error,
      forced.error ?? "changed the approval stage the template declares",
    );
    access[key] = { formId: c.id, rev: a.rev };
  }

  // 2. each form: empty record is a draft, submit is refused while required fields are missing,
  //    valid data saves, submits, and is approved where the template asks for it
  const recs: Record<string, string> = {};
  for (const key of KEYS) {
    const id = must(
      await sup.c.rpc("sv_rec_save", {
        _id: null,
        _rev: null,
        _p: { school_id: A, form_key: key, teacher_id: te1.id, data: {} },
      }),
      "open " + key,
    ) as string;
    recs[key] = id;
    let r = must(await sup.c.rpc("sv_rec_get", { _id: id }), "get " + key);
    check(`${key}: opens as a draft`, r.status === "draft" && r.form_key === key, {
      status: r.status,
      form_key: r.form_key,
    });
    const outOfScope = await sup.c.rpc("sv_rec_save", {
      _id: null,
      _rev: null,
      _p: { school_id: B, form_key: key, teacher_id: teB.id, data: {} },
    });
    check(
      `${key}: a school outside the availability cannot open it`,
      !!outOfScope.error && String(outOfScope.error.message ?? "").includes("لا يوجد إصدار منشور"),
      outOfScope.error ?? "created in school B",
    );
    const early = await sup.c.rpc("sv_rec_act", {
      _id: id,
      _rev: r.rev,
      _action: "submit",
      _text: null,
    });
    check(
      `${key}: submit refused while required fields are missing`,
      !!early.error,
      early.error ?? "accepted an empty record",
    );
    must(
      await sup.c.rpc("sv_rec_save", {
        _id: id,
        _rev: r.rev,
        _p: { data: DATA[key] },
      }),
      "fill " + key,
    );
    r = must(await sup.c.rpc("sv_rec_get", { _id: id }), "get filled " + key);
    check(`${key}: filled data is saved`, Object.keys(r.data ?? {}).length > 0, r.data);
    must(
      await sup.c.rpc("sv_rec_act", {
        _id: id,
        _rev: r.rev,
        _action: "submit",
        _text: null,
      }),
      "submit " + key,
    );
    r = must(await sup.c.rpc("sv_rec_get", { _id: id }), "get submitted " + key);
    check(`${key}: submitted`, r.status === "submitted", r.status);
    if (NEEDS_APPROVAL.includes(key)) {
      const byAuthor = await sup.c.rpc("sv_rec_act", {
        _id: id,
        _rev: r.rev,
        _action: "approve",
        _text: null,
      });
      check(
        `${key}: the form author cannot approve their own record`,
        !!byAuthor.error,
        byAuthor.error ?? "self-approved",
      );
      const byPrincipal = await pr.c.rpc("sv_rec_act", {
        _id: id,
        _rev: r.rev,
        _action: "approve",
        _text: null,
      });
      check(
        `${key}: approval follows the role named in availability`,
        !!byPrincipal.error,
        byPrincipal.error ??
          "the principal approved although availability names the system manager",
      );
      must(
        await owner.c.rpc("sv_rec_act", {
          _id: id,
          _rev: r.rev,
          _action: "approve",
          _text: null,
        }),
        "approve " + key,
      );
      r = must(await sup.c.rpc("sv_rec_get", { _id: id }), "get approved " + key);
      check(`${key}: the named approver closes it`, r.status === "approved", r.status);
    } else {
      const byAnyone = await owner.c.rpc("sv_rec_act", {
        _id: id,
        _rev: r.rev,
        _action: "approve",
        _text: null,
      });
      check(
        `${key}: a template without an approval stage cannot be closed by anyone`,
        !!byAnyone.error,
        byAnyone.error ?? "approved a form whose template declares none",
      );
      check(
        `${key}: no approval stage in the template`,
        r.form_snapshot.spec.approve === "none",
        r.form_snapshot.spec.approve,
      );
    }
    // table rows round-trip with their column keys
    const tbl = (r.form_snapshot.spec.sections ?? [])
      .flatMap((s) => s.fields)
      .find((f) => f.type === "table");
    if (tbl) {
      const saved = (r.data[tbl.key] ?? []) as Record<string, string>[];
      const wanted = DATA[key][tbl.key] as Record<string, string>[];
      check(
        `${key}: table rows and columns read back`,
        saved.length === wanted.length &&
          saved.every((row, i) => Object.entries(wanted[i]!).every(([k, v]) => row[k] === v)),
        { saved, wanted },
      );
    }
    check(
      `${key}: a user outside the organization cannot open it`,
      !!(await out.c.rpc("sv_rec_get", { _id: id })).error,
    );
  }

  // 3. who may open these forms: the teacher for their own sheet, never for a colleague's, and never a stranger
  const teacherOwn = await t1.c.rpc("sv_rec_save", {
    _id: null,
    _rev: null,
    _p: {
      school_id: A,
      form_key: "achievement_diagnosis",
      teacher_id: te1.id,
      data: {},
    },
  });
  check(
    "a teacher can open the diagnosis sheet for themselves",
    !teacherOwn.error,
    teacherOwn.error,
  );
  const teacherOther = await t1.c.rpc("sv_rec_save", {
    _id: null,
    _rev: null,
    _p: {
      school_id: A,
      form_key: "achievement_diagnosis",
      teacher_id: te2.id,
      data: {},
    },
  });
  check(
    "a teacher cannot open the sheet for another teacher",
    !!teacherOther.error,
    teacherOther.error ?? "created it for a colleague",
  );
  const noTeacher = await sup.c.rpc("sv_rec_save", {
    _id: null,
    _rev: null,
    _p: {
      school_id: A,
      form_key: "achievement_diagnosis",
      teacher_id: null,
      data: {},
    },
  });
  check(
    "a record must say which teacher it belongs to",
    !!noTeacher.error,
    noTeacher.error ?? "created without a teacher",
  );
  const stranger = await out.c.rpc("sv_rec_save", {
    _id: null,
    _rev: null,
    _p: {
      school_id: A,
      form_key: "achievement_diagnosis",
      teacher_id: te1.id,
      data: {},
    },
  });
  check(
    "a user outside the organization cannot open it",
    !!stranger.error,
    stranger.error ?? "created a record",
  );

  // 4. a record can point at the section it belongs to: the trip report at the trip it describes, the
  //    remedial card at the plan it is followed up in. The target must be something the caller can
  //    already see in that section — a link never opens a door the other section's own rules would close.
  must(
    await owner.c.rpc("perm_override_set", {
      _org: org,
      _user: sup.id,
      _section: "evt_trips",
      _action: "view",
      _effect: "grant",
      _scope: "branch",
      _reason: "اختبار ربط تقرير الرحلة",
    }),
    "grant trips view",
  );
  must(
    await owner.c.rpc("perm_override_set", {
      _org: org,
      _user: sup.id,
      _section: "remedial_plans",
      _action: "view",
      _effect: "grant",
      _scope: "org",
      _reason: "اختبار ربط الخطة العلاجية",
    }),
    "grant plans view",
  );
  const mkTrip = async (school: string, title: string) =>
    must(
      await admin
        .from("evt_items")
        .insert({
          org_id: org,
          school_id: school,
          kind: "trip",
          title,
          status: "published",
          created_by: owner.id,
        })
        .select()
        .single(),
      "trip " + title,
    );
  const tripA = await mkTrip(A, "رحلة إثراء"),
    tripA2 = await mkTrip(A, "رحلة مكتبة"),
    tripB = await mkTrip(B, "رحلة خارج النطاق");
  const mkPlan = async (kind: string, extra: unknown, title: string) =>
    must(
      await admin
        .from("edu_records")
        .insert({
          school_id: A,
          kind,
          title,
          category: kind === "teacher_plan" ? "planning" : "reading",
          record_date: "2026-12-04",
          status: "active",
          created_by: owner.id,
          ...extra,
        })
        .select()
        .single(),
      "plan " + title,
    );
  const planT = await mkPlan("teacher_plan", { teacher_id: te1.id }, "خطة متابعة المعلمة");
  const planS = await mkPlan("student_plan", {}, "خطة بلا طالب مسموح");

  const tripRec = recs.trip_report,
    cardRec = recs.remedial_student_card;
  const tv = must(await sup.c.rpc("sv_rec_get", { _id: tripRec }), "get trip report");
  const pv = must(await sup.c.rpc("sv_rec_get", { _id: cardRec }), "get remedial card");
  const seen = must(
    await sup.c.rpc("sv_record_links", { _record: tripRec }),
    "links of the trip report",
  );
  check(
    "the trip report offers exactly a trip link",
    JSON.stringify(seen.kinds) === '["trip"]' && seen.can_link === true && seen.linked === false,
    seen,
  );
  check(
    "only trips of this school are offered",
    (seen.trips ?? []).some((t) => t.id === tripA.id) &&
      !(seen.trips ?? []).some((t) => t.id === tripB.id),
    seen.trips,
  );
  const seenCard = must(
    await sup.c.rpc("sv_record_links", { _record: cardRec }),
    "links of the card",
  );
  check(
    "the card offers the plans the caller may read",
    JSON.stringify(seenCard.kinds) === '["edu_plan"]' &&
      (seenCard.plans ?? []).some((p) => p.id === planT.id) &&
      !(seenCard.plans ?? []).some((p) => p.id === planS.id),
    seenCard.plans,
  );

  must(
    await sup.c.rpc("sv_record_link", {
      _record: tripRec,
      _rev: tv.rev,
      _kind: "trip",
      _target: tripA.id,
      _note: "عن رحلة الإثراء",
    }),
    "link the trip report",
  );
  const afterTrip = must(
    await sup.c.rpc("sv_record_links", { _record: tripRec }),
    "trip links after",
  );
  check(
    "the trip report reads back linked to its trip",
    afterTrip.linked === true &&
      afterTrip.title === tripA.title &&
      afterTrip.note === "عن رحلة الإثراء" &&
      !!afterTrip.by,
    afterTrip,
  );
  const ev = must(await sup.c.rpc("sv_rec_get", { _id: tripRec }), "get trip report again");
  check(
    "the link is written to the record's history",
    (ev.events ?? []).some((e) => e.action === "link"),
    (ev.events ?? []).slice(-3),
  );

  const otherSchool = await sup.c.rpc("sv_record_link", {
    _record: tripRec,
    _rev: tv.rev,
    _kind: "trip",
    _target: tripB.id,
    _note: "خارج المدرسة",
  });
  check(
    "a trip of another school cannot be linked",
    !!otherSchool.error,
    otherSchool.error ?? "linked a trip of another school",
  );
  const planFromTrip = await sup.c.rpc("sv_record_link", {
    _record: tripRec,
    _rev: tv.rev,
    _kind: "edu_plan",
    _target: planT.id,
    _note: "خطأ",
  });
  check(
    "the trip report cannot point at a remedial plan",
    !!planFromTrip.error,
    planFromTrip.error ?? "linked a plan from the trip report",
  );
  const tripFromCard = await sup.c.rpc("sv_record_link", {
    _record: cardRec,
    _rev: pv.rev,
    _kind: "trip",
    _target: tripA.id,
    _note: "خطأ",
  });
  check(
    "the remedial card cannot point at a trip",
    !!tripFromCard.error,
    tripFromCard.error ?? "linked a trip from the card",
  );
  const stale = await sup.c.rpc("sv_record_link", {
    _record: cardRec,
    _rev: pv.rev + 5,
    _kind: "edu_plan",
    _target: planT.id,
    _note: "نسخة قديمة",
  });
  check(
    "a stale revision refuses to write",
    !!stale.error,
    stale.error ?? "wrote over a newer copy",
  );
  const gone = await sup.c.rpc("sv_record_link", {
    _record: cardRec,
    _rev: pv.rev,
    _kind: "edu_plan",
    _target: "00000000-0000-0000-0000-000000000000",
    _note: "غير موجود",
  });
  check(
    "a target that does not exist is refused",
    !!gone.error,
    gone.error ?? "linked a missing record",
  );
  const unreadable = await sup.c.rpc("sv_record_link", {
    _record: cardRec,
    _rev: pv.rev,
    _kind: "edu_plan",
    _target: planS.id,
    _note: "خطة لا أراها",
  });
  check(
    "a plan the caller cannot read in the section cannot be linked",
    !!unreadable.error,
    unreadable.error ?? "linked a hidden plan",
  );

  must(
    await sup.c.rpc("sv_record_link", {
      _record: cardRec,
      _rev: pv.rev,
      _kind: "edu_plan",
      _target: planT.id,
      _note: "خطة المتابعة",
    }),
    "link the card",
  );
  const afterCard = must(
    await sup.c.rpc("sv_record_links", { _record: cardRec }),
    "card links after",
  );
  check(
    "the remedial card reads back linked to its plan",
    afterCard.linked === true &&
      afterCard.title === planT.title &&
      afterCard.status === planT.status,
    afterCard,
  );

  must(
    await sup.c.rpc("sv_record_link", {
      _record: tripRec,
      _rev: tv.rev,
      _kind: "trip",
      _target: tripA2.id,
      _note: "تصحيح",
    }),
    "re-link the trip report",
  );
  const relinked = must(
    await sup.c.rpc("sv_record_links", { _record: tripRec }),
    "trip links after re-link",
  );
  const linkRows = await admin.from("sv_record_links").select("target_id").eq("record_id", tripRec);
  check(
    "re-linking replaces the old target and leaves one row",
    relinked.title === tripA2.title && (linkRows.data ?? []).length === 1,
    { title: relinked.title, rows: linkRows.data },
  );

  const asTeacher = await t1.c.rpc("sv_record_links", { _record: tripRec });
  check(
    "the teacher sees that the record is linked but not the trip itself",
    !asTeacher.error &&
      asTeacher.data.linked === true &&
      asTeacher.data.can_link === false &&
      asTeacher.data.title === null,
    asTeacher.error ?? asTeacher.data,
  );
  const asStranger = await out.c.rpc("sv_record_links", { _record: tripRec });
  check(
    "a user outside the organization cannot read the link",
    !!asStranger.error,
    asStranger.error ?? "read the link",
  );

  mkdirSync("/tmp/browser/svach", { recursive: true });
  writeFileSync(
    "/tmp/browser/svach/fixture.json",
    JSON.stringify({
      pw,
      org,
      school: A,
      school_b: B,
      teacher_b: teB.id,
      users: { owner: owner.email, sup: sup.email, pr: pr.email, t1: t1.email },
      records: recs,
      access: Object.fromEntries(Object.entries(access).map(([k, v]) => [k, v.formId])),
    }),
  );
  console.log(`sv-ach-e2e: ${ok} passed, ${bad} failed`);
  if (bad) throw Error(`${bad} failed check(s)`);
}

if (process.argv.includes("--teardown")) await teardown();
else
  await main().catch(async (e) => {
    console.error(e);
    await teardown();
    process.exitCode = 1;
  });
