import "./lib/user-pool.ts";
// Supervision recommendation journey on the TEST database only, synthetic svr- accounts:
// owner adopts the follow-up card → supervisor schedules + executes a visit (card record) → recommendation to the teacher
// → teacher replies inside Rikaz → supervisor closes one and links another to a remedial plan → weekly report.
// Run: NODE_PATH=node_modules bun scripts/sv-rec-e2e.ts [--keep]   (--keep writes /tmp/browser/svrec/fixture.json; --teardown removes svr- data)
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
  pw = "Svr-" + crypto.randomUUID();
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
    us.filter((u) => u.email?.startsWith("svr-")).forEach((u) => uids.push(u.id));
    if (us.length < 1000) break;
  }
  if (!uids.length) return console.log("nothing to clean");
  const { data: os } = await admin
    .from("organizations")
    .select("id")
    .in("created_by", uids)
    .like("name", "مؤسسة توصيات %");
  const tr = new TestRun(admin, "sv-rec-e2e");
  uids.forEach((u) => tr.addUser(u));
  for (const o of os ?? []) {
    const { data: ss } = await admin.from("schools").select("id").eq("org_id", o.id);
    const sids = (ss ?? []).map((x) => x.id);
    sids.forEach((x) => tr.addSchool(x));
    const { data: vs } = await admin.from("sv_scheduled_visits").select("id").eq("org_id", o.id);
    const vids = (vs ?? []).map((v) => v.id);
    if (vids.length) await admin.from("sv_recommendations").delete().in("visit_id", vids);
    if (sids.length) await admin.from("edu_records").delete().in("school_id", sids);
    for (const t of ["sv_events", "sv_scheduled_visits"])
      await admin.from(t).delete().eq("org_id", o.id);
    if (vids.length) {
      const { data: rs } = await admin.from("sv_records").select("id").eq("org_id", o.id);
      if (rs?.length)
        await admin
          .from("sv_record_versions")
          .delete()
          .in(
            "record_id",
            rs.map((r) => r.id),
          );
    }
    for (const t of ["sv_records", "sv_delegations", "sv_assignments", "sv_forms"])
      await admin.from(t).delete().eq("org_id", o.id);
  }
  await tr.deleteNotifications();
  for (const o of os ?? []) await tr.purgeOrg(o.id);
  for (const u of uids) await admin.auth.admin.deleteUser(u);
  console.log(`removed ${uids.length} users, ${os?.length ?? 0} orgs`);
}
async function user(tag: string, name: string) {
  const email = `svr-${tag}-${run}@rikaz.test`;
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
const iso = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();

async function main() {
  const owner = await user("owner", "مدير نظام التوصيات"),
    sup = await user("sup", "أ. سلمى المشرفة"),
    t1 = await user("t1", "أ. نورة المعلمة"),
    t2 = await user("t2", "أ. هند معلمة أخرى"),
    pr = await user("pr", "مديرة المدرسة");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `مؤسسة توصيات ${run}`,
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
    }),
    te2 = await ins("teachers", { full_name: "أ. هند", email: t2.email });
  await admin.from("teachers").update({ user_id: t1.id }).eq("id", te1.id);
  await admin.from("teachers").update({ user_id: t2.id }).eq("id", te2.id);
  await admin.from("teacher_assignments").insert({
    school_id: A,
    course_id: course.id,
    teacher_id: te1.id,
    start_date: "2026-08-20",
    status: "approved",
  });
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

  // 1. owner adopts the card for the organisation
  const forms = must(await owner.c.rpc("sv_form_list", { _org: org }), "forms") as unknown[];
  const card = forms.find(
    (f) => f.key === "teacher_followup_card" && f.is_template && f.status === "published",
  );
  check("card v3 is in the library", card?.version === 3, card);
  if (!card) throw Error("Published card missing");
  if (!process.argv.includes("--availability-browser"))
    must(await owner.c.rpc("sv_form_adopt", { _org: org, _template: card.id }), "adopt");
  must(
    await owner.c.rpc("sv_asg_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: A,
        supervisor_id: sup.id,
        teacher_ids: [te1.id, te2.id],
        course_ids: [course.id],
        subject_ids: [subj.id],
        starts_at: iso(-60),
        ends_at: iso(86400 * 3),
        reason: "اختبار التوصيات",
      },
    }),
    "assignment",
  );

  // 2. supervisor schedules and executes the visit → card record
  const nextDay = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const start = new Date(`${nextDay}T05:00:00.000Z`); // 08:00 Riyadh; never straddles two school days.
  const vp = {
    school_id: A,
    teacher_id: te1.id,
    course_id: course.id,
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + 2700000).toISOString(),
    purpose: "زيارة متابعة",
    focus: "تنويع التقويم",
    kind: "classroom",
  };
  const visit = must(
    await sup.c.rpc("sv3_visit_save", { _id: null, _rev: null, _p: vp }),
    "visit",
  ) as string;
  if (process.argv.includes("--availability-browser")) {
    const B = must(
      await owner.c.rpc("org_school_save", {
        _org: org,
        _id: null,
        _name: "مدرسة خارج الإتاحة",
      }),
      "second test school",
    ) as string;
    mkdirSync("/tmp/browser/svaccess", { recursive: true });
    writeFileSync(
      "/tmp/browser/svaccess/fixture.json",
      JSON.stringify({
        pw,
        org,
        visit,
        school: A,
        excluded_school: B,
        teacher: te1.id,
        template: card.id,
        users: {
          owner: owner.email,
          sup: sup.email,
          pr: pr.email,
          t1: t1.email,
        },
      }),
    );
    console.log("Availability browser fixture ready; card not adopted, visit not executed");
    return;
  }
  let v = must(await sup.c.rpc("sv3_visit_get", { _id: visit }), "get");
  const recId = must(
    await sup.c.rpc("sv3_visit_act", {
      _id: visit,
      _rev: v.rev,
      _action: "execute",
      _text: null,
    }),
    "execute",
  ) as string;
  const rec = must(await sup.c.rpc("sv_rec_get", { _id: recId }), "record");
  check(
    "executing the visit opens the follow-up card",
    rec.form_key === "teacher_followup_card",
    rec.form_key,
  );

  if (process.argv.includes("--browser")) {
    must(
      await admin.from("supervisor_teachers").insert({
        school_id: A,
        supervisor_user_id: sup.id,
        teacher_id: te1.id,
      }),
      "supervised teacher",
    );
    must(
      await admin.from("edu_records").insert({
        school_id: A,
        kind: "teacher_plan",
        teacher_id: te1.id,
        title: "خطة علاجية لإدارة الصف",
        created_by: owner.id,
        status: "open",
      }),
      "plan",
    );
    mkdirSync("/tmp/browser/svrec", { recursive: true });
    writeFileSync(
      "/tmp/browser/svrec/fixture.json",
      JSON.stringify({
        pw,
        org,
        visit,
        users: {
          owner: owner.email,
          sup: sup.email,
          t1: t1.email,
          t2: t2.email,
        },
      }),
    );
    console.log(`browser fixture ready (${ok} passed, ${bad} failed)`);
    return;
  }
  // 3. two recommendations for the teacher
  const r1 = must(
    await sup.c.rpc("sv3_recommendation_save", {
      _visit: visit,
      _p: {
        action: "تنويع أسئلة التقويم",
        responsible_id: t1.id,
        due: "2026-12-20",
        expected_evidence: "نموذج أسئلة",
      },
    }),
    "rec1",
  ) as string;
  const r2 = must(
    await sup.c.rpc("sv3_recommendation_save", {
      _visit: visit,
      _p: {
        action: "معالجة ضعف إدارة الصف",
        responsible_id: t1.id,
        due: "2026-12-25",
        expected_evidence: "خطة علاجية",
      },
    }),
    "rec2",
  ) as string;
  const other = await t2.c.rpc("sv3_visit_get", { _id: visit });
  check("another teacher cannot open the visit", !!other.error);

  // 4. teacher opens and replies inside Rikaz
  v = must(await t1.c.rpc("sv3_visit_get", { _id: visit }), "teacher get");
  check("teacher sees both recommendations", v.recommendations.length === 2);
  check("teacher gets no remedial plan list", (v.remedial_options ?? []).length === 0);
  const tr1 = v.recommendations.find((x) => x.id === r1);
  must(
    await t1.c.rpc("sv3_recommendation_act", {
      _id: r1,
      _rev: tr1.rev,
      _state: "submitted",
      _text: "أعددت نموذجًا متنوعًا للأسئلة",
    }),
    "teacher reply",
  );
  v = must(await t1.c.rpc("sv3_visit_get", { _id: visit }), "teacher get2");
  const closeSelf = await t1.c.rpc("sv3_recommendation_act", {
    _id: r1,
    _rev: v.recommendations[0].rev,
    _state: "completed",
    _text: "أغلقتها",
  });
  check("teacher cannot close own recommendation", !!closeSelf.error);

  // 5. supervisor closes r1
  v = must(await sup.c.rpc("sv3_visit_get", { _id: visit }), "sup get");
  const s1 = v.recommendations.find((x) => x.id === r1);
  check(
    "supervisor sees the teacher reply",
    s1.update_note === "أعددت نموذجًا متنوعًا للأسئلة" && s1.state === "submitted",
  );
  must(
    await sup.c.rpc("sv3_recommendation_act", {
      _id: r1,
      _rev: s1.rev,
      _state: "completed",
      _text: "تحققت من النموذج",
    }),
    "close",
  );

  // 6. remedial plan link for r2
  const plan = must(
    await admin
      .from("edu_records")
      .insert({
        school_id: A,
        kind: "teacher_plan",
        teacher_id: te1.id,
        title: "خطة علاجية لإدارة الصف",
        created_by: owner.id,
        status: "open",
      })
      .select()
      .single(),
    "plan",
  );
  const sv = must(await sup.c.rpc("sv3_visit_get", { _id: visit }), "sup get2");
  check(
    "supervisor without remedial-plan read access gets no plan list",
    (sv.remedial_options ?? []).length === 0,
  );
  const supLink = await sup.c.rpc("sv3_recommendation_link", {
    _id: r2,
    _rev: sv.recommendations.find((x) => x.id === r2).rev,
    _remedial: plan.id,
    _note: "سبب واضح",
  });
  check("supervisor cannot link to a plan they cannot read", !!supLink.error);
  // the remedial-plans section grants a supervisor read on their supervised teachers' plans (existing edu rule)
  must(
    await admin.from("supervisor_teachers").insert({
      school_id: A,
      supervisor_user_id: sup.id,
      teacher_id: te1.id,
    }),
    "supervised teacher",
  );
  v = must(await sup.c.rpc("sv3_visit_get", { _id: visit }), "sup get3");
  const s2 = v.recommendations.find((x) => x.id === r2);
  const tLink = await t1.c.rpc("sv3_recommendation_link", {
    _id: r2,
    _rev: s2.rev,
    _remedial: plan.id,
    _note: "أربطها بنفسي",
  });
  check("teacher cannot link to a plan", !!tLink.error);
  const noNote = await sup.c.rpc("sv3_recommendation_link", {
    _id: r2,
    _rev: s2.rev,
    _remedial: plan.id,
    _note: "",
  });
  check("link needs a reason", !!noNote.error);
  const stale = await sup.c.rpc("sv3_recommendation_link", {
    _id: r2,
    _rev: s2.rev + 5,
    _remedial: plan.id,
    _note: "سبب واضح",
  });
  check("stale link refused", !!stale.error);
  const opts = (v.remedial_options ?? []) as unknown[];
  if (opts.length) {
    must(
      await sup.c.rpc("sv3_recommendation_link", {
        _id: r2,
        _rev: s2.rev,
        _remedial: plan.id,
        _note: "تحتاج متابعة ضمن خطة علاجية",
      }),
      "link",
    );
    v = must(await t1.c.rpc("sv3_visit_get", { _id: visit }), "teacher get3");
    const tv = v.recommendations.find((x) => x.id === r2);
    check("teacher sees referred state", tv.state === "referred");
    const back = await t1.c.rpc("sv3_recommendation_act", {
      _id: r2,
      _rev: tv.rev,
      _state: "ongoing",
      _text: "أعيد فتحها",
    });
    check("referred recommendation is frozen", !!back.error);
  } else
    check(
      "supervised teacher's remedial plan is offered for linking",
      false,
      "remedial_options empty — supervisor lacks edu read on teacher plans",
    );

  // 7. weekly report
  const today = new Date(Date.now() + 3 * 3600000);
  today.setUTCDate(today.getUTCDate() - today.getUTCDay());
  const wk = must(
    await sup.c.rpc("sv3_weekly_report", {
      _org: org,
      _from: today.toISOString().slice(0, 10),
    }),
    "weekly",
  ) as unknown[];
  const wv = wk.find((x) => x.id === visit);
  check("weekly report lists the visit", !!wv);
  check(
    "weekly report shows the closed recommendation with reply",
    wv?.recommendations.some(
      (x) => x.state === "completed" && x.reply === "أعددت نموذجًا متنوعًا للأسئلة",
    ),
  );
  if (opts.length)
    check(
      "weekly report shows the remedial link",
      wv?.recommendations.some(
        (x) => x.state === "referred" && x.remedial_title === "خطة علاجية لإدارة الصف",
      ),
    );
  const tw = must(
    await t1.c.rpc("sv3_weekly_report", {
      _org: org,
      _from: today.toISOString().slice(0, 10),
    }),
    "teacher weekly",
  ) as unknown[];
  check("teacher's weekly report is empty", tw.length === 0);
  const nextWeek = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const nw = must(
    await sup.c.rpc("sv3_weekly_report", { _org: org, _from: nextWeek }),
    "next week",
  ) as unknown[];
  check("other weeks exclude the visit", !nw.some((x) => x.id === visit));

  // 8. Referral follow-up: latest permitted measurement, without widening the principal's plan access.
  if (opts.length) {
    await admin
      .from("edu_records")
      .update({
        status: "active",
        goals: ["تحسين إدارة الصف"],
        description: "خطة اختبار للمتابعة",
      })
      .eq("id", plan.id);
    must(
      await sup.c.rpc("edu_measure_add", {
        _id: plan.id,
        _p: {
          phase: "post",
          goal_index: 0,
          scale: "count",
          score: "4",
          total: "5",
          tool: "ملاحظة صفية",
          measured_on: "2026-12-04",
        },
      }),
      "remedial measure",
    );
    const supLinked = must(
      await sup.c.rpc("sv3_visit_get", { _id: visit }),
      "linked visit with measure",
    );
    const linked = supLinked.recommendations.find((x) => x.id === r2);
    check(
      "assigned supervisor sees linked plan status",
      linked.remedial_title === "خطة علاجية لإدارة الصف" && linked.remedial_status === "active",
      linked,
    );
    check(
      "latest permitted measurement appears without its private note",
      linked.remedial_measure?.score === 4 &&
        linked.remedial_measure?.total === 5 &&
        linked.remedial_measure?.tool === "ملاحظة صفية" &&
        !("note" in linked.remedial_measure),
      linked.remedial_measure,
    );
    const principalLinked = must(
      await pr.c.rpc("sv3_visit_get", { _id: visit }),
      "principal referral",
    );
    const principalRec = principalLinked.recommendations.find((x) => x.id === r2);
    check(
      "principal sees referral state and date within the school",
      principalRec.state === "referred" && !!principalRec.remedial_linked_at,
      principalRec,
    );
    check(
      "principal plan details still follow edu permission",
      !principalRec.remedial_title && !principalRec.remedial_measure,
      principalRec,
    );
  }

  // 9. Reference pages 3–13: peer plan → linked peer visit/card and weighted professional evaluation.
  const latestForms = must(
    await owner.c.rpc("sv_form_list", { _org: org }),
    "new base templates",
  ) as unknown[];
  for (const key of ["peer_visit_plan", "peer_visit_form", "professional_evaluation"]) {
    const f = latestForms.find((x) => x.key === key && x.is_template && x.status === "published");
    check(`${key} published base template exists`, !!f);
    if (f) must(await owner.c.rpc("sv_form_adopt", { _org: org, _template: f.id }), `adopt ${key}`);
  }
  const peerData = {
    period_from: "2026-12-06",
    period_to: "2027-02-28",
    rationale: "نقل الخبرات والتأمل الذاتي وبناء الدعم المتبادل",
    goals: [
      {
        goal: "تطبيق استراتيجية تعلم نشط",
        indicator: "شاهد صفّي موثق",
        owner: sup.id,
        due: "2026-12-20",
      },
    ],
    peer_schedule: [
      {
        c0: "أ. هند",
        c1: "أ. نورة المعلمة",
        c2: "علوم",
        c3: "المتوسطة",
        c4: "الأسبوع 4",
        c5: "إدارة الاستقصاء",
      },
    ],
    controls: ["التنسيق المسبق", "جلسة تغذية راجعة 10–15 دقيقة", "توثيق الأثر"],
  };
  const peerPlan = must(
    await sup.c.rpc("sv3_plan_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: A,
        kind: "peer",
        year_id: year.id,
        term_id: null,
        parent_id: null,
        data: peerData,
      },
    }),
    "peer plan",
  ) as string;
  let peerPlanRec = must(await sup.c.rpc("sv_rec_get", { _id: peerPlan }), "peer plan get");
  check(
    "peer plan uses its own frozen form",
    peerPlanRec.form_key === "peer_visit_plan" && peerPlanRec.form_snapshot.spec.sv3_plan === true,
  );
  must(
    await sup.c.rpc("sv_rec_act", {
      _id: peerPlan,
      _rev: peerPlanRec.rev,
      _action: "submit",
      _text: null,
    }),
    "peer plan submit",
  );
  peerPlanRec = must(await pr.c.rpc("sv_rec_get", { _id: peerPlan }), "principal peer plan");
  must(
    await pr.c.rpc("sv_rec_act", {
      _id: peerPlan,
      _rev: peerPlanRec.rev,
      _action: "approve",
      _text: null,
    }),
    "peer plan approve",
  );
  const wrongPlan = await sup.c.rpc("sv3_visit_save", {
    _id: null,
    _rev: null,
    _p: {
      ...vp,
      kind: "classroom",
      plan_id: peerPlan,
      starts_at: iso(10800),
      ends_at: iso(13500),
    },
  });
  check("classroom visit cannot use a peer-visit plan", !!wrongPlan.error);
  const peerVisit = must(
    await sup.c.rpc("sv3_visit_save", {
      _id: null,
      _rev: null,
      _p: {
        ...vp,
        kind: "peer",
        plan_id: peerPlan,
        participant_ids: [te2.id],
        purpose: "تبادل إدارة الاستقصاء",
        starts_at: iso(10800),
        ends_at: iso(13500),
      },
    }),
    "peer visit",
  ) as string;
  const peerV = must(await sup.c.rpc("sv3_visit_get", { _id: peerVisit }), "peer visit get");
  const peerRecordId = must(
    await sup.c.rpc("sv3_visit_act", {
      _id: peerVisit,
      _rev: peerV.rev,
      _action: "execute",
      _text: null,
    }),
    "execute peer",
  ) as string;
  const peerRecord = must(await sup.c.rpc("sv_rec_get", { _id: peerRecordId }), "peer record");
  check(
    "peer execution opens the 17-item linked card",
    peerRecord.form_key === "peer_visit_form" &&
      peerRecord.form_snapshot.spec.sections[1].fields[0].items.length === 17,
    peerRecord.form_key,
  );
  check(
    "visitor, visited teacher and lesson come from the appointment",
    String(peerRecord.data.teacher_visitor).includes("هند") &&
      String(peerRecord.data.teacher_visited).includes("نورة") &&
      peerRecord.data.lesson_title === "تبادل إدارة الاستقصاء",
    peerRecord.data,
  );
  check(
    "peer participant cannot open confidential card",
    !!(await t2.c.rpc("sv_rec_get", { _id: peerRecordId })).error,
  );

  const professionalId = must(
    await sup.c.rpc("sv_rec_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: A,
        form_key: "professional_evaluation",
        teacher_id: te1.id,
        data: {},
      },
    }),
    "professional record",
  ) as string;
  let professional = must(
    await sup.c.rpc("sv_rec_get", { _id: professionalId }),
    "professional get",
  );
  const professionalField = professional.form_snapshot.spec.sections
    .flatMap((s) => s.fields)
    .find((f) => f.key === "professional_score");
  check(
    "professional evaluation has 18 direct-point indicators totaling 100",
    professionalField.items.length === 18 &&
      professionalField.items.reduce((a: number, i) => a + i.weight, 0) === 100 &&
      professionalField.score_mode === "points",
  );
  check(
    "every indicator exposes its explanatory practices",
    professionalField.items.every((i) => i.look_for.length > 10),
  );
  const invalidData = {
    evaluation_date: "2026-12-04",
    professional_score: { p01: { level: "6" } },
  };
  check(
    "server refuses a score above the indicator maximum",
    !!(
      await sup.c.rpc("sv_rec_save", {
        _id: professionalId,
        _rev: professional.rev,
        _p: { data: invalidData },
      })
    ).error,
  );
  professional = must(
    await sup.c.rpc("sv_rec_get", { _id: professionalId }),
    "professional after refused write",
  );
  check(
    "refused score leaves the saved record unchanged",
    Object.keys(professional.data).length === 0,
    professional.data,
  );
  const scores = Object.fromEntries(
    professionalField.items.map((i, ix: number) => [
      i.code,
      { level: String(ix === 14 ? 12 : 4), note: "شاهد اختبار" },
    ]),
  );
  must(
    await sup.c.rpc("sv_rec_save", {
      _id: professionalId,
      _rev: professional.rev,
      _p: {
        data: { evaluation_date: "2026-12-04", professional_score: scores },
      },
    }),
    "80-point example",
  );
  professional = must(await sup.c.rpc("sv_rec_get", { _id: professionalId }), "professional saved");
  check(
    "known 80/100 example is saved item by item",
    professional.data.professional_score.p15.level === "12" &&
      Object.keys(professional.data.professional_score).length === 18,
  );
  check(
    "another teacher cannot create a professional evaluation",
    !!(
      await t2.c.rpc("sv_rec_save", {
        _id: null,
        _rev: null,
        _p: {
          school_id: A,
          form_key: "professional_evaluation",
          teacher_id: te1.id,
          data: {},
        },
      })
    ).error,
  );

  let pdfFixture: Record<string, unknown> = {};
  if (process.argv.includes("--pdf")) {
    const logo = async (school: string, letter: string, color: string) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="18" fill="${color}"/><circle cx="48" cy="48" r="31" fill="white"/><text x="48" y="62" text-anchor="middle" font-family="Arial" font-size="42" font-weight="700" fill="${color}">${letter}</text></svg>`;
      const path = `svr-${run}/${letter}.svg`;
      must(
        await admin.storage.from("school-logos").upload(path, Buffer.from(svg), {
          contentType: "image/svg+xml",
          upsert: true,
        }),
        "logo upload",
      );
      must(await admin.from("schools").update({ logo_path: path }).eq("id", school), "logo school");
    };
    await logo(A, "A", "#166534");
    const B = must(
      await owner.c.rpc("org_school_save", {
        _org: org,
        _id: null,
        _name: "مدرسة النموذج الثانية",
      }),
      "PDF school B",
    ) as string;
    await logo(B, "B", "#1d4ed8");
    for (const [u, role] of [
      [sup, "supervisor"],
      [pr, "principal"],
      [t1, "teacher"],
    ] as const)
      must(
        await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: B, role }),
        "PDF member B",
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
    const yearB =
      (
        await owner.c
          .from("academic_years")
          .select("*")
          .eq("school_id", B)
          .eq("name", "1448")
          .maybeSingle()
      ).data ??
      (await insB("academic_years", {
        name: "1448",
        start_date: "2026-08-20",
        end_date: "2027-06-10",
        is_current: true,
      }));
    if (!yearB.is_current)
      must(
        await owner.c.rpc("school_year_approve", {
          _school: B,
          _year: yearB.id,
        }),
        "B current year",
      );
    const termB =
      (
        await owner.c
          .from("terms")
          .select("*")
          .eq("school_id", B)
          .eq("year_id", yearB.id)
          .limit(1)
          .maybeSingle()
      ).data ??
      (await insB("terms", {
        year_id: yearB.id,
        name: "الأول",
        start_date: "2026-08-20",
        end_date: "2027-01-10",
      }));
    const stageB =
      (
        await owner.c
          .from("stages")
          .select("*")
          .eq("school_id", B)
          .eq("name", "المتوسطة")
          .maybeSingle()
      ).data ?? (await insB("stages", { name: "المتوسطة" }));
    const gradeB =
      (
        await owner.c
          .from("grades")
          .select("*")
          .eq("stage_id", stageB.id)
          .eq("name", "ثاني")
          .maybeSingle()
      ).data ?? (await insB("grades", { name: "ثاني", stage_id: stageB.id }));
    must(
      await owner.c.rpc("school_year_grades_set", {
        _school: B,
        _year: yearB.id,
        _grades: [gradeB.id],
      }),
      "B offered grades",
    );
    const secB = await insB("sections", {
      name: "ب",
      grade_id: gradeB.id,
      year_id: yearB.id,
      term_id: termB.id,
      capacity: 30,
    });
    const depB = await insB("departments", { name: "العلوم" });
    const subjB = await insB("subjects", {
      name: "علوم",
      department_id: depB.id,
    });
    const courseB = await insB("courses", {
      year_id: yearB.id,
      subject_id: subjB.id,
      section_id: secB.id,
    });
    const teacherB = await insB("teachers", {
      full_name: "أ. نورة المعلمة",
      email: t1.email,
    });
    await admin.from("teachers").update({ user_id: t1.id }).eq("id", teacherB.id);
    await admin.from("teacher_assignments").insert({
      school_id: B,
      course_id: courseB.id,
      teacher_id: teacherB.id,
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
          teacher_ids: [teacherB.id],
          course_ids: [courseB.id],
          subject_ids: [subjB.id],
          starts_at: iso(-60),
          ends_at: iso(86400 * 3),
          reason: "اختبار PDF للمدرسة الثانية",
        },
      }),
      "B assignment",
    );
    const visitB = must(
      await sup.c.rpc("sv3_visit_save", {
        _id: null,
        _rev: null,
        _p: {
          school_id: B,
          teacher_id: teacherB.id,
          course_id: courseB.id,
          starts_at: `${nextDay}T06:00:00.000Z`,
          ends_at: `${nextDay}T06:45:00.000Z`,
          purpose: "زيارة المدرسة الثانية",
          focus: "التقويم التكويني",
          kind: "classroom",
        },
      }),
      "B visit",
    ) as string;
    const visitBFull = must(await sup.c.rpc("sv3_visit_get", { _id: visitB }), "B visit get");
    const recordB = must(
      await sup.c.rpc("sv3_visit_act", {
        _id: visitB,
        _rev: visitBFull.rev,
        _action: "execute",
        _text: null,
      }),
      "B execute",
    ) as string;
    const fillCard = async (recordId: string, schoolTag: string, withSupport: boolean) => {
      let rr = must(await sup.c.rpc("sv_rec_get", { _id: recordId }), `card ${schoolTag}`);
      const data: Record<string, unknown> = {
        ...rr.data,
        visit_day: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"][
          new Date(`${nextDay}T12:00:00Z`).getUTCDay()
        ],
        visit_date: nextDay,
        class_name: schoolTag === "A" ? "ثاني / أ" : "ثاني / ب",
        period: "الأولى",
        subject: "العلوم",
        lesson_title: schoolTag === "A" ? "الخلية" : "الحركة والقوة",
        students_count: 30,
        present: 28,
        absent: 2,
        visit_no: schoolTag === "A" ? 1 : 2,
        results: `نتائج الزيارة ${schoolTag}: تحقق أهداف التعلم`,
        strengths: "تنويع الأسئلة ومشاركة الطلاب",
        support: "جلسة مداولة بعد الحصة",
        recs: [
          {
            text: `التوصية الظاهرة للمعلم ${schoolTag}: تعزيز التقويم التكويني`,
            follow_due: "2026-12-20",
          },
        ],
        participation: {
          cells: Array.from({ length: 30 }, (_, i) => (i % 6 === 0 ? 2 : i % 3 === 0 ? 1 : 0)),
        },
        participation_eval: {
          picked: ["يوزع المشاركات بعدالة بين الطلاب", "يراعي الفروق الفردية بين الطلاب"],
        },
        participation_rec: "تفعيل سجل المهارات لجميع الطلاب",
        teacher_sign: { name: "أ. نورة المعلمة", date: "2026-12-04" },
        supervisor_sign: { name: "أ. سلمى المشرفة", date: "2026-12-04" },
      };
      for (const sec of rr.form_snapshot.spec.sections)
        for (const f of sec.fields) {
          if (f.type === "indicators")
            data[f.key] = Object.fromEntries(
              f.items.map((i, ix: number) => [
                i.code,
                { level: String((ix % 5) + 1), note: `شاهد البند ${ix + 1}` },
              ]),
            );
          else if (f.required && (data[f.key] === undefined || data[f.key] === "")) {
            if (f.type === "checks") data[f.key] = { picked: [f.options[0]] };
            else if (f.type === "recs")
              data[f.key] = [{ text: "توصية ظاهرة", follow_due: "2026-12-20" }];
            else if (f.type === "select") data[f.key] = f.options[0];
            else if (f.type === "date") data[f.key] = "2026-12-04";
            else data[f.key] = "بيانات اختبار مكتملة";
          }
        }
      if (withSupport)
        Object.assign(data, {
          teacher_request: "طلب المعلم دعمًا في تنويع أسئلة التقويم",
          focus: "التقويم أثناء التعلم",
          pre_meeting: "عُقد",
          improvements: "زيارة تنويع أدوات التقويم",
          feedback: "التغذية الراجعة الظاهرة للمعلم: واصل تنويع الأسئلة",
          feedback_at: "2026-12-04T09:00:00.000Z",
          sup_notes: "ملاحظة المشرف الداخلية: متابعة خاصة لا تظهر للمعلم",
        });
      must(
        await sup.c.rpc("sv_rec_save", {
          _id: recordId,
          _rev: rr.rev,
          _p: { data },
        }),
        `save card ${schoolTag}`,
      );
      rr = must(await sup.c.rpc("sv_rec_get", { _id: recordId }), `card ${schoolTag} latest`);
      must(
        await sup.c.rpc("sv_rec_act", {
          _id: recordId,
          _rev: rr.rev,
          _action: "submit",
          _text: null,
        }),
        `submit card ${schoolTag}`,
      );
      check(`PDF card ${schoolTag} saved and submitted`, true);
    };
    await fillCard(recId, "A", true);
    await fillCard(recordB, "B", false);
    pdfFixture = {
      schools: { A, B },
      records: { A: recId, B: recordB },
      professional: professionalId,
      peer_visit: peerVisit,
      peer_plan: peerPlan,
    };
  }

  if (process.argv.includes("--keep")) {
    mkdirSync("/tmp/browser/svrec", { recursive: true });
    writeFileSync(
      "/tmp/browser/svrec/fixture.json",
      JSON.stringify({
        pw,
        org,
        visit,
        users: {
          owner: owner.email,
          sup: sup.email,
          pr: pr.email,
          t1: t1.email,
        },
        ...pdfFixture,
      }),
    );
    console.log("kept fixture");
  } else await teardown();
  console.log(`\n${ok} passed, ${bad} failed`);
  if (bad) process.exitCode = 1;
}
if (process.argv.includes("--teardown")) await teardown();
else
  await main().catch(async (e) => {
    console.error(e);
    await teardown();
    process.exitCode = 1;
  });
