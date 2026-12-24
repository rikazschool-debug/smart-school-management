import "./lib/user-pool.ts";
// National / standardized results (نافس، القدرات، التحصيلي) on the TEST database only.
// These results are entered from a documented file — never pulled from a national system — so the
// journey proves: the three kinds are accepted and nothing else, a national exam can never be
// created from a Rikaz test, missing and absent are never zero, comparison is only inside the same
// kind/subject/scale, and the effect of an improvement plan written from a national result is
// counted once, in the plan and on the dashboard.
// Run: NODE_PATH=node_modules bun scripts/sv-lo-std-e2e.ts [--teardown removes svstd- data]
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
  pw = "Svstd-" + crypto.randomUUID();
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
const refused = async (who: unknown, fn: string, args: Record<string, unknown>, label: string) => {
  const r = await who.rpc(fn, args);
  check(label + " refused", !!r.error, r.data);
  return r.error?.message ?? "";
};

const FROM = "2026-09-01",
  TO = "2026-12-31";
const ind = (dash: unknown, key: string) =>
  (dash?.indicators ?? []).find((x) => x.key === key) ?? {};

async function user(tag: string, name: string) {
  const email = `svstd-${tag}-${run}@rikaz.test`;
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

async function teardown() {
  const { data: us } = await admin
    .from("profiles")
    .select("id")
    .like("full_name", "%نتائج معيارية%");
  const uids = (us ?? []).map((u) => u.id as string);
  const { data: os } = await admin
    .from("organizations")
    .select("id")
    .in("created_by", uids.length ? uids : ["00000000-0000-0000-0000-000000000000"])
    .like("name", "مؤسسة نتائج معيارية %");
  const tr = new TestRun(admin, "sv-lo-std-e2e");
  uids.forEach((u) => tr.addUser(u));
  for (const o of os ?? []) {
    const { data: ss } = await admin.from("schools").select("id").eq("org_id", o.id);
    const sids = (ss ?? []).map((x) => x.id as string);
    sids.forEach((x) => tr.addSchool(x));
    const { data: as } = await admin.from("sv5_actions").select("id").eq("org_id", o.id);
    if (as?.length) {
      await admin
        .from("sv5_action_log")
        .delete()
        .in(
          "action_id",
          as.map((a) => a.id),
        );
      await admin
        .from("sv5_action_links")
        .delete()
        .in(
          "action_id",
          as.map((a) => a.id),
        );
    }
    await admin.from("sv5_actions").delete().eq("org_id", o.id);
    await admin.from("sv5_mastery").delete().eq("org_id", o.id);
    const { data: ms } = await admin.from("sv5_measures").select("id").eq("org_id", o.id);
    if (ms?.length) {
      const mids = ms.map((m) => m.id as string);
      await admin.from("sv5_results").delete().in("measure_id", mids);
      await admin.from("sv5_imports").delete().in("measure_id", mids);
      await admin.from("sv5_items").delete().in("measure_id", mids);
    }
    await admin.from("sv5_measures").delete().eq("org_id", o.id);
    for (const t of ["sv_events", "sv_scheduled_visits"])
      await admin.from(t).delete().eq("org_id", o.id);
    const { data: rs } = await admin.from("sv_records").select("id").eq("org_id", o.id);
    if (rs?.length)
      await admin
        .from("sv_record_versions")
        .delete()
        .in(
          "record_id",
          rs.map((r) => r.id),
        );
    for (const t of ["sv_records", "sv_delegations", "sv_assignments", "sv_forms"])
      await admin.from(t).delete().eq("org_id", o.id);
    if (sids.length) {
      await admin.from("evt_items").delete().eq("org_id", o.id);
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

async function main() {
  const owner = await user("owner", "مدير نظام نتائج معيارية"),
    pr = await user("pr", "مديرة مدرسة نتائج معيارية"),
    sup = await user("sup", "أ. سلمى مشرفة نتائج معيارية"),
    t1 = await user("t1", "أ. نورة معلمة نتائج معيارية"),
    out = await user("out", "زائر نتائج معيارية");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `مؤسسة نتائج معيارية ${run}`,
      _school_name: "مدرسة القياس الوطني",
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
  const grade = await ins("grades", { name: "ثالث", stage_id: stage.id });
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
  const dep2 = await ins("departments", { name: "اللغة العربية" });
  const subj2 = await ins("subjects", {
    name: "لغة عربية",
    department_id: dep2.id,
  });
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
  for (const [u, role] of [
    [sup, "supervisor"],
    [pr, "principal"],
    [t1, "teacher"],
  ] as const)
    must(
      await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: A, role }),
      "member " + role,
    );
  await admin.from("teacher_assignments").insert({
    school_id: A,
    course_id: course.id,
    teacher_id: te1.id,
    start_date: "2026-08-20",
    status: "approved",
  });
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
        ends_at: new Date(Date.now() + 86400000 * 30).toISOString(),
        reason: "اختبار رحلة النتائج المعيارية",
      },
    }),
    "assignment",
  );

  // three students in the measured section: one present, one absent, one never entered in the file
  const mk = async (name: string, i: number) => {
    const NAT = "1" + String(run).slice(-8) + i,
      CS = "CS" + String(run).slice(-7) + i;
    const s = must(
      await admin
        .from("students")
        .insert({
          school_id: A,
          full_name: name,
          national_id: NAT,
          csmart_no: CS,
          gender: "male",
        })
        .select("id")
        .single(),
      "student " + name,
    );
    must(
      await admin.from("enrollments").insert({
        school_id: A,
        student_id: s.id,
        section_id: sec.id,
        year_id: year.id,
        status: "active",
        start_date: "2026-08-20",
      }),
      "enrollment " + name,
    );
    return { id: s.id, NAT, CS };
  };
  const a1 = await mk("طالب نافس الحاضر", 1),
    a2 = await mk("طالب نافس الغائب", 2),
    a3 = await mk("طالب نافس بلا ملف", 3);

  const M = (kind: string, title: string, on: string, period: string, extra: unknown = {}) => ({
    school_id: A,
    kind,
    title,
    source_note: "ملف نتائج من هيئة تقويم التعليم والتدريب (ورقي مدقّق)",
    measured_on: on,
    year_id: year.id,
    term_id: term.id,
    period_label: period,
    grade_id: grade.id,
    section_ids: [sec.id],
    subject_id: subj.id,
    course_id: course.id,
    scale_max: "1000",
    scale_note: "من ١٠٠٠",
    ...extra,
  });

  // a published Rikaz test in the same course: the only thing a system measurement may be built from
  const HW = {
    course_id: course.id,
    title: "اختبار القياس الوطني التجريبي",
    instructions: "أجب",
    submission_types: ["text"],
    due_at: new Date(Date.now() + 600 * 60000).toISOString(),
    max_score: 3,
    criteria: [],
    allow_resubmit: false,
    max_attempts: 1,
    audience: "all",
    late_policy: "none",
  };
  const QS = [
    {
      type: "single",
      prompt: "ناتج 2+3؟",
      points: 2,
      options: ["4", "5", "6", "7"],
      correct: [1],
      answer: "",
    },
    {
      type: "truefalse",
      prompt: "الماء يغلي عند 100°م",
      points: 1,
      options: ["صح", "خطأ"],
      correct: [0],
      answer: "",
    },
  ];
  const tst = must(
    await t1.c.rpc("exam_draft_save", {
      _id: null,
      _d: { ...HW, available_from: null, students: [] },
      _questions: QS,
      _delivery: "online",
      _duration: 20,
      _count: 1,
    }),
    "exam draft",
  ) as string;
  must(await t1.c.rpc("publish_homework", { _id: tst }), "publish test");
  const msgKind = await refused(
    sup.c,
    "sv5_measure_from_test",
    { _homework: tst, _kind: "nafes", _period: "بداية الفصل الأول" },
    "national kind built from a Rikaz test",
  );
  check(
    "a national exam is never built from a Rikaz test",
    msgKind.includes("نوع الاختبار المدرسي"),
    msgKind,
  );
  const sys = must(
    await sup.c.rpc("sv5_measure_from_test", {
      _homework: tst,
      _kind: "diagnostic",
      _period: "بداية الفصل الأول",
    }),
    "system measure",
  ) as string;
  check("a Rikaz test becomes a school measurement", !!sys, sys);
  const msgImp = await refused(
    sup.c,
    "sv5_import_preview",
    {
      _measure: sys,
      _rows: [{ row: 2, national_id: a1.NAT, score: "3", status: "present" }],
      _replace: false,
    },
    "importing into a system measurement",
  );
  check(
    "system results are never replaced by an imported file",
    msgImp.includes("تُقرأ من النظام"),
    msgImp,
  );

  // ---------- 1. the three national kinds are accepted, nothing else ----------
  const nafes = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: M("nafes", "نافس — القياس القبلي", "2026-10-01", "بداية الفصل الأول"),
    }),
    "nafes",
  ) as string;
  check("نافس measure created from a documented file", !!nafes, nafes);
  const nafes2 = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: M("nafes", "نافس — القياس البعدي", "2026-11-20", "نهاية الفصل الأول"),
    }),
    "nafes2",
  ) as string;
  const qudrat = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: M("qudrat", "القدرات — قياس", "2026-10-05", "الأسبوع الرابع"),
    }),
    "qudrat",
  ) as string;
  const tahsili = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: M("tahsili", "التحصيلي — قياس", "2026-10-08", "الأسبوع الخامس"),
    }),
    "tahsili",
  ) as string;
  check("القدرات والتحصيلي created as separate kinds", !!qudrat && !!tahsili, {
    qudrat,
    tahsili,
  });
  const nm = await sup.c.rpc("sv5_measure_save", {
    _id: null,
    _rev: null,
    _p: M("qiyas", "مقياس غير معروف", "2026-10-01", "بداية"),
  });
  check("an unnamed national kind is refused", !!nm.error, nm.data);
  const noSrc = await sup.c.rpc("sv5_measure_save", {
    _id: null,
    _rev: null,
    _p: {
      ...M("nafes", "نافس بلا مصدر", "2026-10-01", "بداية"),
      source_note: "",
    },
  });
  check("a national result without a documented source is refused", !!noSrc.error, noSrc.data);
  const noScale = await sup.c.rpc("sv5_measure_save", {
    _id: null,
    _rev: null,
    _p: {
      ...M("nafes", "نافس بلا سلم", "2026-10-01", "بداية"),
      scale_max: "0",
    },
  });
  check("a national result without a score scale is refused", !!noScale.error, noScale.data);

  // ---------- 2. the file: present / absent / never entered ----------
  const rows = [
    {
      row: 2,
      national_id: a1.NAT,
      name: "طالب نافس الحاضر",
      score: "380",
      status: "present",
    },
    { row: 3, national_id: a2.NAT, name: "طالب نافس الغائب", status: "absent" },
  ];
  const pv = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: nafes,
      _rows: rows,
      _replace: false,
    }),
    "preview",
  );
  check(
    "preview: two rows to insert, no rejection",
    pv.summary.insert === 2 && pv.summary.reject === 0,
    pv.summary,
  );
  const cf = must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: nafes,
      _rows: rows,
      _replace: false,
      _fp: pv.fp,
      _file: "نافس-قبلي.csv",
    }),
    "confirm",
  );
  check("the documented file writes two rows once", cf.inserted === 2 && cf.replaced === 0, cf);
  const res = must(await sup.c.rpc("sv5_result_list", { _measure: nafes }), "results") as unknown[];
  const byStatus = Object.fromEntries(res.map((r) => [r.status, r]));
  check(
    "the student with no row is missing, not zero",
    res.length === 3 && byStatus.missing && byStatus.missing.score === null,
    res,
  );
  check("absent keeps no score", byStatus.absent && byStatus.absent.score === null, byStatus);
  const an = must(
    await sup.c.rpc("sv5_analysis", {
      _measure: nafes,
      _mastery: null,
      _section: null,
    }),
    "analysis",
  );
  check(
    "the mean is over the one present result only (380 of 1000)",
    Number(an.present) === 1 && Number(an.mean) === 380 && Number(an.mean_pct) === 38,
    { p: an.present, m: an.mean, pct: an.mean_pct },
  );
  const badScore = await sup.c.rpc("sv5_import_preview", {
    _measure: nafes,
    _rows: [{ row: 2, national_id: a1.NAT, score: "1200", status: "present" }],
    _replace: false,
  });
  check(
    "a score above the scale is rejected",
    !!badScore.error || badScore.data?.rows?.[0]?.action === "reject",
    badScore.data ?? badScore.error,
  );
  const noId = await sup.c.rpc("sv5_import_preview", {
    _measure: nafes,
    _rows: [{ row: 2, name: "طالب نافس الحاضر", score: "400", status: "present" }],
    _replace: false,
  });
  check(
    "a student is never matched by name alone",
    !!noId.error || noId.data?.rows?.[0]?.action === "reject",
    noId.data ?? noId.error,
  );
  const absentScore = await sup.c.rpc("sv5_import_preview", {
    _measure: nafes,
    _rows: [{ row: 3, national_id: a2.NAT, score: "10", status: "absent" }],
    _replace: false,
  });
  check(
    "a score with an absent status is rejected",
    !!absentScore.error || absentScore.data?.rows?.[0]?.action === "reject",
    absentScore.data ?? absentScore.error,
  );

  // ---------- 3. comparison only inside the same kind, subject and scale ----------
  const rows2 = [
    {
      row: 2,
      national_id: a1.NAT,
      name: "طالب نافس الحاضر",
      score: "580",
      status: "present",
    },
  ];
  const pv2 = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: nafes2,
      _rows: rows2,
      _replace: false,
    }),
    "preview2",
  );
  must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: nafes2,
      _rows: rows2,
      _replace: false,
      _fp: pv2.fp,
      _file: "نافس-بعدي.csv",
    }),
    "confirm2",
  );
  const cmp = must(await sup.c.rpc("sv5_compare", { _a: nafes, _b: nafes2 }), "compare");
  check("two نافس measurements are comparable", cmp.comparable === true, cmp.reasons);
  check(
    "the national improvement is exactly +200 points",
    Number(cmp.point_diff) === 200,
    cmp.point_diff,
  );
  check(
    "percent change stays separate from points",
    Number(cmp.pct_change) === 52.63,
    cmp.pct_change,
  );
  check(
    "the small sample is warned about, not hidden",
    (cmp.warnings ?? []).some((w: string) => w.includes("عينة صغيرة")),
    cmp.warnings,
  );
  const cmpT = must(await sup.c.rpc("sv5_compare", { _a: nafes, _b: tahsili }), "compare tahsili");
  check(
    "نافس cannot be compared with التحصيلي",
    cmpT.comparable === false &&
      (cmpT.reasons ?? []).some((r: string) => r.includes("نوع القياس مختلف")),
    cmpT.reasons,
  );
  const diag = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: M("diagnostic", "تشخيصي مدرسي — علوم", "2026-10-02", "بداية الفصل الأول"),
    }),
    "diag",
  ) as string;
  const pvD = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: diag,
      _rows: [{ row: 2, national_id: a1.NAT, score: "380", status: "present" }],
      _replace: false,
    }),
    "pvD",
  );
  must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: diag,
      _rows: [{ row: 2, national_id: a1.NAT, score: "380", status: "present" }],
      _replace: false,
      _fp: pvD.fp,
      _file: "تشخيصي.csv",
    }),
    "cfD",
  );
  const cmpD = must(await sup.c.rpc("sv5_compare", { _a: nafes, _b: diag }), "compare diag");
  check(
    "a national result cannot be compared with a school test",
    cmpD.comparable === false &&
      (cmpD.reasons ?? []).some((r: string) => r.includes("نوع القياس مختلف")),
    cmpD.reasons,
  );
  const nafes100 = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: {
        ...M("nafes", "نافس على سلم آخر", "2026-10-01", "بداية"),
        scale_max: "100",
      },
    }),
    "nafes100",
  ) as string;
  const cmpS = must(await sup.c.rpc("sv5_compare", { _a: nafes, _b: nafes100 }), "compare scale");
  check(
    "the same national exam on another scale is incomparable",
    cmpS.comparable === false &&
      (cmpS.reasons ?? []).some((r: string) => r.includes("سلم الدرجات مختلف")),
    cmpS.reasons,
  );
  const nafesAr = must(
    await owner.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: {
        ...M("nafes", "نافس — لغة عربية", "2026-10-01", "بداية"),
        subject_id: subj2.id,
        course_id: null,
      },
    }),
    "nafesAr",
  ) as string;
  const cmpSub = must(
    await owner.c.rpc("sv5_compare", { _a: nafes, _b: nafesAr }),
    "compare subject",
  );
  check(
    "the same national exam in another subject is incomparable",
    cmpSub.comparable === false &&
      (cmpSub.reasons ?? []).some((r: string) => r.includes("المادة مختلفة")),
    cmpSub.reasons,
  );
  const qRows = [{ row: 2, national_id: a1.NAT, score: "60", status: "present" }];
  const pvQ = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: qudrat,
      _rows: qRows,
      _replace: false,
    }),
    "pvQ",
  );
  must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: qudrat,
      _rows: qRows,
      _replace: false,
      _fp: pvQ.fp,
      _file: "قدرات.csv",
    }),
    "cfQ",
  );
  const selfCmp = await sup.c.rpc("sv5_compare", { _a: qudrat, _b: qudrat });
  check("a measurement is never compared with itself", !!selfCmp.error, selfCmp.data);
  const qudrat2 = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: M("qudrat", "القدرات — قياس لاحق", "2026-11-25", "الأسبوع الثاني عشر"),
    }),
    "qudrat2",
  ) as string;
  const qRows2 = [{ row: 2, national_id: a1.NAT, score: "70", status: "present" }];
  const pvQ2 = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: qudrat2,
      _rows: qRows2,
      _replace: false,
    }),
    "pvQ2",
  );
  must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: qudrat2,
      _rows: qRows2,
      _replace: false,
      _fp: pvQ2.fp,
      _file: "قدرات-لاحق.csv",
    }),
    "cfQ2",
  );
  const cmpQ = must(await sup.c.rpc("sv5_compare", { _a: qudrat, _b: qudrat2 }), "compare qudrat");
  check(
    "القدرات compares the same way: +10 points",
    cmpQ.comparable === true && Number(cmpQ.point_diff) === 10,
    cmpQ.reasons ?? cmpQ.point_diff,
  );

  // ---------- 4. the plan written from the national result ----------
  const PLAN = {
    measure_id: nafes,
    title: "خطة رفع نتيجة نافس لطالب القياس",
    evidence: "٣٨٠ من ١٠٠٠ في نافس القبلي: الفجوة في القراءة الاستيعابية",
    target_kind: "measure",
    goals: "رفع نتيجة نافس بعد برنامج علاجي أسبوعي",
    indicators: [{ label: "نتيجة نافس", baseline: "380", target: "580", unit: "درجة" }],
    due_on: "2026-12-20",
    owner_id: pr.id,
  };
  const act = must(
    await sup.c.rpc("sv5_act_save", { _id: null, _rev: null, _p: PLAN }),
    "plan",
  ) as string;
  let a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "plan get");
  check(
    "the plan freezes the 380 national baseline",
    Number(a.result_snapshot?.mean) === 380 && a.indicators[0]?.baseline === "380",
    a.result_snapshot?.mean,
  );
  must(await sup.c.rpc("sv5_act_submit", { _id: act, _rev: a.rev }), "submit");
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "after submit");
  check(
    "the responsible person cannot approve their own plan",
    (await refused(
      pr.c,
      "sv5_act_review",
      { _id: act, _rev: a.rev, _decision: "approve", _note: "موافق" },
      "self review",
    )) !== "",
  );
  must(
    await owner.c.rpc("sv5_act_review", {
      _id: act,
      _rev: a.rev,
      _decision: "approve",
      _note: "الخطة مبنية على نتيجة نافس الموثقة",
    }),
    "approve",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "approved");
  must(
    await pr.c.rpc("sv5_act_progress", {
      _id: act,
      _rev: a.rev,
      _kind: "start",
      _note: "",
    }),
    "start",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "running");
  must(
    await pr.c.rpc("sv5_act_progress", {
      _id: act,
      _rev: a.rev,
      _kind: "done",
      _note: "انتهى البرنامج العلاجي",
    }),
    "done",
  );

  // ---------- 5. the effect: once, from the same national exam ----------
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "before impact");
  const msgT2 = await refused(
    sup.c,
    "sv5_act_impact",
    {
      _id: act,
      _rev: a.rev,
      _measure: tahsili,
      _status: "met",
      _note: "التحصيلي ليس نافس",
      _values: ["580"],
    },
    "tahsili as the effect",
  );
  check("another national exam cannot stand as the effect", msgT2.length > 0, msgT2);
  must(
    await owner.c.rpc("sv5_act_impact", {
      _id: act,
      _rev: a.rev,
      _measure: nafes2,
      _status: "met",
      _note: "من نتيجة نافس البعدية الموثقة",
      _values: ["580"],
    }),
    "impact",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "after impact");
  check(
    "the effect records +200 from the national exam",
    Number(a.impact_snapshot?.compare?.point_diff) === 200,
    a.impact_snapshot?.compare?.point_diff,
  );
  const d = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash",
  );
  const dO = must(
    await owner.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash owner",
  );
  check(
    "the supervisor's dashboard counts only the 8 measurements they may read",
    ind(d, "measures").count === 8,
    ind(d, "measures"),
  );
  check(
    "the owner's dashboard counts all nine measurements once",
    ind(dO, "measures").count === 9,
    ind(dO, "measures"),
  );
  check(
    "the dashboard shows the +200 effect once",
    ind(d, "impact").num === 1 && (ind(d, "impact").rows ?? []).some((r) => Number(r.diff) === 200),
    ind(d, "impact"),
  );

  // ---------- 6. re-importing and re-recording change nothing ----------
  const pv3 = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: nafes2,
      _rows: rows2,
      _replace: false,
    }),
    "preview3",
  );
  check(
    "re-importing the same national file adds nothing",
    pv3.summary.insert === 0 && pv3.rows[0]?.action === "keep",
    pv3.summary,
  );
  const cf3 = must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: nafes2,
      _rows: rows2,
      _replace: false,
      _fp: pv3.fp,
      _file: "نافس-بعدي.csv",
    }),
    "confirm3",
  );
  check("confirming it writes no new result", cf3.inserted === 0 && cf3.replaced === 0, cf3);
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "before re-impact");
  must(
    await owner.c.rpc("sv5_act_impact", {
      _id: act,
      _rev: a.rev,
      _measure: nafes2,
      _status: "met",
      _note: "تسجيل مصحح لنفس القياس",
      _values: ["580"],
    }),
    "re-impact",
  );
  const d2 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash2",
  );
  const d2O = must(
    await owner.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash2 owner",
  );
  check(
    "the effect is still counted once after re-recording",
    ind(d2, "impact").num === 1 &&
      ind(d2, "measures").count === 8 &&
      ind(d2O, "measures").count === 9,
    {
      i: ind(d2, "impact").num,
      m: ind(d2, "measures").count,
      o: ind(d2O, "measures").count,
    },
  );
  const { count: mCount } = await admin
    .from("sv5_measures")
    .select("id", { count: "exact", head: true })
    .eq("org_id", org);
  const { count: rCount } = await admin
    .from("sv5_results")
    .select("id", { count: "exact", head: true })
    .eq("measure_id", nafes);
  check("the database holds nine measures and two نافس results", mCount === 9 && rCount === 2, {
    mCount,
    rCount,
  });

  // ---------- 7. scope and privacy ----------
  await refused(out.c, "sv5_measure_get", { _id: nafes }, "outsider reading the national result");
  await refused(
    t1.c,
    "sv5_measure_save",
    {
      _id: null,
      _rev: null,
      _p: {
        ...M("nafes", "نافس لمعلمة أخرى", "2026-10-01", "بداية"),
        subject_id: subj2.id,
        course_id: null,
      },
    },
    "teacher outside scope",
  );
  const oList = must(
    await out.c.rpc("sv5_measure_list", { _org: org }),
    "outsider list",
  ) as unknown[];
  check("an outsider sees no national results", (oList ?? []).length === 0, oList);

  mkdirSync("/tmp/browser/svstd", { recursive: true });
  writeFileSync(
    "/tmp/browser/svstd/fixture.json",
    JSON.stringify({
      pw,
      org,
      school: A,
      student: a1.id,
      nafes,
      nafes2,
      qudrat,
      tahsili,
      diag,
      plan: act,
      users: {
        owner: owner.email,
        pr: pr.email,
        sup: sup.email,
        t1: t1.email,
        out: out.email,
      },
    }),
  );
  console.log(`\n${ok} passed, ${bad} failed`);
  if (bad) process.exit(1);
}

if (process.argv.includes("--teardown")) {
  await teardown();
} else {
  await main();
}
