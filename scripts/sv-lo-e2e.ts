import "./lib/user-pool.ts";
// Learning-outcomes impact journey on the TEST database only.
// A test student scores 38 before the intervention; an improvement plan (action) is written from that
// measurement, approved by someone else, executed, and a later measurement of 58 records the effect.
// The journey proves: +20 points in the plan, the dashboard and the exported report; each measurement
// counts once; a draft plan and a finished plan with no later measurement never count as a result.
// Run: NODE_PATH=node_modules bun scripts/sv-lo-e2e.ts [--teardown removes svlo- data]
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
  pw = "Svlo-" + crypto.randomUUID();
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

// the dashboard period that contains the whole journey
const FROM = "2026-09-01",
  TO = "2026-12-31";
const ind = (dash: unknown, key: string) =>
  (dash?.indicators ?? []).find((x) => x.key === key) ?? {};

async function user(tag: string, name: string) {
  const email = `svlo-${tag}-${run}@rikaz.test`;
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
    .like("full_name", "%نواتج التعلم%");
  const uids = (us ?? []).map((u) => u.id as string);
  const { data: os } = await admin
    .from("organizations")
    .select("id")
    .in("created_by", uids.length ? uids : ["00000000-0000-0000-0000-000000000000"])
    .like("name", "مؤسسة نواتج التعلم %");
  const tr = new TestRun(admin, "sv-lo-e2e");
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
  const owner = await user("owner", "مدير نظام نواتج التعلم"),
    pr = await user("pr", "مديرة مدرسة نواتج التعلم"),
    sup = await user("sup", "أ. سلمى مشرفة نواتج التعلم"),
    t1 = await user("t1", "أ. نورة معلمة نواتج التعلم"),
    out = await user("out", "زائر نواتج التعلم");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `مؤسسة نواتج التعلم ${run}`,
      _school_name: "مدرسة القياس",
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
        reason: "اختبار رحلة نواتج التعلم",
      },
    }),
    "assignment",
  );
  // the test student: identified only by national ID / C-Smart, enrolled in the measured section
  const NAT = "1" + String(run).slice(-9),
    CS = "CS" + String(run).slice(-8);
  const stu = must(
    await admin
      .from("students")
      .insert({
        school_id: A,
        full_name: "طالب القياس التجريبي",
        national_id: NAT,
        csmart_no: CS,
        gender: "male",
      })
      .select("id")
      .single(),
    "student",
  );
  must(
    await admin.from("enrollments").insert({
      school_id: A,
      student_id: stu.id,
      section_id: sec.id,
      year_id: year.id,
      status: "active",
      start_date: "2026-08-20",
    }),
    "enrollment",
  );

  // ---------- 1. baseline measurement: the student scores 38 ----------
  const base = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: A,
        kind: "diagnostic",
        title: "القياس القبلي — علوم",
        source_note: "ملف نتائج يدوي من مدرسة القياس",
        measured_on: "2026-10-01",
        year_id: year.id,
        term_id: term.id,
        period_label: "بداية الفصل الأول",
        grade_id: grade.id,
        section_ids: [sec.id],
        subject_id: subj.id,
        course_id: course.id,
        scale_max: "100",
        scale_note: "من ١٠٠",
      },
    }),
    "baseline measure",
  ) as string;
  check("baseline measure created", !!base, base);
  const rows = [
    {
      row: 2,
      national_id: NAT,
      name: "طالب القياس",
      score: "38",
      status: "present",
    },
  ];
  const pv = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: base,
      _rows: rows,
      _replace: false,
    }),
    "preview",
  );
  check(
    "preview: one row to insert, no error",
    pv.summary.insert === 1 && pv.rows[0]?.error === null,
    pv.summary,
  );
  const cf = must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: base,
      _rows: rows,
      _replace: false,
      _fp: pv.fp,
      _file: "قبلي.csv",
    }),
    "confirm",
  );
  check("import writes the 38 result once", cf.inserted === 1 && cf.replaced === 0, cf);
  const res = must(await sup.c.rpc("sv5_result_list", { _measure: base }), "results") as unknown[];
  check(
    "baseline result reads back as 38",
    res.length === 1 && Number(res[0].score) === 38 && res[0].status === "present",
    res,
  );
  const an = must(
    await sup.c.rpc("sv5_analysis", {
      _measure: base,
      _mastery: null,
      _section: null,
    }),
    "analysis",
  );
  check(
    "baseline analysis: mean 38 of 100",
    Number(an.present) === 1 && Number(an.mean) === 38 && Number(an.mean_pct) === 38,
    { mean: an.mean, pct: an.mean_pct },
  );

  const d0 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash0",
  );
  check(
    "dashboard counts the baseline measure once",
    ind(d0, "measures").count === 1,
    ind(d0, "measures"),
  );
  check(
    "dashboard has no plan yet",
    ind(d0, "actions").count === 0 && ind(d0, "impact").state === "not_measured",
    { a: ind(d0, "actions"), i: ind(d0, "impact") },
  );

  // ---------- 2. the improvement plan is written from that measurement ----------
  const PLAN = {
    measure_id: base,
    title: "خطة علاج الكسور لطالب القياس",
    evidence: "٣٨ من ١٠٠ في القياس القبلي: الكسور أكثر المهارات تكرارًا في الفجوات",
    target_kind: "measure",
    goals: "رفع نتيجة طالب القياس في اختبار العلوم بعد حصص علاجية أسبوعية",
    indicators: [
      {
        label: "نتيجة اختبار العلوم",
        baseline: "38",
        target: "58",
        unit: "درجة",
      },
    ],
    due_on: "2026-12-20",
    owner_id: pr.id,
  };
  const act = must(
    await sup.c.rpc("sv5_act_save", { _id: null, _rev: null, _p: PLAN }),
    "plan",
  ) as string;
  let a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "plan get");
  check(
    "plan saved as a draft with the 38 baseline",
    a.status === "draft" &&
      Number(a.result_snapshot?.mean) === 38 &&
      a.indicators[0]?.baseline === "38" &&
      a.indicators[0]?.target === "58",
    a.status,
  );
  const d1 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash1",
  );
  check(
    "a draft plan is not counted on the dashboard",
    ind(d1, "actions").count === 0 && ind(d1, "impact").count === 0,
    { a: ind(d1, "actions"), i: ind(d1, "impact") },
  );
  check(
    "a draft plan is not a measured result",
    ind(d1, "impact").state === "not_measured",
    ind(d1, "impact"),
  );
  const tList = must(await t1.c.rpc("sv5_act_list", { _org: org }), "teacher acts") as unknown[];
  check(
    "the course teacher does not see the draft plan",
    !tList.some((x) => x.id === act),
    tList.map((x) => x.status),
  );
  await refused(
    out.c,
    "sv5_measure_get",
    { _id: base },
    "outsider cannot read the baseline measure",
  );

  // ---------- 3. someone else approves it, then it is executed ----------
  must(await sup.c.rpc("sv5_act_submit", { _id: act, _rev: a.rev }), "submit");
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "plan after submit");
  check("plan is waiting for review", a.status === "submitted", a.status);
  const d2 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash2",
  );
  check(
    "a submitted plan counts as sent, not done",
    ind(d2, "actions").den === 1 && ind(d2, "actions").num === 0,
    ind(d2, "actions"),
  );
  check(
    "the responsible person cannot review their own plan",
    (await refused(
      pr.c,
      "sv5_act_review",
      { _id: act, _rev: a.rev, _decision: "approve", _note: "موافق" },
      "owner_id review",
    )) !== "",
  );
  must(
    await owner.c.rpc("sv5_act_review", {
      _id: act,
      _rev: a.rev,
      _decision: "approve",
      _note: "الخطة واضحة ومؤشرها من النتيجة نفسها",
    }),
    "approve",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "approved plan");
  check(
    "plan approved by someone else",
    a.status === "approved" && a.reviewer && a.reviewer !== a.creator,
    { r: a.reviewer, c: a.creator },
  );
  must(
    await pr.c.rpc("sv5_act_progress", {
      _id: act,
      _rev: a.rev,
      _kind: "start",
      _note: "",
    }),
    "start",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "running plan");
  must(
    await pr.c.rpc("sv5_act_progress", {
      _id: act,
      _rev: a.rev,
      _kind: "followup",
      _note: "أربع حصص علاجية حتى الآن",
    }),
    "followup",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "after followup");
  must(
    await pr.c.rpc("sv5_act_progress", {
      _id: act,
      _rev: a.rev,
      _kind: "done",
      _note: "انتهت الحصص العلاجية مع إعادة تقويم",
    }),
    "done",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "done plan");
  check("plan execution finished", a.status === "done", a.status);
  const d3 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash3",
  );
  check(
    "a finished plan counts as done",
    ind(d3, "actions").num === 1 && ind(d3, "actions").den === 1,
    ind(d3, "actions"),
  );
  check(
    "a finished plan without a later measurement is not a result",
    ind(d3, "impact").num === 0 &&
      ind(d3, "impact").den === 1 &&
      ind(d3, "impact").state === "zero",
    ind(d3, "impact"),
  );

  // ---------- 4. the later measurement: the same student scores 58 ----------
  const post = must(
    await sup.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: A,
        kind: "final",
        title: "القياس البعدي — علوم",
        source_note: "ملف نتائج يدوي من مدرسة القياس",
        measured_on: "2026-11-20",
        year_id: year.id,
        term_id: term.id,
        period_label: "نهاية الفصل الأول",
        grade_id: grade.id,
        section_ids: [sec.id],
        subject_id: subj.id,
        course_id: course.id,
        scale_max: "100",
        scale_note: "من ١٠٠",
      },
    }),
    "post measure",
  ) as string;
  const rows2 = [
    {
      row: 2,
      national_id: NAT,
      name: "طالب القياس",
      score: "58",
      status: "present",
    },
  ];
  const pv2 = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: post,
      _rows: rows2,
      _replace: false,
    }),
    "preview2",
  );
  must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: post,
      _rows: rows2,
      _replace: false,
      _fp: pv2.fp,
      _file: "بعدي.csv",
    }),
    "confirm2",
  );
  const cmp = must(await sup.c.rpc("sv5_compare", { _a: base, _b: post }), "compare");
  check("the two measurements are comparable", cmp.comparable === true, cmp.reasons);
  check("the improvement is exactly +20 points", Number(cmp.point_diff) === 20, cmp.point_diff);
  check(
    "percent change is kept separate from points",
    Number(cmp.pct_change) === 52.63 && Number(cmp.paired) === 1,
    { p: cmp.pct_change, paired: cmp.paired },
  );
  check(
    "the small sample is warned about, not hidden",
    (cmp.warnings ?? []).some((w: string) => w.includes("عينة صغيرة")),
    cmp.warnings,
  );

  // ---------- 5. the effect is recorded against the plan ----------
  check(
    "the responsible person cannot measure their own plan",
    (await refused(
      pr.c,
      "sv5_act_impact",
      {
        _id: act,
        _rev: a.rev,
        _measure: post,
        _status: "met",
        _note: "اختبار بعدي بعد الحصص العلاجية",
        _values: ["58"],
      },
      "owner_id impact",
    )) !== "",
  );
  check(
    "the baseline itself cannot be the later measurement",
    (await refused(
      sup.c,
      "sv5_act_impact",
      {
        _id: act,
        _rev: a.rev,
        _measure: base,
        _status: "met",
        _note: "نفس القياس لا يصلح قياس أثر",
        _values: ["58"],
      },
      "same measure impact",
    )) !== "",
  );
  check(
    "no measurement means no effect",
    (await refused(
      sup.c,
      "sv5_act_impact",
      {
        _id: act,
        _rev: a.rev,
        _measure: null,
        _status: "met",
        _note: "بلا قياس لاحق إطلاقا",
        _values: [],
      },
      "no measure impact",
    )) !== "",
  );
  must(
    await owner.c.rpc("sv5_act_impact", {
      _id: act,
      _rev: a.rev,
      _measure: post,
      _status: "met",
      _note: "اختبار بعدي من نفس السلّم بعد ثمانية أسابيع من الحصص العلاجية",
      _values: ["58"],
    }),
    "impact",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "plan with impact");
  check(
    "the plan shows the effect as achieved",
    a.impact_status === "met" && a.impact_measure_id === post,
    { s: a.impact_status, m: a.impact_measure_id },
  );
  check(
    "the plan itself carries +20 points",
    Number(a.impact_snapshot?.compare?.point_diff) === 20,
    a.impact_snapshot?.compare,
  );
  check(
    "the plan shows 38 → 58 for its own indicator",
    a.impact_snapshot?.values?.[0]?.actual === "58" &&
      a.impact_snapshot?.values?.[0]?.baseline === "38" &&
      a.impact_snapshot?.values?.[0]?.target === "58",
    a.impact_snapshot?.values,
  );
  const d4 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash4",
  );
  check(
    "the dashboard shows the measured effect once",
    ind(d4, "impact").num === 1 &&
      ind(d4, "impact").den === 1 &&
      ind(d4, "impact").state === "value",
    ind(d4, "impact"),
  );
  check(
    "the dashboard counts both measurements once",
    ind(d4, "measures").count === 2,
    ind(d4, "measures"),
  );
  check(
    "the dashboard report row for the effect carries the +20",
    (ind(d4, "impact").rows ?? []).some((r) => Number(r.diff) === 20),
    ind(d4, "impact").rows,
  );

  // ---------- 6. the same measurement is never counted twice ----------
  const pv3 = must(
    await sup.c.rpc("sv5_import_preview", {
      _measure: post,
      _rows: rows2,
      _replace: false,
    }),
    "preview3",
  );
  check(
    "re-importing the same file adds nothing",
    pv3.summary.insert === 0 && pv3.rows[0]?.action === "keep",
    pv3.summary,
  );
  const cf3 = must(
    await sup.c.rpc("sv5_import_confirm", {
      _measure: post,
      _rows: rows2,
      _replace: false,
      _fp: pv3.fp,
      _file: "بعدي.csv",
    }),
    "confirm3",
  );
  check("confirming it writes no new result", cf3.inserted === 0 && cf3.replaced === 0, cf3);
  const res2 = must(
    await sup.c.rpc("sv5_result_list", { _measure: post }),
    "results2",
  ) as unknown[];
  check(
    "the later measurement still holds one 58 result",
    res2.length === 1 && Number(res2[0].score) === 58,
    res2,
  );
  const d5 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash5",
  );
  check(
    "the dashboard still counts two measures and one effect",
    ind(d5, "measures").count === 2 && ind(d5, "impact").num === 1,
    { m: ind(d5, "measures").count, i: ind(d5, "impact").num },
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "plan before re-impact");
  must(
    await owner.c.rpc("sv5_act_impact", {
      _id: act,
      _rev: a.rev,
      _measure: post,
      _status: "met",
      _note: "تسجيل مصحح لأثر نفس القياس البعدي بعد مراجعة الورقة",
      _values: ["58"],
    }),
    "re-impact",
  );
  a = must(await sup.c.rpc("sv5_act_get", { _id: act }), "plan after re-impact");
  check(
    "re-recording the effect keeps one measurement, not two",
    a.impact_measure_id === post && Number(a.impact_snapshot?.compare?.point_diff) === 20,
    { m: a.impact_measure_id },
  );
  const d6 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash6",
  );
  check(
    "the effect is still counted once after re-recording",
    ind(d6, "impact").num === 1 && ind(d6, "measures").count === 2,
    { i: ind(d6, "impact").num, m: ind(d6, "measures").count },
  );
  const { count: mCount } = await admin
    .from("sv5_measures")
    .select("id", { count: "exact", head: true })
    .eq("org_id", org);
  const { count: rCount } = await admin
    .from("sv5_results")
    .select("id", { count: "exact", head: true })
    .eq("measure_id", base);
  check("the database holds two measures and one baseline result", mCount === 2 && rCount === 1, {
    mCount,
    rCount,
  });

  // ---------- 7. a finished plan with no later measurement is never a result ----------
  const act2 = must(
    await sup.c.rpc("sv5_act_save", {
      _id: null,
      _rev: null,
      _p: {
        ...PLAN,
        title: "خطة بلا قياس لاحق",
        evidence: "خطة ثانية من نفس القياس القبلي لمتابعة الأثر لاحقًا",
      },
    }),
    "plan2",
  ) as string;
  let b = must(await sup.c.rpc("sv5_act_get", { _id: act2 }), "plan2 get");
  must(await sup.c.rpc("sv5_act_submit", { _id: act2, _rev: b.rev }), "submit2");
  b = must(await sup.c.rpc("sv5_act_get", { _id: act2 }), "plan2 submitted");
  must(
    await owner.c.rpc("sv5_act_review", {
      _id: act2,
      _rev: b.rev,
      _decision: "approve",
      _note: "معتمدة للمتابعة",
    }),
    "approve2",
  );
  b = must(await sup.c.rpc("sv5_act_get", { _id: act2 }), "plan2 approved");
  check(
    "an approved plan cannot measure its effect yet",
    (await refused(
      sup.c,
      "sv5_act_impact",
      {
        _id: act2,
        _rev: b.rev,
        _measure: post,
        _status: "met",
        _note: "لم تبدأ التنفيذ بعد",
        _values: ["58"],
      },
      "before start impact",
    )) !== "",
  );
  must(
    await pr.c.rpc("sv5_act_progress", {
      _id: act2,
      _rev: b.rev,
      _kind: "start",
      _note: "",
    }),
    "start2",
  );
  b = must(await sup.c.rpc("sv5_act_get", { _id: act2 }), "plan2 running");
  must(
    await pr.c.rpc("sv5_act_progress", {
      _id: act2,
      _rev: b.rev,
      _kind: "done",
      _note: "انتهت الخطة الثانية ولم يُجرَ قياس بعدها",
    }),
    "done2",
  );
  b = must(await sup.c.rpc("sv5_act_get", { _id: act2 }), "plan2 done");
  check(
    "a finished plan with no later measurement stays unmeasured",
    b.status === "done" && b.impact_status === "not_measured",
    { s: b.status, i: b.impact_status },
  );
  const d7 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash7",
  );
  check(
    "two finished plans, only one measured effect",
    ind(d7, "actions").num === 2 &&
      ind(d7, "actions").den === 2 &&
      ind(d7, "impact").num === 1 &&
      ind(d7, "impact").den === 2,
    { a: ind(d7, "actions"), i: ind(d7, "impact") },
  );

  // ---------- 8. a new draft changes nothing ----------
  const act3 = must(
    await sup.c.rpc("sv5_act_save", {
      _id: null,
      _rev: null,
      _p: {
        ...PLAN,
        title: "مسودة خطة جديدة",
        evidence: "مسودة لم تُرسَل بعد ولا تُحسب في أي رقم",
      },
    }),
    "plan3",
  ) as string;
  const d8 = must(
    await sup.c.rpc("sv5_dash", {
      _org: org,
      _school: null,
      _from: FROM,
      _to: TO,
    }),
    "dash8",
  );
  check(
    "a new draft changes no dashboard number",
    ind(d8, "actions").den === 2 && ind(d8, "impact").num === 1 && ind(d8, "measures").count === 2,
    { a: ind(d8, "actions"), i: ind(d8, "impact") },
  );
  check(
    "the draft belongs to its writer only",
    (must(await sup.c.rpc("sv5_act_list", { _org: org }), "sup acts") as unknown[]).some(
      (x) => x.id === act3,
    ) &&
      !(must(await t1.c.rpc("sv5_act_list", { _org: org }), "t1 acts") as unknown[]).some(
        (x) => x.id === act3,
      ),
    "draft visibility",
  );
  const oList = must(await out.c.rpc("sv5_act_list", { _org: org }), "outsider acts") as unknown[];
  check("an outsider sees no plans at all", oList.length === 0, oList);

  // ---------- 9. a measurement from another subject is not an effect ----------
  // only the owner has scope over a subject the supervisor's assignment does not cover
  const other = must(
    await owner.c.rpc("sv5_measure_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: A,
        kind: "final",
        title: "قياس لغة عربية",
        source_note: "ملف نتائج يدوي من مدرسة القياس",
        measured_on: "2026-11-25",
        year_id: year.id,
        term_id: term.id,
        period_label: "نهاية الفصل الأول",
        grade_id: grade.id,
        section_ids: [sec.id],
        subject_id: subj2.id,
        scale_max: "100",
      },
    }),
    "other measure",
  ) as string;
  const rows3 = [
    {
      row: 2,
      national_id: NAT,
      name: "طالب القياس",
      score: "58",
      status: "present",
    },
  ];
  const pv4 = must(
    await owner.c.rpc("sv5_import_preview", {
      _measure: other,
      _rows: rows3,
      _replace: false,
    }),
    "preview4",
  );
  must(
    await owner.c.rpc("sv5_import_confirm", {
      _measure: other,
      _rows: rows3,
      _replace: false,
      _fp: pv4.fp,
      _file: "عربي.csv",
    }),
    "confirm4",
  );
  const msg = await refused(
    owner.c,
    "sv5_act_impact",
    {
      _id: act,
      _rev: must(await sup.c.rpc("sv5_act_get", { _id: act }), "plan rev").rev,
      _measure: other,
      _status: "met",
      _note: "قياس من مادة أخرى لا يثبت أثر خطة العلوم",
      _values: ["58"],
    },
    "other subject impact",
  );
  check(
    "another subject cannot stand as the effect",
    msg.includes("المادة") || msg.includes("نفسهما"),
    msg,
  );
  const cmp2 = must(await owner.c.rpc("sv5_compare", { _a: base, _b: other }), "compare other");
  check(
    "comparing across subjects is refused as incomparable",
    cmp2.comparable === false && (cmp2.reasons ?? []).some((r: string) => r.includes("المادة")),
    cmp2.reasons,
  );

  // the browser journey drives the same accounts, so the run's own ids and password are written out
  mkdirSync("/tmp/browser/svlo", { recursive: true });
  writeFileSync(
    "/tmp/browser/svlo/fixture.json",
    JSON.stringify({
      pw,
      org,
      school: A,
      student: stu.id,
      base,
      post,
      other,
      plan: act,
      plan_no_measure: act2,
      plan_draft: act3,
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
  // the fixture is this run's own data: remove it unless --keep asks for it to stay for the browser journey
  if (!process.argv.includes("--keep")) await teardown();
  if (bad) process.exitCode = 1;
}

if (process.argv.includes("--teardown")) await teardown();
else await main();
