import "./lib/user-pool.ts";
// HR contract expiry alerts: 60/30/7 days + expired, recipients = draft/approve holders of that branch + owner,
// never view-only or the employee, one notice per stage, renewal stops alerts, platform switch stops alerts.
// Run: NODE_PATH=node_modules bun scripts/hrc-alerts-e2e.ts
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
const tr = new TestRun(admin, "hrca");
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
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e)?.slice(0, 300));
};
async function user(tag: string) {
  const email = `hrca-${tag}-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
  });
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  tr.addUser(s.data.user!.id);
  return { c, id: s.data.user!.id };
}
const riyadh = () => new Date(Date.now() + 3 * 3600e3);
const day = (n: number) => {
  const d = riyadh();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const orgs: string[] = [];
try {
  const owner = await user("owner"),
    drafter = await user("draft"),
    approver = await user("appr"),
    viewer = await user("view"),
    emp = await user("emp"),
    drB = await user("drb");
  const org = (
    await owner.c.rpc("create_organization", {
      _org_name: "مؤسسة تنبيهات عقود",
      _school_name: "فرع أ",
    })
  ).data;
  orgs.push(org);
  const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  const B = (await admin.from("schools").insert({ org_id: org, name: "فرع ب" }).select().single())
    .data!.id;
  tr.addSchool(B);
  for (const [u, s] of [
    [drafter, A],
    [approver, A],
    [viewer, A],
    [emp, A],
    [drB, B],
  ])
    await admin
      .from("memberships")
      .insert({ user_id: u.id, org_id: org, school_id: s, role: "teacher" });
  const grant = (u: unknown, action: string, scope: string) =>
    owner.c.rpc("perm_override_set", {
      _org: org,
      _user: u.id,
      _section: "hr_contracts",
      _action: action,
      _effect: "grant",
      _scope: scope,
      _reason: "اختبار",
    });
  await grant(drafter, "view", "branch");
  await grant(drafter, "draft", "branch");
  await grant(approver, "view", "org");
  await grant(approver, "approve", "org");
  await grant(viewer, "view", "branch");
  await grant(drB, "view", "branch");
  await grant(drB, "draft", "branch");
  const E = (
    await owner.c.rpc("hr_employee_save", {
      _org: org,
      _id: null,
      _p: { full_name: "موظفة العقد", school_id: A, user_id: emp.id },
    })
  ).data;
  await owner.c.rpc("hr_self_access_set", { _emp: E, _active: true });
  const p = {
    employee_id: E,
    school_id: A,
    kind: "fixed",
    job_title: "معلمة",
    start_date: day(-300),
    end_date: day(400),
  };
  const C = (await drafter.c.rpc("hr_contract_save", { _org: org, _id: null, _p: p })).data;
  await approver.c.rpc("hr_contract_issue", { _id: C, _version: 1 });
  const ac = await emp.c.rpc("hr_contract_ack", {
    _id: C,
    _version: 1,
    _decision: "accept",
  });
  check("contract active", !ac.error, ac.error);

  const notes = async (u: { id: string }) =>
    (
      await admin
        .from("notifications")
        .select("dedupe_key,link")
        .eq("user_id", u.id)
        .like("dedupe_key", `hrc-exp:${C}:%`)
    ).data!;
  const tick = async () => {
    const r = await admin.rpc("hr_contract_alerts_tick");
    if (r.error) throw r.error;
    return r.data;
  };
  const setEnd = (d: string) => admin.from("hr_contracts").update({ end_date: d }).eq("id", C);

  // suggested days are not policy: nothing is sent until saved + explicitly activated
  const s0 = await viewer.c.rpc("hr_settings_get", { _org: org });
  check(
    "defaults shown as unreviewed, inactive suggestion",
    !s0.error &&
      s0.data.reviewed === false &&
      s0.data.active === false &&
      JSON.stringify(s0.data.contract_alert_days) === "[60,30,7]" &&
      s0.data.can_edit === false,
    s0.error ?? s0.data,
  );
  await setEnd(day(45));
  await tick();
  check("inactive alerts: nothing sent", (await notes(drafter)).length === 0, await notes(drafter));
  const pre = await owner.c.rpc("hr_settings_set_alerts", {
    _org: org,
    _active: true,
    _reason: null,
  });
  check("activation refused before days are reviewed", !!pre.error, pre.error);
  await owner.c.rpc("hr_settings_save", {
    _org: org,
    _days: [60, 30, 7],
    _notify_employee: false,
  });
  const vOn = await viewer.c.rpc("hr_settings_set_alerts", {
    _org: org,
    _active: true,
    _reason: null,
  });
  check("view-only cannot activate", !!vOn.error, vOn.error);
  const on = await owner.c.rpc("hr_settings_set_alerts", {
    _org: org,
    _active: true,
    _reason: null,
  });
  const s0b = (await owner.c.rpc("hr_settings_get", { _org: org })).data;
  check(
    "owner activates; decision logged with who/when",
    !on.error &&
      s0b.active === true &&
      !!s0b.decided_at &&
      s0b.history.some((h: { action: string }) => h.action === "contract_alerts_on"),
    on.error ?? s0b,
  );
  await setEnd(day(400));
  await tick();
  check("far end date: no alert", (await notes(drafter)).length === 0, await notes(drafter));
  await setEnd(day(45));
  await tick();
  await tick();
  const d1 = await notes(drafter);
  check(
    "60-day alert once for branch drafter",
    d1.length === 1 &&
      d1[0].dedupe_key.endsWith(":d60") &&
      d1[0].link === `/app/hr/contracts?c=${C}`,
    d1,
  );
  check(
    "org approver and owner alerted",
    (await notes(approver)).length === 1 && (await notes(owner)).length === 1,
    null,
  );
  check(
    "view-only user and the employee are not alerted",
    (await notes(viewer)).length === 0 && (await notes(emp)).length === 0,
    null,
  );
  check("other branch drafter not alerted", (await notes(drB)).length === 0, await notes(drB));
  await setEnd(day(20));
  await tick();
  await setEnd(day(5));
  await tick();
  const st = (await notes(drafter)).map((x) => x.dedupe_key.split(":").pop());
  check(
    "30 and 7 day stages each sent once",
    ["d60", "d30", "d7"].every((s) => st.filter((x) => x === s).length === 1) && st.length === 3,
    st,
  );
  const anon = await drafter.c.rpc("hr_contract_alerts_tick");
  check("users cannot run the job", !!anon.error, anon);
  await setEnd(day(-1));
  await tick();
  await tick();
  check(
    "expired notice once",
    (await notes(drafter)).filter((x) => x.dedupe_key.endsWith(":expired")).length === 1,
    await notes(drafter),
  );

  // renewal pending → no further alerts for a new end date
  await setEnd(day(25));
  const rn = await drafter.c.rpc("hr_contract_save", {
    _org: org,
    _id: null,
    _p: { ...p, start_date: day(26), end_date: day(400), parent_id: C },
  });
  const rnRow = rn.data
    ? (await admin.from("hr_contracts").select("parent_id").eq("id", rn.data).single()).data
    : null;
  if (rnRow?.parent_id !== C && rn.data)
    await admin.from("hr_contracts").update({ parent_id: C }).eq("id", rn.data);
  let before = (await notes(drafter)).length;
  await tick();
  check(
    "renewal draft does NOT stop alerts",
    !rn.error && (await notes(drafter)).length === before + 1,
    rn.error ?? (await notes(drafter)),
  );
  await approver.c.rpc("hr_contract_issue", { _id: rn.data, _version: 1 });
  await setEnd(day(15));
  before = (await notes(drafter)).length;
  await tick();
  check(
    "renewal issued but not accepted still alerts",
    (await notes(drafter)).length === before + 1,
    await notes(drafter),
  );
  await admin
    .from("hr_contracts")
    .update({ status: "active", in_force: 1, start_date: day(40) })
    .eq("id", rn.data);
  await setEnd(day(3));
  before = (await notes(drafter)).length;
  await tick();
  check(
    "accepted renewal with a gap keeps alerts",
    (await notes(drafter)).length === before + 1,
    await notes(drafter),
  );
  const lr = (
    (await drafter.c.rpc("hr_contract_list", { _org: org, _f: {} })).data as {
      id: string;
      renewed: boolean;
      renewal_gap: number | null;
    }[]
  ).find((x) => x.id === C);
  check(
    "list shows renewal gap, not 'renewed'",
    lr?.renewed === false && lr?.renewal_gap === 36,
    lr,
  );
  await admin
    .from("hr_contracts")
    .update({ start_date: day(3) })
    .eq("id", rn.data);
  await setEnd(day(2));
  before = (await notes(drafter)).length;
  await tick();
  check(
    "continuous accepted renewal stops alerts",
    (await notes(drafter)).length === before,
    await notes(drafter),
  );
  await admin.from("hr_contracts").update({ status: "cancelled" }).eq("id", rn.data);
  await tick();
  check(
    "cancelled renewal: original alerts resume",
    (await notes(drafter)).length === before + 1,
    await notes(drafter),
  );

  // separation of duties: owner cannot approve own draft; waiting-for-approver signal
  const E2 = (
    await owner.c.rpc("hr_employee_save", {
      _org: org,
      _id: null,
      _p: { full_name: "موظف ثان", school_id: B },
    })
  ).data;
  const oc = (
    await owner.c.rpc("hr_contract_save", {
      _org: org,
      _id: null,
      _p: { ...p, employee_id: E2, school_id: B },
    })
  ).data;
  const oi = await owner.c.rpc("hr_contract_issue", { _id: oc, _version: 1 });
  check(
    "owner cannot issue a draft they prepared",
    String(oi.error?.message ?? "").includes("مراجع آخر"),
    oi.error,
  );
  const chk = (await owner.c.rpc("hr_contract_approver_check", { _id: oc })).data;
  check(
    "approver check: me blocked, another approver exists",
    chk?.me_blocked === true && chk?.other_approver === true,
    chk,
  );
  const ownE = (
    await owner.c.rpc("hr_employee_save", {
      _org: org,
      _id: null,
      _p: { full_name: "المعتمد نفسه", school_id: A, user_id: approver.id },
    })
  ).data;
  await owner.c.rpc("hr_self_access_set", { _emp: ownE, _active: true });
  const own = (
    await drafter.c.rpc("hr_contract_save", {
      _org: org,
      _id: null,
      _p: { ...p, employee_id: ownE },
    })
  ).data;
  const ownI = await approver.c.rpc("hr_contract_issue", {
    _id: own,
    _version: 1,
  });
  check(
    "approver cannot issue own employment contract",
    String(ownI.error?.message ?? "").includes("عقده"),
    ownI.error,
  );

  // settings: suggested defaults, owner edits, employee option
  const vs = await viewer.c.rpc("hr_settings_save", {
    _org: org,
    _days: [10],
    _notify_employee: true,
  });
  check("view-only cannot change settings", !!vs.error, vs);
  const bd = await owner.c.rpc("hr_settings_save", {
    _org: org,
    _days: [0],
    _notify_employee: true,
  });
  check("invalid days refused", !!bd.error, bd);
  const os = await owner.c.rpc("hr_settings_save", {
    _org: org,
    _days: [90, 10],
    _notify_employee: true,
  });
  check("owner saves days + employee option", !os.error, os.error);
  const s1 = (await owner.c.rpc("hr_settings_get", { _org: org })).data;
  check(
    "settings record who/when",
    s1.reviewed && typeof s1.updated_by === "string" && !!s1.updated_at,
    s1,
  );
  await setEnd(day(9));
  await tick();
  const me = (
    await admin
      .from("notifications")
      .select("dedupe_key,body")
      .eq("user_id", emp.id)
      .like("dedupe_key", `hrc-exp-me:${C}:%`)
  ).data!;
  check(
    "employee notified when enabled, stage from settings, no amounts",
    me.length === 1 && me[0].dedupe_key.endsWith(":d10") && !/SAR|ريال/.test(me[0].body),
    me,
  );
  check(
    "custom stage used for staff",
    (await notes(drafter)).some((x) => x.dedupe_key.endsWith(":d10")),
    await notes(drafter),
  );
  before = (await notes(drafter)).length;
  await admin
    .from("org_sections")
    .upsert({ org_id: org, section: "hr", enabled: false }, { onConflict: "org_id,section" });
  await tick();
  check(
    "HR switched off: no alerts",
    (await notes(drafter)).length === before,
    await notes(drafter),
  );
  await admin
    .from("org_sections")
    .upsert({ org_id: org, section: "hr", enabled: true }, { onConflict: "org_id,section" });
  const offNo = await owner.c.rpc("hr_settings_set_alerts", {
    _org: org,
    _active: false,
    _reason: "",
  });
  check("stopping alerts needs a reason", !!offNo.error, offNo.error);
  const off = await owner.c.rpc("hr_settings_set_alerts", {
    _org: org,
    _active: false,
    _reason: "مراجعة السياسة",
  });
  await setEnd(day(1));
  before = (await notes(drafter)).length;
  await admin.from("hr_contracts").update({ status: "cancelled" }).eq("id", rn.data);
  await tick();
  check(
    "stopped alerts: nothing sent, reason kept",
    !off.error &&
      (await notes(drafter)).length === before &&
      (await owner.c.rpc("hr_settings_get", { _org: org })).data.decision_reason ===
        "مراجعة السياسة",
    off.error,
  );
} catch (e) {
  bad++;
  console.log("FAIL crash", e);
} finally {
  for (const o of orgs) await tr.purgeOrg(o).catch((e: unknown) => console.log("cleanup", e));
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
}
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
