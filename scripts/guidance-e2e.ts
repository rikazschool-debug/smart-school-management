import "./lib/user-pool.ts";
// Student guidance stage 1 (referrals + permissions) on the hosted TEST database with synthetic rpx- accounts only.
// Run: NODE_PATH=node_modules bun scripts/guidance-e2e.ts  (--keep leaves data + /tmp/browser/guidance/fixture.json; --teardown removes rpx- data)
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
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
const run = Date.now(),
  pw = "Rpx-" + crypto.randomUUID();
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

async function teardown() {
  const uids: string[] = [];
  for (let page = 1; ; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    const us = data?.users ?? [];
    us.filter((u) => u.email?.startsWith("rpx-")).forEach((u) => uids.push(u.id));
    if (us.length < 1000) break;
  }
  if (!uids.length) return console.log("nothing to clean");
  const { data: os } = await admin.from("organizations").select("id").in("created_by", uids);
  const tr = new TestRun(admin, "guidance-e2e");
  uids.forEach((u) => tr.addUser(u));
  for (const o of os ?? []) {
    const { data: ss } = await admin.from("schools").select("id").eq("org_id", o.id);
    (ss ?? []).forEach((x) => tr.addSchool(x.id));
  }
  await tr.deleteNotifications();
  for (const o of os ?? []) await tr.purgeOrg(o.id);
  for (const u of uids) await admin.auth.admin.deleteUser(u);
  console.log(`removed ${uids.length} users, ${os?.length ?? 0} orgs`);
}
async function user(tag: string, name: string) {
  const email = `rpx-${tag}-${run}@rikaz.test`;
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
  return { c, email, id: s.data.user!.id };
}
const iso = (min: number) => new Date(Date.now() + min * 60000).toISOString();

async function main() {
  const owner = await user("owner", "مالك التوجيه"),
    co = await user("co", "أ. منى الموجّهة"),
    t1 = await user("t1", "أ. نورة المعلمة"),
    t2 = await user("t2", "أ. هند معلمة أخرى");
  const s1 = await user("s1", "سارة"),
    g1 = await user("g1", "ولي أمر سارة"),
    pr = await user("pr", "مديرة الفرع"),
    x = await user("x", "مالك مؤسسة أخرى");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `مؤسسة توجيه ${run}`,
      _school_name: "فرع التوجيه",
    }),
    "org",
  ) as string;
  must(
    await x.c.rpc("create_organization", {
      _org_name: `مؤسسة أخرى ${run}`,
      _school_name: "فرع آخر",
    }),
    "org2",
  );
  const S = must(
    await owner.c.from("schools").select("id").eq("org_id", org).single(),
    "school",
  )!.id;
  const ins = async (t: string, v: unknown) =>
    must(
      await (["teachers", "students", "guardians", "enrollments"].includes(t) ? admin : owner.c)
        .from(t)
        .insert({ ...v, school_id: S })
        .select()
        .single(),
      t,
    );
  const year = await ins("academic_years", {
    name: "1448/1449",
    start_date: "2026-08-20",
    end_date: "2027-06-10",
    is_current: true,
  });
  const term = await ins("terms", {
    year_id: year.id,
    name: "الفصل الأول",
    start_date: "2026-08-20",
    end_date: "2027-01-10",
  });
  const stage = await ins("stages", { name: "المتوسطة" });
  const grade = await ins("grades", { name: "ثاني", stage_id: stage.id });
  const secA = await ins("sections", {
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
    section_id: secA.id,
  });
  const te1 = await ins("teachers", {
      full_name: "أ. نورة المعلمة",
      email: t1.email,
      department_id: dep.id,
    }),
    te2 = await ins("teachers", {
      full_name: "أ. هند",
      email: t2.email,
      department_id: dep.id,
    });
  const st = [
    await ins("students", {
      full_name: "سارة المحالة",
      csmart_no: `CS${run}1`,
    }),
    await ins("students", { full_name: "ليان", csmart_no: `CS${run}2` }),
  ];
  const gu1 = await ins("guardians", { full_name: "ولي أمر سارة" });
  await admin.from("teachers").update({ user_id: t1.id }).eq("id", te1.id);
  await admin.from("teachers").update({ user_id: t2.id }).eq("id", te2.id);
  await admin.from("students").update({ user_id: s1.id }).eq("id", st[0].id);
  await admin.from("guardians").update({ user_id: g1.id }).eq("id", gu1.id);
  await admin.from("student_guardians").insert({
    school_id: S,
    student_id: st[0].id,
    guardian_id: gu1.id,
    relationship: "father",
    verified: true,
    can_follow: true,
  });
  for (const s of st)
    await ins("enrollments", {
      student_id: s.id,
      section_id: secA.id,
      year_id: year.id,
      start_date: "2026-08-20",
    });
  await admin.from("teacher_assignments").insert({
    school_id: S,
    course_id: course.id,
    teacher_id: te1.id,
    start_date: "2026-08-20",
    status: "approved",
  });
  for (const [u, role] of [
    [co, "counselor"],
    [t1, "teacher"],
    [t2, "teacher"],
    [s1, "student"],
    [g1, "guardian"],
    [pr, "principal"],
  ] as const)
    must(
      await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: S, role }),
      "member " + role,
    );
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
  }).format(new Date());
  const R = (extra: unknown = {}) => ({
    kind: "referral",
    title: "إحالة — سلوك",
    category: "behavioral",
    area: "teacher",
    status: "draft",
    student_id: st[0].id,
    description: "",
    goals: [],
    plan: {},
    ...extra,
  });
  const meT = must(await t1.c.rpc("edu_guidance_me", { _school: S }), "me t1"),
    meC = must(await co.c.rpc("edu_guidance_me", { _school: S }), "me co");
  check(
    "teacher may refer but is not a counselor; counselor is",
    meT.can_refer && !meT.counselor && meC.counselor,
    { meT, meC },
  );
  const pool = must(
    await t1.c.rpc("edu_pool", { _school: S, _kind: "referral", _q: "" }),
    "pool",
  ) as unknown[];
  check(
    "teacher pool = assigned students with C-Smart and placement",
    pool.length === 2 && pool.every((p) => p.csmart && p.section === "أ"),
    pool,
  );
  check(
    "unassigned teacher pool is empty",
    (
      must(
        await t2.c.rpc("edu_pool", { _school: S, _kind: "referral", _q: "" }),
        "pool2",
      ) as unknown[]
    ).length === 0,
  );
  check(
    "unassigned teacher cannot refer the student",
    !!(await t2.c.rpc("edu_save", { _school: S, _id: null, _rev: null, _p: R() })).error,
  );
  const d = await t1.c.rpc("edu_save", {
    _school: S,
    _id: null,
    _rev: null,
    _p: R({ plan: { class_tips: "حقن", observed_on: today } }),
  });
  check("teacher saves a draft referral", !d.error, d.error);
  const id = d.data as string;
  let r = must(await t1.c.rpc("edu_detail", { _id: id }), "d1");
  check(
    "draft gets an internal REF number and limited teacher view",
    /^REF-\d{4}$/.test(r.ref_no) && r.limited === true && r.status === "draft",
    r,
  );
  check("teacher cannot inject counselor fields", !r.plan.class_tips, r.plan);
  check(
    "send without factual notes refused",
    !!(
      await t1.c.rpc("edu_save", {
        _school: S,
        _id: id,
        _rev: r.rev,
        _p: R({ status: "sent", plan: { observed_on: today } }),
      })
    ).error,
  );
  check(
    "future observation date refused",
    !!(
      await t1.c.rpc("edu_save", {
        _school: S,
        _id: id,
        _rev: r.rev,
        _p: R({
          status: "sent",
          description: "تأخر عن الحصة الأولى أربع مرات",
          plan: { observed_on: "2099-01-01" },
        }),
      })
    ).error,
  );
  check(
    "teacher cannot set a triage status",
    !!(
      await t1.c.rpc("edu_save", {
        _school: S,
        _id: id,
        _rev: r.rev,
        _p: R({
          status: "accepted",
          description: "تأخر عن الحصة الأولى أربع مرات",
          plan: { observed_on: today },
        }),
      })
    ).error,
  );
  const sent = await t1.c.rpc("edu_save", {
    _school: S,
    _id: id,
    _rev: r.rev,
    _p: R({
      status: "sent",
      description: "تأخر عن الحصة الأولى أربع مرات خلال أسبوعين",
      plan: {
        observed_on: today,
        context: "class",
        frequency: "repeated",
        prior_support: "حديث فردي",
      },
    }),
  });
  check("complete referral is sent", !sent.error, sent.error);
  r = must(await t1.c.rpc("edu_detail", { _id: id }), "d2");
  check(
    "teacher cannot edit after sending",
    !!(
      await t1.c.rpc("edu_save", {
        _school: S,
        _id: id,
        _rev: r.rev,
        _p: R({
          status: "sent",
          description: "تعديل بعد الإرسال للطالب",
          plan: { observed_on: today },
        }),
      })
    ).error,
  );
  check(
    "teacher cannot triage",
    !!(
      await t1.c.rpc("edu_ref_act", {
        _id: id,
        _rev: r.rev,
        _action: "accept",
        _p: {},
      })
    ).error,
  );
  const b = must(await co.c.rpc("edu_guidance_board", { _school: S }), "board");
  check(
    "board counts one new referral and lists it without category",
    b.new_referrals === 1 &&
      b.items.length === 1 &&
      b.items[0].category === undefined &&
      b.items[0].reason === "new",
    b,
  );
  check(
    "teacher cannot open the counselor board",
    !!(await t1.c.rpc("edu_guidance_board", { _school: S })).error,
  );
  let c = must(await co.c.rpc("edu_detail", { _id: id }), "co d");
  check("counselor sees full referral (not limited)", !c.limited && c.status === "sent", c);
  check(
    "needs_info without a note refused",
    !!(
      await co.c.rpc("edu_ref_act", {
        _id: id,
        _rev: c.rev,
        _action: "needs_info",
        _p: {},
      })
    ).error,
  );
  check(
    "needs_info with note",
    !(
      await co.c.rpc("edu_ref_act", {
        _id: id,
        _rev: c.rev,
        _action: "needs_info",
        _p: { note: "حدّد الحصص التي تأخر فيها" },
      })
    ).error,
  );
  check(
    "stale revision refused",
    !!(
      await co.c.rpc("edu_ref_act", {
        _id: id,
        _rev: c.rev,
        _action: "triage",
        _p: {},
      })
    ).error,
  );
  r = must(await t1.c.rpc("edu_detail", { _id: id }), "d3");
  check(
    "teacher sees the request and may complete it",
    r.status === "needs_info" && r.can_edit && r.plan.request_note,
    r,
  );
  check(
    "teacher resends after completing",
    !(
      await t1.c.rpc("edu_save", {
        _school: S,
        _id: id,
        _rev: r.rev,
        _p: R({
          status: "sent",
          description: "تأخر في الحصة الأولى أيام الأحد والثلاثاء",
          plan: { observed_on: today, class_tips: "x" },
        }),
      })
    ).error,
  );
  r = must(await t1.c.rpc("edu_detail", { _id: id }), "d4");
  check(
    "counselor request note kept, teacher tips ignored",
    r.plan.request_note && !r.plan.class_tips,
    r.plan,
  );
  c = must(await co.c.rpc("edu_detail", { _id: id }), "co d2");
  must(
    await co.c.rpc("edu_ref_act", {
      _id: id,
      _rev: c.rev,
      _action: "triage",
      _p: {},
    }),
    "triage",
  );
  c = must(await co.c.rpc("edu_detail", { _id: id }), "co d3");
  must(
    await co.c.rpc("edu_ref_act", {
      _id: id,
      _rev: c.rev,
      _action: "accept",
      _p: { class_tips: "أجلسه في المقدمة وامدح الالتزام" },
    }),
    "accept",
  );
  c = must(await co.c.rpc("edu_detail", { _id: id }), "co d4");
  check("accepted without auto case", c.status === "accepted" && !c.plan.case_id, c.plan);
  const oc = await co.c.rpc("edu_ref_act", {
    _id: id,
    _rev: c.rev,
    _action: "open_case",
    _p: { category: "behavioral" },
  });
  check("counselor opens a linked case", !oc.error && oc.data.case_id, oc.error);
  const caseId = oc.data?.case_id as string;
  const kase = must(await co.c.rpc("edu_detail", { _id: caseId }), "case");
  check(
    "case has CASE number and referral link",
    /^CASE-\d{4}$/.test(kase.ref_no) && kase.plan.referral_id === id,
    kase,
  );
  c = must(await co.c.rpc("edu_detail", { _id: id }), "co d5");
  check(
    "second case for same referral refused",
    !!(
      await co.c.rpc("edu_ref_act", {
        _id: id,
        _rev: c.rev,
        _action: "open_case",
        _p: { category: "behavioral" },
      })
    ).error,
  );
  r = must(await t1.c.rpc("edu_detail", { _id: id }), "d5");
  check(
    "teacher sees tips but not the case link",
    r.plan.class_tips && !r.plan.case_id && !(r.followups ?? []).length,
    r.plan,
  );
  check(
    "teacher history does not reveal that a case was opened",
    !(r.events ?? []).some((e) => e.action === "ref_open_case"),
    (r.events ?? []).map((e) => e.action),
  );
  for (const [n, u] of [
    ["teacher", t1],
    ["other teacher", t2],
    ["student", s1],
    ["guardian", g1],
    ["principal", pr],
    ["other org", x],
  ] as const)
    check(
      `${n} cannot open the confidential case`,
      !!(await u.c.rpc("edu_detail", { _id: caseId })).error,
    );
  for (const [n, u] of [
    ["other teacher", t2],
    ["student", s1],
    ["guardian", g1],
    ["principal", pr],
    ["other org", x],
  ] as const)
    check(`${n} cannot open the referral`, !!(await u.c.rpc("edu_detail", { _id: id })).error);
  check(
    "owner keeps full access to the case (user decision)",
    !(await owner.c.rpc("edu_detail", { _id: caseId })).error,
  );
  const tf = must(
    await t2.c.rpc("edu_find", {
      _school: S,
      _kind: "case",
      _f: {},
      _offset: 0,
      _limit: 50,
    }),
    "find t2",
  );
  check("case search shows nothing to a teacher", tf.total === 0, tf.total);
  check(
    "close without reason refused",
    !!(
      await co.c.rpc("edu_ref_act", {
        _id: id,
        _rev: c.rev,
        _action: "close",
        _p: {},
      })
    ).error,
  );
  must(
    await co.c.rpc("edu_ref_act", {
      _id: id,
      _rev: c.rev,
      _action: "close",
      _p: { note: "تحسن الانضباط بعد المتابعة" },
    }),
    "close",
  );
  r = must(await t1.c.rpc("edu_detail", { _id: id }), "d6");
  check("teacher sees closed with reason", r.status === "closed" && r.plan.close_reason, r);
  c = must(await co.c.rpc("edu_detail", { _id: id }), "co d6");
  check(
    "reopen keeps history",
    !(
      await co.c.rpc("edu_ref_act", {
        _id: id,
        _rev: c.rev,
        _action: "reopen",
        _p: { note: "تكرر التأخر" },
      })
    ).error,
  );
  c = must(await co.c.rpc("edu_detail", { _id: id }), "co d7");
  check(
    "event history kept in order",
    ["ref_close", "ref_reopen"].every((a) => c.events.some((e) => e.action === a)) &&
      c.status === "triage",
    c.events.map((e) => e.action),
  );
  const { data: ns } = await admin
    .from("notifications")
    .select("title,body,link")
    .eq("user_id", t1.id);
  check(
    "teacher notification opens that exact referral",
    (ns ?? [])
      .filter((n) => n.link)
      .every((n) => n.link === `/app/student-guidance?tab=referrals&id=${id}`) &&
      (ns ?? []).some((n) => n.link),
    (ns ?? []).map((n) => n.link),
  );
  check(
    "teacher notified without student name or category",
    (ns ?? []).length >= 3 &&
      (ns ?? []).every(
        (n) => !`${n.title}${n.body}`.includes("سارة") && !`${n.title}${n.body}`.includes("سلوك"),
      ),
    ns,
  );
  // stage 2: case study
  check("case from referral starts as draft", kase.status === "draft", kase.status);
  const C = (k: unknown, extra: unknown = {}) => ({
    kind: "case",
    status: "open",
    student_id: st[0].id,
    teacher_id: null,
    course_id: null,
    category: "behavioral",
    title: k.title,
    description: k.description,
    priority: k.priority,
    due_date: null,
    record_date: k.record_date,
    goals: [],
    area: k.area,
    plan: k.plan,
    ...extra,
  });
  let k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k");
  check(
    "opening without need/assessment/goals refused",
    !!(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k),
      })
    ).error,
  );
  const goal = {
    actions: "جلسة فردية أسبوعية",
    owner: "الموجّه",
    due: "2026-12-15",
    indicator: "حضور منتظم 4 أسابيع",
  };
  check(
    "goal missing indicator refused",
    !!(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, {
          description: "يحتاج دعمًا في الانضباط الصباحي",
          goals: ["الانتظام الصباحي"],
          plan: {
            ...k.plan,
            assessment: "تقدير: ظرف نقل مؤقت",
            goal_details: [{ ...goal, indicator: "" }],
          },
        }),
      })
    ).error,
  );
  check(
    "report without source/date refused",
    !!(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, {
          status: "draft",
          plan: { ...k.plan, reports: [{ source: "", date: "" }] },
        }),
      })
    ).error,
  );
  const full = {
    description: "يحتاج دعمًا في الانضباط الصباحي",
    goals: ["الانتظام الصباحي"],
    plan: {
      ...k.plan,
      facts: "تأخر 4 مرات",
      statements: "الطالب: النقل يتأخر",
      assessment: "تقدير: ظرف نقل مؤقت",
      track: "school",
      reports: [
        {
          source: "مستشفى (اصطناعي)",
          date: "2026-11-01",
          recommendations: "متابعة",
        },
      ],
      goal_details: [goal],
    },
  };
  check(
    "complete case is approved (open)",
    !(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, full),
      })
    ).error,
  );
  k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k2");
  check(
    "facts, statements and assessment stored separately",
    k.status === "open" && k.plan.facts && k.plan.statements && k.plan.assessment,
    k.plan,
  );
  check(
    "approved case cannot go back to draft",
    !!(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, { ...full, status: "draft" }),
      })
    ).error,
  );
  check(
    "teacher cannot edit the case",
    !!(
      await t1.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, full),
      })
    ).error,
  );
  check(
    "close without outcome refused",
    !!(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, { ...full, status: "closed" }),
      })
    ).error,
  );
  check(
    "close with outcome and reason",
    !(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, {
          ...full,
          status: "closed",
          plan: {
            ...full.plan,
            outcome: "improved",
            close_reason: "انتظم أربعة أسابيع",
          },
        }),
      })
    ).error,
  );
  k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k3");
  check(
    "reopen without reason refused",
    !!(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, { ...full, status: "following", plan: k.plan }),
      })
    ).error,
  );
  check(
    "reopen with reason",
    !(
      await co.c.rpc("edu_save", {
        _school: S,
        _id: caseId,
        _rev: k.rev,
        _p: C(k, {
          ...full,
          status: "following",
          plan: { ...k.plan, reopen_reason: "عاد التأخر" },
        }),
      })
    ).error,
  );
  k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k4");
  check(
    "history keeps close and reopen",
    k.events.filter((e) => e.action === "update").length >= 3 && k.status === "following",
    k.events.length,
  );
  check(
    "teacher still cannot read the case",
    !!(await t1.c.rpc("edu_detail", { _id: caseId })).error,
  );
  // stage 3: sessions, appointments, follow-ups, attachments, guardian summaries
  const tomorrow = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
  }).format(new Date(Date.now() + 86400000));
  const c2 = must(
    await co.c.rpc("edu_save", {
      _school: S,
      _id: null,
      _rev: null,
      _p: {
        ...C({
          title: "دراسة حالة",
          description: "",
          priority: "normal",
          record_date: today,
          area: "individual",
          plan: { source: "observation" },
        }),
        student_id: st[1].id,
        ...full,
        plan: { ...full.plan, referral_id: undefined, source: "observation" },
      },
    }),
    "case2",
  ) as string;
  check(
    "planned appointment in the past refused",
    !!(
      await co.c.rpc("edu_case_session_save", {
        _p: {
          case_ids: [caseId],
          mode: "individual",
          status: "planned",
          session_date: "2026-01-01",
          activity: "جلسة",
        },
      })
    ).error,
  );
  check(
    "done session in the future refused",
    !!(
      await co.c.rpc("edu_case_session_save", {
        _p: {
          case_ids: [caseId],
          mode: "individual",
          status: "done",
          session_date: tomorrow,
          activity: "جلسة",
        },
      })
    ).error,
  );
  check(
    "teacher cannot add a case session",
    !!(
      await t1.c.rpc("edu_case_session_save", {
        _p: {
          case_ids: [caseId],
          mode: "individual",
          status: "planned",
          session_date: tomorrow,
          activity: "جلسة",
        },
      })
    ).error,
  );
  check(
    "group session with one case refused",
    !!(
      await co.c.rpc("edu_case_session_save", {
        _p: {
          case_ids: [caseId],
          mode: "group",
          topic: "مهارات",
          status: "planned",
          session_date: tomorrow,
          activity: "x y",
        },
      })
    ).error,
  );
  const ap = await co.c.rpc("edu_case_session_save", {
    _p: {
      case_ids: [caseId],
      mode: "individual",
      status: "planned",
      session_date: tomorrow,
      start_time: "09:30",
      place: "مكتب التوجيه",
      activity: "مراجعة الانتظام",
      goal_index: 0,
    },
  });
  check("counselor books an individual appointment", !ap.error, ap.error);
  const apId = ap.data?.ids?.[0];
  const gr = await co.c.rpc("edu_case_session_save", {
    _p: {
      case_ids: [caseId, c2],
      mode: "group",
      topic: "إدارة الوقت",
      status: "done",
      session_date: today,
      activity: "نشاط جماعي عن تنظيم الوقت",
      per: { [c2]: { attended: false } },
    },
  });
  check(
    "group session recorded for two cases with per-student attendance",
    !gr.error && gr.data.ids.length === 2,
    gr.error,
  );
  const ag = must(
    await co.c.rpc("edu_guidance_agenda", {
      _school: S,
      _from: today,
      _to: tomorrow,
    }),
    "agenda",
  );
  check(
    "agenda lists the appointment and the group session",
    ag.rows.some((r) => r.id === apId && r.status === "planned") &&
      ag.rows.filter((r) => r.mode === "group").length === 2,
    ag.rows.length,
  );
  check(
    "absent student's group row is missed, not done",
    ag.rows.some((r) => r.record_id === c2 && r.status === "missed"),
    ag.rows.map((r) => r.status),
  );
  check(
    "teacher cannot read the agenda",
    !!(
      await t1.c.rpc("edu_guidance_agenda", {
        _school: S,
        _from: today,
        _to: tomorrow,
      })
    ).error,
  );
  check(
    "principal cannot read the agenda",
    !!(
      await pr.c.rpc("edu_guidance_agenda", {
        _school: S,
        _from: today,
        _to: tomorrow,
      })
    ).error,
  );
  check(
    "future appointment cannot be recorded done early",
    !!(
      await co.c.rpc("edu_case_session_record", {
        _sid: apId,
        _p: { status: "done" },
      })
    ).error,
  );
  check(
    "missed without reason refused",
    !!(
      await co.c.rpc("edu_case_session_record", {
        _sid: apId,
        _p: { status: "missed" },
      })
    ).error,
  );
  check(
    "appointment cancelled with reason",
    !(
      await co.c.rpc("edu_case_session_record", {
        _sid: apId,
        _p: { status: "cancelled", reason: "اختبار مفاجئ للصف" },
      })
    ).error,
  );
  check(
    "recorded appointment cannot change again",
    !!(
      await co.c.rpc("edu_case_session_record", {
        _sid: apId,
        _p: { status: "missed", reason: "تغيير" },
      })
    ).error,
  );
  k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k5");
  check(
    "sessions do not mark any goal achieved",
    !(k.followups ?? []).some((f) => f.completed === true),
    k.followups,
  );
  check(
    "achieved without written evidence refused",
    !!(
      await co.c.rpc("edu_case_follow", {
        _id: caseId,
        _rev: k.rev,
        _p: { goal_index: 0, progress: "achieved", note: "حضر" },
      })
    ).error,
  );
  check(
    "goal follow-up needs a progress level",
    !!(
      await co.c.rpc("edu_case_follow", {
        _id: caseId,
        _rev: k.rev,
        _p: { goal_index: 0, note: "متابعة" },
      })
    ).error,
  );
  check(
    "stale revision refused",
    !!(
      await co.c.rpc("edu_case_follow", {
        _id: caseId,
        _rev: k.rev - 1,
        _p: { goal_index: 0, progress: "partial", note: "تحسن بسيط" },
      })
    ).error,
  );
  check(
    "partial progress recorded",
    !(
      await co.c.rpc("edu_case_follow", {
        _id: caseId,
        _rev: k.rev,
        _p: {
          goal_index: 0,
          progress: "partial",
          note: "تأخر مرة واحدة هذا الأسبوع",
        },
      })
    ).error,
  );
  k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k6");
  check(
    "achieved with indicator evidence recorded",
    !(
      await co.c.rpc("edu_case_follow", {
        _id: caseId,
        _rev: k.rev,
        _p: {
          goal_index: 0,
          progress: "achieved",
          note: "سجل الحضور: لا تأخر خلال أربعة أسابيع متتالية",
        },
      })
    ).error,
  );
  k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k7");
  check(
    "events log without copying text",
    k.events.some((e) => e.action === "case_follow") &&
      k.events.every((e) => !JSON.stringify(e.details).includes("سجل الحضور")),
    k.events.slice(0, 3),
  );
  // attachments
  const fileP = {
    title: "تقرير ملاحظة",
    doc_type: "observation",
    files: [{ name: "a.pdf", mime: "application/pdf", size: 1200 }],
  };
  check(
    "teacher cannot attach to the case",
    !!(await t1.c.rpc("edu_case_attach", { _id: caseId, _p: fileP })).error,
  );
  check(
    "non-image/PDF refused",
    !!(
      await co.c.rpc("edu_case_attach", {
        _id: caseId,
        _p: {
          ...fileP,
          files: [{ name: "a.exe", mime: "application/x-msdownload", size: 10 }],
        },
      })
    ).error,
  );
  const at = await co.c.rpc("edu_case_attach", { _id: caseId, _p: fileP });
  check("counselor attaches a PDF to the case", !at.error, at.error);
  const path = at.data?.files?.[0]?.path as string;
  const blob = new Blob([new Uint8Array([37, 80, 68, 70, 45])], {
    type: "application/pdf",
  });
  check(
    "counselor uploads to private storage",
    !(await co.c.storage.from("rikaz-files").upload(path, blob, { contentType: "application/pdf" }))
      .error,
  );
  check(
    "counselor gets a signed link",
    !(await co.c.storage.from("rikaz-files").createSignedUrl(path, 60)).error,
  );
  for (const [n, u] of [
    ["teacher", t1],
    ["guardian", g1],
    ["principal", pr],
  ] as const)
    check(
      `${n} cannot open the case attachment`,
      !!(await u.c.storage.from("rikaz-files").createSignedUrl(path, 60)).error,
    );
  const rf = must(
    await t1.c.rpc("edu_save", {
      _school: S,
      _id: null,
      _rev: null,
      _p: {
        kind: "referral",
        status: "sent",
        student_id: st[1].id,
        teacher_id: null,
        course_id: null,
        category: "academic",
        title: "إحالة",
        description: "تراجع ملحوظ في المشاركة الصفية خلال أسبوعين",
        priority: "normal",
        due_date: null,
        record_date: today,
        goals: [],
        area: "",
        plan: { observed_on: today, prior_support: "تواصل مع الطالب" },
      },
    }),
    "ref2",
  ) as string;
  check(
    "referring teacher attaches a work sample",
    !(
      await t1.c.rpc("edu_case_attach", {
        _id: rf,
        _p: {
          title: "عينة عمل",
          doc_type: "work_sample",
          files: [{ name: "w.jpg", mime: "image/jpeg", size: 900 }],
        },
      })
    ).error,
  );
  check(
    "other teacher cannot attach to that referral",
    !!(
      await t2.c.rpc("edu_case_attach", {
        _id: rf,
        _p: {
          title: "عينة",
          doc_type: "work_sample",
          files: [{ name: "w.jpg", mime: "image/jpeg", size: 900 }],
        },
      })
    ).error,
  );
  const tr = must(await t1.c.rpc("edu_detail", { _id: rf }), "rf");
  check("teacher sees own referral attachment", (tr.evidence ?? []).length === 1, tr.evidence);
  const cr = must(await co.c.rpc("edu_detail", { _id: rf }), "rf co");
  check("counselor sees the referral attachment", (cr.evidence ?? []).length === 1, cr.evidence);
  // guardian summary
  check(
    "summary without confirmation refused",
    !!(
      await co.c.rpc("edu_case_share", {
        _id: caseId,
        _p: { summary: "نتابع مع ابنكم تنظيم الحضور الصباحي بخطة أسبوعية" },
      })
    ).error,
  );
  check(
    "teacher cannot share a summary",
    !!(
      await t1.c.rpc("edu_case_share", {
        _id: caseId,
        _p: {
          summary: "نتابع مع ابنكم تنظيم الحضور الصباحي بخطة أسبوعية",
          confirm: true,
        },
      })
    ).error,
  );
  const sh = await co.c.rpc("edu_case_share", {
    _id: caseId,
    _p: {
      summary: "نتابع مع ابنكم تنظيم الحضور الصباحي بخطة أسبوعية",
      recommendations: "النوم مبكرًا",
      confirm: true,
    },
  });
  check("counselor shares a chosen summary", !sh.error, sh.error);
  const shId = sh.data as string;
  const fam = must(
    await g1.c.rpc("edu_family_guidance", { _student: st[0].id }),
    "fam",
  ) as unknown[];
  check(
    "guardian sees only the summary text",
    fam.length === 1 &&
      Object.keys(fam[0]).sort().join() === "date,id,read,recommendations,summary",
    fam,
  );
  check(
    "guardian still cannot open the case",
    !!(await g1.c.rpc("edu_detail", { _id: caseId })).error,
  );
  const famOther = must(
    await g1.c.rpc("edu_family_guidance", { _student: st[1].id }),
    "fam2",
  ) as unknown[];
  check("guardian sees nothing for a child not linked", famOther.length === 0, famOther);
  const tch = must(
    await t1.c.rpc("edu_family_guidance", { _student: st[0].id }),
    "fam t",
  ) as unknown[];
  check("teacher gets nothing from the family view", tch.length === 0, tch);
  const { data: gn } = await admin
    .from("notifications")
    .select("title,body,link")
    .eq("user_id", g1.id)
    .like("dedupe_key", "edu-share:%");
  check(
    "guardian notification opens the child's follow-up tab",
    (gn ?? []).length === 1 && gn![0]!.link === `/app/child/${st[0].id}?tab=guidance`,
    gn,
  );
  check(
    "guardian notified without category or case number",
    (gn ?? []).length === 1 &&
      (gn ?? []).every((n) => !/CASE-|سلوك|انضباط/.test(`${n.title}${n.body}`)),
    gn,
  );
  check(
    "guardian marks it read",
    !(await g1.c.rpc("edu_family_guidance_read", { _share: shId })).error,
  );
  k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k8");
  check("counselor sees who read the summary", k.shares?.[0]?.reads?.length === 1, k.shares);
  check(
    "withdraw without reason refused",
    !!(await co.c.rpc("edu_case_share_withdraw", { _share: shId, _reason: "" })).error,
  );
  check(
    "summary withdrawn with reason",
    !(
      await co.c.rpc("edu_case_share_withdraw", {
        _share: shId,
        _reason: "صياغة غير دقيقة",
      })
    ).error,
  );
  const fam2 = must(
    await g1.c.rpc("edu_family_guidance", { _student: st[0].id }),
    "fam3",
  ) as unknown[];
  check("withdrawn summary hidden from guardian, kept in history", fam2.length === 0, fam2);
  k = must(await co.c.rpc("edu_detail", { _id: caseId }), "k9");
  check("withdrawn summary kept for counselor", k.shares?.[0]?.status === "withdrawn", k.shares);
  // stage 4: programs, annual plan, reports, export, audit
  const P = {
    kind: "preventive",
    domain: "behavioral",
    title: "برنامج الانضباط المدرسي",
    target: "طلاب الصف الثاني",
    objectives: "خفض التأخر الصباحي بنسبة واضحة",
    activities: "لقاءات توعوية",
    indicator: "نسبة التأخر الأسبوعية",
    start_date: today,
    end_date: tomorrow,
  };
  check(
    "teacher cannot create a program",
    !!(
      await t1.c.rpc("edu_prog_save", {
        _school: S,
        _id: null,
        _rev: null,
        _p: P,
      })
    ).error,
  );
  check(
    "principal cannot create a program",
    !!(
      await pr.c.rpc("edu_prog_save", {
        _school: S,
        _id: null,
        _rev: null,
        _p: P,
      })
    ).error,
  );
  check(
    "program without objectives refused",
    !!(
      await co.c.rpc("edu_prog_save", {
        _school: S,
        _id: null,
        _rev: null,
        _p: { ...P, objectives: "قصير" },
      })
    ).error,
  );
  check(
    "program ending before it starts refused",
    !!(
      await co.c.rpc("edu_prog_save", {
        _school: S,
        _id: null,
        _rev: null,
        _p: { ...P, end_date: "2026-01-01" },
      })
    ).error,
  );
  const pid = must(
    await co.c.rpc("edu_prog_save", {
      _school: S,
      _id: null,
      _rev: null,
      _p: P,
    }),
    "prog",
  ) as string;
  const fut = must(
    await co.c.rpc("edu_prog_save", {
      _school: S,
      _id: null,
      _rev: null,
      _p: { ...P, title: "برنامج لاحق", start_date: tomorrow },
    }),
    "prog2",
  ) as string;
  let pl = must(
    await co.c.rpc("edu_prog_list", {
      _school: S,
      _from: today,
      _to: tomorrow,
    }),
    "plist",
  );
  check("annual plan lists both programs", pl.rows.length === 2 && pl.can_edit, pl.rows.length);
  const pp = (id: string) => pl.rows.find((r) => r.id === id);
  check(
    "future program cannot start early",
    !!(
      await co.c.rpc("edu_prog_act", {
        _id: fut,
        _rev: pp(fut).rev,
        _action: "start",
        _p: {},
      })
    ).error,
  );
  check(
    "complete without outcome refused",
    !!(
      await co.c.rpc("edu_prog_act", {
        _id: pid,
        _rev: pp(pid).rev,
        _action: "complete",
        _p: { participants: 20 },
      })
    ).error,
  );
  check(
    "program completed with outcome and participants",
    !(
      await co.c.rpc("edu_prog_act", {
        _id: pid,
        _rev: pp(pid).rev,
        _action: "complete",
        _p: {
          outcome: "انخفض التأخر من 12 إلى 5 حالات أسبوعيًا",
          participants: 24,
        },
      })
    ).error,
  );
  check(
    "cancel without reason refused",
    !!(
      await co.c.rpc("edu_prog_act", {
        _id: fut,
        _rev: pp(fut).rev,
        _action: "cancel",
        _p: {},
      })
    ).error,
  );
  check(
    "stale program revision refused",
    !!(
      await co.c.rpc("edu_prog_act", {
        _id: pid,
        _rev: 1,
        _action: "reopen",
        _p: { reason: "متابعة" },
      })
    ).error,
  );
  const prl = await pr.c.rpc("edu_prog_list", {
    _school: S,
    _from: today,
    _to: tomorrow,
  });
  check(
    "principal reads the annual plan read-only",
    !prl.error && prl.data.can_edit === false && prl.data.rows.length === 2,
    prl.error,
  );
  check(
    "teacher cannot read the annual plan",
    !!(
      await t1.c.rpc("edu_prog_list", {
        _school: S,
        _from: today,
        _to: tomorrow,
      })
    ).error,
  );
  pl = must(
    await co.c.rpc("edu_prog_list", {
      _school: S,
      _from: today,
      _to: tomorrow,
    }),
    "plist2",
  );
  check(
    "program history kept",
    pp(pid).events.some((e) => e.action === "complete") &&
      pp(pid).events.some((e) => e.action === "create"),
    pp(pid).events,
  );
  const yearAgo = "2026-01-01";
  const op = await co.c.rpc("edu_guidance_report", {
    _school: S,
    _from: yearAgo,
    _to: today,
  });
  check(
    "counselor gets the operational report",
    !op.error &&
      op.data.cases.some((c) => c.id === caseId && c.goals_achieved === 1 && c.sessions_done >= 1),
    op.error ?? op.data?.cases?.[0],
  );
  check(
    "operational report lists waiting referrals",
    op.data.referrals.some((r) => r.id === rf),
    op.data.referrals,
  );
  for (const [n, u] of [
    ["principal", pr],
    ["teacher", t1],
    ["guardian", g1],
    ["other org", x],
  ] as const)
    check(
      `${n} cannot get the operational report (names)`,
      !!(
        await u.c.rpc("edu_guidance_report", {
          _school: S,
          _from: yearAgo,
          _to: today,
        })
      ).error,
    );
  check(
    "report range over a year refused",
    !!(
      await co.c.rpc("edu_guidance_report", {
        _school: S,
        _from: "2025-01-01",
        _to: today,
      })
    ).error,
  );
  const stc = must(
    await co.c.rpc("edu_guidance_stats", {
      _school: S,
      _from: yearAgo,
      _to: today,
    }),
    "stats co",
  );
  check(
    "counselor statistics count the real data",
    stc.cases_opened >= 2 && stc.sessions_done >= 1 && stc.participants === 24 && !stc.suppressed,
    stc,
  );
  const stp = await pr.c.rpc("edu_guidance_stats", {
    _school: S,
    _from: yearAgo,
    _to: today,
  });
  check(
    "principal gets statistics without names",
    !stp.error &&
      !JSON.stringify(stp.data).includes("سارة") &&
      !JSON.stringify(stp.data).includes("CASE-"),
    stp.error,
  );
  check(
    "principal small category counts hidden",
    stp.data?.suppressed &&
      Object.values(stp.data.cases_by_category).every((n) => n === -1 || n >= 3),
    stp.data?.cases_by_category,
  );
  check(
    "teacher cannot get statistics",
    !!(
      await t1.c.rpc("edu_guidance_stats", {
        _school: S,
        _from: yearAgo,
        _to: today,
      })
    ).error,
  );
  check(
    "teacher cannot log an export",
    !!(
      await t1.c.rpc("edu_guidance_export_log", {
        _school: S,
        _report: "operational",
        _rows: 1,
        _filters: {},
      })
    ).error,
  );
  check(
    "principal cannot export the operational report",
    !!(
      await pr.c.rpc("edu_guidance_export_log", {
        _school: S,
        _report: "operational",
        _rows: 1,
        _filters: {},
      })
    ).error,
  );
  const meCo = must(await co.c.rpc("edu_guidance_me", { _school: S }), "me");
  const ex = await co.c.rpc("edu_guidance_export_log", {
    _school: S,
    _report: "operational",
    _rows: 3,
    _filters: { from: yearAgo, to: today, format: "xlsx" },
  });
  check(
    "operational export follows the export permission",
    meCo.can_export ? !ex.error : !!ex.error,
    { me: meCo, e: ex.error },
  );
  check(
    "owner can log an export",
    !(
      await owner.c.rpc("edu_guidance_export_log", {
        _school: S,
        _report: "statistical",
        _rows: 10,
        _filters: { format: "pdf" },
      })
    ).error,
  );
  const exl = must(
    await co.c.rpc("edu_access_view", { _school: S, _record: null }),
    "exlog",
  ) as unknown[];
  check(
    "export log records report and rows without text",
    exl.length >= 1 &&
      exl.every((l) => l.action === "export" && typeof l.details.rows === "number"),
    exl,
  );
  await owner.c.rpc("edu_detail", { _id: caseId });
  const acc = must(
    await co.c.rpc("edu_access_view", { _school: S, _record: caseId }),
    "acc",
  ) as unknown[];
  check(
    "opening a confidential case is logged with the name",
    acc.some((l) => l.action === "open_case" && l.name === "مالك التوجيه") &&
      acc.some((l) => l.action === "open_case"),
    acc.map((l) => l.name),
  );
  const n1 = acc.filter((l) => l.name === "مالك التوجيه").length;
  await owner.c.rpc("edu_detail", { _id: caseId });
  const acc2 = must(
    await co.c.rpc("edu_access_view", { _school: S, _record: caseId }),
    "acc2",
  ) as unknown[];
  check(
    "repeated opens within 10 minutes not duplicated",
    acc2.filter((l) => l.name === "مالك التوجيه").length === n1,
    n1,
  );
  check(
    "teacher cannot read the access log",
    !!(await t1.c.rpc("edu_access_view", { _school: S, _record: caseId })).error,
  );
  check(
    "principal cannot read the access log",
    !!(await pr.c.rpc("edu_access_view", { _school: S, _record: caseId })).error,
  );
  // stage 5: direct links and concurrent edits — an id alone opens nothing, and the same refusal covers missing ids
  const dTeacher = await t1.c.rpc("edu_detail", { _id: caseId });
  const dMissing = await t1.c.rpc("edu_detail", {
    _id: "00000000-0000-4000-8000-000000000000",
  });
  check(
    "direct case link refused for the teacher with the same answer as a missing id",
    dTeacher.error?.code === "42501" &&
      dMissing.error?.code === "42501" &&
      dTeacher.error?.message === dMissing.error?.message,
    [dTeacher.error, dMissing.error],
  );
  check(
    "direct case link refused for the principal",
    (await pr.c.rpc("edu_detail", { _id: caseId })).error?.code === "42501",
  );
  check(
    "direct case link refused for the guardian",
    (await g1.c.rpc("edu_detail", { _id: caseId })).error?.code === "42501",
  );
  check(
    "other teacher cannot open the referral link",
    (await t2.c.rpc("edu_detail", { _id: id })).error?.code === "42501",
  );
  const cur = must(await co.c.rpc("edu_detail", { _id: id }), "cc");
  const [a1, a2] = await Promise.all([
    co.c.rpc("edu_ref_act", {
      _id: id,
      _rev: cur.rev,
      _action: "tips",
      _p: { class_tips: "اجلسه قرب السبورة" },
    }),
    owner.c.rpc("edu_ref_act", {
      _id: id,
      _rev: cur.rev,
      _action: "tips",
      _p: { class_tips: "امنحه مهمة قيادية" },
    }),
  ]);
  check(
    "two simultaneous edits on the same revision: exactly one saved, the other told to reopen",
    [a1, a2].filter((x) => !x.error).length === 1 &&
      [a1, a2].some((x) => /عُدل السجل/.test(x.error?.message ?? "")),
    [a1.error, a2.error],
  );
  console.log(`\n${ok} passed, ${bad} failed`);
  const fx = {
    run,
    pw,
    org,
    school: S,
    referral: id,
    case: caseId,
    student: st[0].id,
    users: Object.fromEntries(
      Object.entries({ owner, co, t1, t2, g1, pr }).map(([k, v]) => [k, v.email]),
    ),
  };
  if (process.argv.includes("--keep")) {
    mkdirSync("/tmp/browser/guidance", { recursive: true });
    writeFileSync("/tmp/browser/guidance/fixture.json", JSON.stringify(fx, null, 2));
    console.log("kept fixture");
  } else await teardown();
  if (bad) process.exit(1);
}
if (process.argv[2] === "--teardown") await teardown();
else
  await main().catch(async (e) => {
    console.error(e);
    await teardown();
    process.exit(1);
  });
