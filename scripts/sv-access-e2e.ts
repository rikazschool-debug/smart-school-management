// Run after sv-rec-e2e --availability-browser and sv-access-journey.py. Isolated test accounts only.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
const env = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"],
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (!url?.includes("czoaudsfbinpkwqsmhrd") || !key) throw Error("Test database only");
const fx = JSON.parse(readFileSync("/tmp/browser/svaccess/fixture.json", "utf8"));
let passed = 0;
function check(name: string, condition: boolean) {
  if (!condition) throw Error(name);
  passed++;
  console.log("PASS", name);
}
async function login(who: string) {
  const c = createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
  const s = await c.auth.signInWithPassword({
    email: fx.users[who],
    password: fx.pw,
  });
  if (s.error) throw s.error;
  return c;
}
function must(r: { data: unknown; error: unknown }) {
  if (r.error) throw r.error;
  return r.data;
}
const owner = await login("owner"),
  sup = await login("sup"),
  principal = await login("pr");
const forms = must(await owner.rpc("sv_form_list", { _org: fx.org }));
const form = forms.find(
  (f) => f.key === "teacher_followup_card" && f.org_id === fx.org && f.status === "published",
);
check("UI-adopted card derives from template v3", form?.based_on === fx.template);
let a = must(await owner.rpc("sv_form_access_get", { _form: form.id }));
check(
  "only selected school is available",
  a.school_ids.length === 1 && a.school_ids[0] === fx.school,
);
check(
  "filling is supervisor, review principal, approval system manager",
  a.create_roles.join() === "supervisor" &&
    a.review_role === "principal" &&
    a.approve_role === "org_owner",
);
const args = {
  _form: form.id,
  _rev: a.rev,
  _schools: [fx.school],
  _create: ["supervisor"],
  _review: "principal",
  _approve: "org_owner",
};
check(
  "supervisor cannot change availability",
  !!(await sup.rpc("sv_form_access_save", args)).error,
);
check(
  "stale revision refused",
  !!(await owner.rpc("sv_form_access_save", { ...args, _rev: a.rev + 10 })).error,
);
must(await owner.rpc("sv_form_access_save", args));
check(
  "identical retry does not add revision",
  must(await owner.rpc("sv_form_access_get", { _form: form.id })).rev === a.rev,
);
check(
  "excluded school cannot open card even for manager",
  !!(
    await owner.rpc("sv_rec_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: fx.excluded_school,
        form_key: "teacher_followup_card",
        teacher_id: fx.teacher,
        data: {},
      },
    })
  ).error,
);
check(
  "principal cannot fill supervisor-only card",
  !!(
    await principal.rpc("sv_rec_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: fx.school,
        form_key: "teacher_followup_card",
        teacher_id: fx.teacher,
        data: {},
      },
    })
  ).error,
);
const v = must(await sup.rpc("sv3_visit_get", { _id: fx.visit }));
let r = must(await sup.rpc("sv_rec_get", { _id: v.record_id }));
check("UI-saved record reads back", r.data.lesson_title === "الخلية — سجل محفوظ من حساب المشرف");
check("record stores selected approval", r.form_snapshot.spec.approve === "org_owner");
const snapshot = JSON.stringify(r.form_snapshot);
must(await owner.rpc("sv_form_access_save", { ...args, _approve: "principal" }));
check(
  "configuration changes do not alter old record",
  JSON.stringify(must(await sup.rpc("sv_rec_get", { _id: r.id })).form_snapshot) === snapshot,
);
a = must(await owner.rpc("sv_form_access_get", { _form: form.id }));
must(await owner.rpc("sv_form_access_save", { ...args, _rev: a.rev }));
const data: Record<string, unknown> = { ...r.data };
for (const sec of r.form_snapshot.spec.sections)
  for (const f of sec.fields) {
    if (!f.required) continue;
    if (f.type === "indicators")
      data[f.key] = Object.fromEntries(f.items.map((i) => [i.code, { level: "4" }]));
    else if (f.type === "checks") data[f.key] = { picked: [f.options[0]] };
    else if (f.type === "recs")
      data[f.key] = [{ text: "تنويع أسئلة التقويم", follow_due: "2026-12-20" }];
    else if (f.type === "select") data[f.key] = f.options[0];
    else if (f.type === "date") data[f.key] = "2026-12-04";
    else data[f.key] = "بيانات اختبار مكتملة";
  }
must(await sup.rpc("sv_rec_save", { _id: r.id, _rev: r.rev, _p: { data } }));
r = must(await sup.rpc("sv_rec_get", { _id: r.id }));
must(
  await sup.rpc("sv_rec_act", {
    _id: r.id,
    _rev: r.rev,
    _action: "submit",
    _text: null,
  }),
);
r = must(await principal.rpc("sv_rec_get", { _id: r.id }));
check(
  "principal reviews but cannot approve manager-selected record",
  r.can_review === true && r.can_approve === false,
);
check(
  "wrong approver refused on server",
  !!(
    await principal.rpc("sv_rec_act", {
      _id: r.id,
      _rev: r.rev,
      _action: "approve",
      _text: null,
    })
  ).error,
);
must(
  await principal.rpc("sv_rec_review", {
    _id: r.id,
    _rev: r.rev,
    _text: "استكمل دليل المتابعة",
  }),
);
r = must(await sup.rpc("sv_rec_get", { _id: r.id }));
check("review returns record to assigned supervisor", r.status === "needs_info");
must(
  await sup.rpc("sv_rec_act", {
    _id: r.id,
    _rev: r.rev,
    _action: "submit",
    _text: null,
  }),
);
r = must(await owner.rpc("sv_rec_get", { _id: r.id }));
check("selected manager can approve", r.can_approve === true);
must(
  await owner.rpc("sv_rec_act", {
    _id: r.id,
    _rev: r.rev,
    _action: "approve",
    _text: null,
  }),
);
check(
  "approval persisted",
  must(await owner.rpc("sv_rec_get", { _id: r.id })).status === "approved",
);
console.log(`${passed} passed, 0 failed`);
