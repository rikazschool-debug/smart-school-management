import "./lib/user-pool.ts";
// Supervision recommendation journey on the TEST database only, synthetic svr- accounts:
// owner adopts the follow-up card → supervisor schedules + executes a visit (card record) → recommendation to the teacher
// → teacher replies inside Rikaz → supervisor closes one and links another to a remedial plan → weekly report.
// Run: NODE_PATH=node_modules bun scripts/sv-rec-e2e.ts [--keep]   (--keep writes /tmp/browser/svrec/fixture.json; --teardown removes svr- data)
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { TestRun } from "./lib/test-run";
import { acadClient, acadRow } from "./lib/academic-fixture";
const env = Object.fromEntries(readFileSync("/dev-server/.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const URL = env.VITE_SUPABASE_URL, PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!URL?.includes("czoaudsfbinpkwqsmhrd")) throw Error("test DB only");
const shim = (key: string) => (input: any, init: any = {}) => { const h = new Headers(init.headers); if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(input, { ...init, headers: h }); };
const serviceUrl = process.env["SUPABASE_URL"], serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!serviceUrl?.includes("czoaudsfbinpkwqsmhrd") || !serviceKey) throw Error("test service DB only");
const admin = createClient(serviceUrl, serviceKey, { auth: { persistSession: false } });
const run = Date.now(), pw = "Svr-" + crypto.randomUUID();
let ok = 0, bad = 0;
const check = (n: string, c: boolean, e: unknown = "") => { c ? ok++ : bad++; console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e).slice(0, 300)); };
const must = <T>(r: { data: T; error: any }, what: string): T => { if (r.error) throw new Error(what + ": " + JSON.stringify(r.error)); return r.data; };

async function teardown() {
  const uids: string[] = [];
  for (let page = 1; ; page++) { const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 }); const us = data?.users ?? []; us.filter((u) => u.email?.startsWith("svr-")).forEach((u) => uids.push(u.id)); if (us.length < 1000) break; }
  if (!uids.length) return console.log("nothing to clean");
  const { data: os } = await admin.from("organizations").select("id").in("created_by", uids).like("name", "مؤسسة توصيات %");
  const tr = new TestRun(admin, "sv-rec-e2e"); uids.forEach((u) => tr.addUser(u));
  for (const o of os ?? []) {
    const { data: ss } = await admin.from("schools").select("id").eq("org_id", o.id); const sids = (ss ?? []).map((x) => x.id); sids.forEach((x) => tr.addSchool(x));
    const { data: vs } = await admin.from("sv_scheduled_visits").select("id").eq("org_id", o.id); const vids = (vs ?? []).map((v) => v.id);
    if (vids.length) await admin.from("sv_recommendations").delete().in("visit_id", vids);
    if (sids.length) await admin.from("edu_records").delete().in("school_id", sids);
    for (const t of ["sv_events", "sv_scheduled_visits"]) await admin.from(t).delete().eq("org_id", o.id);
    if (vids.length) { const { data: rs } = await admin.from("sv_records").select("id").eq("org_id", o.id); if (rs?.length) await admin.from("sv_record_versions").delete().in("record_id", rs.map((r) => r.id)); }
    for (const t of ["sv_records", "sv_delegations", "sv_assignments", "sv_forms"]) await admin.from(t).delete().eq("org_id", o.id);
  }
  await tr.deleteNotifications();
  for (const o of os ?? []) await tr.purgeOrg(o.id);
  for (const u of uids) await admin.auth.admin.deleteUser(u);
  console.log(`removed ${uids.length} users, ${os?.length ?? 0} orgs`);
}
async function user(tag: string, name: string) {
  const email = `svr-${tag}-${run}@rikaz.test`;
  must(await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { full_name: name } }) as any, "user " + tag);
  const c = createClient(URL, PK, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: shim(PK) as any } });
  const s = await c.auth.signInWithPassword({ email, password: pw }); if (s.error) throw s.error;
  if (!s.data.user) throw Error("No test session");
  await admin.from("profiles").upsert({ id: s.data.user.id, full_name: name });
  return { c, email, id: s.data.user.id };
}
const iso = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();

async function main() {
  const owner = await user("owner", "مدير نظام التوصيات"), sup = await user("sup", "أ. سلمى المشرفة"), t1 = await user("t1", "أ. نورة المعلمة"), t2 = await user("t2", "أ. هند معلمة أخرى"), pr = await user("pr", "مديرة المدرسة");
  const org = must(await owner.c.rpc("create_organization", { _org_name: `مؤسسة توصيات ${run}`, _school_name: "مدرسة التوصيات" }), "org") as string;
  const A = (must(await owner.c.from("schools").select("id").eq("org_id", org).single(), "school") as any).id as string;
  const ins = async (t: string, v: any) => must(await acadClient(t, (t === "teachers" ? admin : owner.c), owner.c).from(t).insert(await acadRow(owner.c, t, { ...v, school_id: A })).select().single(), t) as any;
  const year = await ins("academic_years", { name: "1448", start_date: "2026-08-20", end_date: "2027-06-10", is_current: true });
  const term = await ins("terms", { year_id: year.id, name: "الأول", start_date: "2026-08-20", end_date: "2027-01-10" });
  const stage = await ins("stages", { name: "المتوسطة" }); const grade = await ins("grades", { name: "ثاني", stage_id: stage.id });
  must(await owner.c.rpc("school_year_grades_set", { _school: A, _year: year.id, _grades: [grade.id] }), "offered grades");
  const sec = await ins("sections", { name: "أ", grade_id: grade.id, year_id: year.id, term_id: term.id, capacity: 30 });
  const dep = await ins("departments", { name: "العلوم" }); const subj = await ins("subjects", { name: "علوم", department_id: dep.id });
  const course = await ins("courses", { year_id: year.id, subject_id: subj.id, section_id: sec.id });
  const te1 = await ins("teachers", { full_name: "أ. نورة المعلمة", email: t1.email }), te2 = await ins("teachers", { full_name: "أ. هند", email: t2.email });
  await admin.from("teachers").update({ user_id: t1.id }).eq("id", te1.id); await admin.from("teachers").update({ user_id: t2.id }).eq("id", te2.id);
  await admin.from("teacher_assignments").insert({ school_id: A, course_id: course.id, teacher_id: te1.id, start_date: "2026-08-20", status: "approved" });
  for (const [u, role] of [[sup, "supervisor"], [pr, "principal"], [t1, "teacher"], [t2, "teacher"]] as const) must(await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: A, role }) as any, "member " + role);

  // 1. owner adopts the card for the organisation
  const forms = must(await owner.c.rpc("sv_form_list", { _org: org }), "forms") as any[];
  const card = forms.find((f) => f.key === "teacher_followup_card" && f.is_template && f.status === "published");
  check("card v3 is in the library", card?.version === 3, card);
  if (!card) throw Error("Published card missing");
  if (!process.argv.includes("--availability-browser")) must(await owner.c.rpc("sv_form_adopt", { _org: org, _template: card.id }), "adopt");
  must(await owner.c.rpc("sv_asg_save", { _id: null, _rev: null, _p: { school_id: A, supervisor_id: sup.id, teacher_ids: [te1.id], course_ids: [course.id], subject_ids: [subj.id], starts_at: iso(-60), ends_at: iso(86400 * 3), reason: "اختبار التوصيات" } }), "assignment");

  // 2. supervisor schedules and executes the visit → card record
  const start = new Date(Date.now() + 3600000);
  const vp = { school_id: A, teacher_id: te1.id, course_id: course.id, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 2700000).toISOString(), purpose: "زيارة متابعة", focus: "تنويع التقويم", kind: "classroom" };
  const visit = must(await sup.c.rpc("sv3_visit_save", { _id: null, _rev: null, _p: vp }), "visit") as string;
  if (process.argv.includes("--availability-browser")) {
    const B = must(await owner.c.rpc("org_school_save", { _org: org, _id: null, _name: "مدرسة خارج الإتاحة" }), "second test school") as string;
    mkdirSync("/tmp/browser/svaccess", { recursive: true });
    writeFileSync("/tmp/browser/svaccess/fixture.json", JSON.stringify({ pw, org, visit, school: A, excluded_school: B, teacher: te1.id, template: card.id, users: { owner: owner.email, sup: sup.email, pr: pr.email, t1: t1.email } }));
    console.log("Availability browser fixture ready; card not adopted, visit not executed"); return;
  }
  let v = must(await sup.c.rpc("sv3_visit_get", { _id: visit }), "get") as any;
  const recId = must(await sup.c.rpc("sv3_visit_act", { _id: visit, _rev: v.rev, _action: "execute", _text: null }), "execute") as string;
  const rec = must(await sup.c.rpc("sv_rec_get", { _id: recId }), "record") as any;
  check("executing the visit opens the follow-up card", rec.form_key === "teacher_followup_card", rec.form_key);

  if (process.argv.includes("--browser")) {
    must(await admin.from("supervisor_teachers").insert({ school_id: A, supervisor_user_id: sup.id, teacher_id: te1.id }) as any, "supervised teacher");
    must(await admin.from("edu_records").insert({ school_id: A, kind: "teacher_plan", teacher_id: te1.id, title: "خطة علاجية لإدارة الصف", created_by: owner.id, status: "open" }) as any, "plan");
    mkdirSync("/tmp/browser/svrec", { recursive: true }); writeFileSync("/tmp/browser/svrec/fixture.json", JSON.stringify({ pw, org, visit, users: { owner: owner.email, sup: sup.email, t1: t1.email, t2: t2.email } }));
    console.log(`browser fixture ready (${ok} passed, ${bad} failed)`); return;
  }
  // 3. two recommendations for the teacher
  const r1 = must(await sup.c.rpc("sv3_recommendation_save", { _visit: visit, _p: { action: "تنويع أسئلة التقويم", responsible_id: t1.id, due: "2026-12-20", expected_evidence: "نموذج أسئلة" } }), "rec1") as string;
  const r2 = must(await sup.c.rpc("sv3_recommendation_save", { _visit: visit, _p: { action: "معالجة ضعف إدارة الصف", responsible_id: t1.id, due: "2026-12-25", expected_evidence: "خطة علاجية" } }), "rec2") as string;
  const other = await t2.c.rpc("sv3_visit_get", { _id: visit }); check("another teacher cannot open the visit", !!other.error);

  // 4. teacher opens and replies inside Rikaz
  v = must(await t1.c.rpc("sv3_visit_get", { _id: visit }), "teacher get");
  check("teacher sees both recommendations", v.recommendations.length === 2);
  check("teacher gets no remedial plan list", (v.remedial_options ?? []).length === 0);
  const tr1 = v.recommendations.find((x: any) => x.id === r1);
  must(await t1.c.rpc("sv3_recommendation_act", { _id: r1, _rev: tr1.rev, _state: "submitted", _text: "أعددت نموذجًا متنوعًا للأسئلة" }), "teacher reply");
  v = must(await t1.c.rpc("sv3_visit_get", { _id: visit }), "teacher get2");
  const closeSelf = await t1.c.rpc("sv3_recommendation_act", { _id: r1, _rev: v.recommendations[0].rev, _state: "completed", _text: "أغلقتها" });
  check("teacher cannot close own recommendation", !!closeSelf.error);

  // 5. supervisor closes r1
  v = must(await sup.c.rpc("sv3_visit_get", { _id: visit }), "sup get");
  let s1 = v.recommendations.find((x: any) => x.id === r1);
  check("supervisor sees the teacher reply", s1.update_note === "أعددت نموذجًا متنوعًا للأسئلة" && s1.state === "submitted");
  must(await sup.c.rpc("sv3_recommendation_act", { _id: r1, _rev: s1.rev, _state: "completed", _text: "تحققت من النموذج" }), "close");

  // 6. remedial plan link for r2
  const plan = (must(await admin.from("edu_records").insert({ school_id: A, kind: "teacher_plan", teacher_id: te1.id, title: "خطة علاجية لإدارة الصف", created_by: owner.id, status: "open" }).select().single(), "plan") as any);
  const sv = must(await sup.c.rpc("sv3_visit_get", { _id: visit }), "sup get2") as any;
  check("supervisor without remedial-plan read access gets no plan list", (sv.remedial_options ?? []).length === 0);
  const supLink = await sup.c.rpc("sv3_recommendation_link", { _id: r2, _rev: sv.recommendations.find((x: any) => x.id === r2).rev, _remedial: plan.id, _note: "سبب واضح" }); check("supervisor cannot link to a plan they cannot read", !!supLink.error);
  // the remedial-plans section grants a supervisor read on their supervised teachers' plans (existing edu rule)
  must(await admin.from("supervisor_teachers").insert({ school_id: A, supervisor_user_id: sup.id, teacher_id: te1.id }) as any, "supervised teacher");
  v = must(await sup.c.rpc("sv3_visit_get", { _id: visit }), "sup get3");
  const s2 = v.recommendations.find((x: any) => x.id === r2);
  const tLink = await t1.c.rpc("sv3_recommendation_link", { _id: r2, _rev: s2.rev, _remedial: plan.id, _note: "أربطها بنفسي" }); check("teacher cannot link to a plan", !!tLink.error);
  const noNote = await sup.c.rpc("sv3_recommendation_link", { _id: r2, _rev: s2.rev, _remedial: plan.id, _note: "" }); check("link needs a reason", !!noNote.error);
  const stale = await sup.c.rpc("sv3_recommendation_link", { _id: r2, _rev: s2.rev + 5, _remedial: plan.id, _note: "سبب واضح" }); check("stale link refused", !!stale.error);
  const opts = (v.remedial_options ?? []) as any[];
  if (opts.length) {
    must(await sup.c.rpc("sv3_recommendation_link", { _id: r2, _rev: s2.rev, _remedial: plan.id, _note: "تحتاج متابعة ضمن خطة علاجية" }), "link");
    v = must(await t1.c.rpc("sv3_visit_get", { _id: visit }), "teacher get3");
    const tv = v.recommendations.find((x: any) => x.id === r2);
    check("teacher sees referred state", tv.state === "referred");
    const back = await t1.c.rpc("sv3_recommendation_act", { _id: r2, _rev: tv.rev, _state: "ongoing", _text: "أعيد فتحها" }); check("referred recommendation is frozen", !!back.error);
  } else check("supervised teacher's remedial plan is offered for linking", false, "remedial_options empty — supervisor lacks edu read on teacher plans");

  // 7. weekly report
  const today = new Date(Date.now() + 3 * 3600000); today.setUTCDate(today.getUTCDate() - today.getUTCDay());
  const wk = must(await sup.c.rpc("sv3_weekly_report", { _org: org, _from: today.toISOString().slice(0, 10) }), "weekly") as any[];
  const wv = wk.find((x) => x.id === visit);
  check("weekly report lists the visit", !!wv);
  check("weekly report shows the closed recommendation with reply", wv?.recommendations.some((x: any) => x.state === "completed" && x.reply === "أعددت نموذجًا متنوعًا للأسئلة"));
  if (opts.length) check("weekly report shows the remedial link", wv?.recommendations.some((x: any) => x.state === "referred" && x.remedial_title === "خطة علاجية لإدارة الصف"));
  const tw = must(await t1.c.rpc("sv3_weekly_report", { _org: org, _from: today.toISOString().slice(0, 10) }), "teacher weekly") as any[];
  check("teacher's weekly report is empty", tw.length === 0);
  const nextWeek = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const nw = must(await sup.c.rpc("sv3_weekly_report", { _org: org, _from: nextWeek }), "next week") as any[];
  check("other weeks exclude the visit", !nw.some((x) => x.id === visit));

  if (process.argv.includes("--keep")) { mkdirSync("/tmp/browser/svrec", { recursive: true }); writeFileSync("/tmp/browser/svrec/fixture.json", JSON.stringify({ pw, org, visit, users: { owner: owner.email, sup: sup.email, pr: pr.email, t1: t1.email } })); console.log("kept fixture"); }
  else await teardown();
  console.log(`\n${ok} passed, ${bad} failed`); if (bad) process.exitCode = 1;
}
if (process.argv.includes("--teardown")) await teardown(); else await main().catch(async (e) => { console.error(e); await teardown(); process.exitCode = 1; });
