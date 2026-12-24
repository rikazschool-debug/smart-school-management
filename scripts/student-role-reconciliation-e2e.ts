import "./lib/user-pool.ts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { TestRun } from "./lib/test-run";
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const url = process.env["SUPABASE_URL"],
  key = process.env["SUPABASE_SERVICE_ROLE_KEY"],
  pk = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (url !== "https://czoaudsfbinpkwqsmhrd.supabase.co" || !key || !pk)
  throw Error("Authorized test backend only");
const admin = createClient(url, key, { auth: { persistSession: false } }),
  tr = new TestRun(admin, "student-role-reconciliation");
const password = "Roles-" + crypto.randomUUID(),
  stamp = Date.now();
let org = "",
  passed = 0,
  failed = 0;
const check = (label: string, yes: boolean, detail: unknown = "") => {
  if (yes) {
    passed++;
  } else {
    failed++;
  }
  console.log(yes ? "PASS" : "FAIL", label, yes ? "" : JSON.stringify(detail));
};
function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw Error(r.error.message);
  return r.data;
}
async function user(tag: string) {
  const x = must(
    await admin.auth.admin.createUser({
      email: `reconcile-${tag}-${stamp}@rikaz.test`,
      password,
      email_confirm: true,
    }),
  );
  if (!x.user) throw Error("No test user");
  tr.addUser(x.user.id);
  const c = createClient(url!, pk!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init = {}) => {
        const h = new Headers(init.headers);
        if (h.get("Authorization") === `Bearer ${pk}`) h.delete("Authorization");
        h.set("apikey", pk!);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
  const auth = must(await c.auth.signInWithPassword({ email: x.user.email!, password }));
  return { id: x.user.id, c, session: auth.session };
}
try {
  const owner = await user("owner"),
    vice = await user("vice"),
    sa = await user("affairs"),
    counselor = await user("counselor"),
    principal = await user("principal"),
    multi = await user("multi"),
    denied = await user("denied"),
    other = await user("other"),
    teacherVice = await user("teacher-vice"),
    counselorVice = await user("counselor-vice"),
    guardian = await user("guardian");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: "اختبار مراجعة الأدوار",
      _school_name: "فرع المراجعة",
    }),
  ) as string;
  const A = must(await admin.from("schools").select("id").eq("org_id", org).single()).id as string;
  const B = must(
    await admin.from("schools").insert({ org_id: org, name: "فرع معزول" }).select("id").single(),
  ).id as string;
  tr.addSchool(A);
  tr.addSchool(B);
  must(
    await admin.from("memberships").insert([
      { user_id: vice.id, school_id: A, org_id: org, role: "vice_principal" },
      { user_id: sa.id, school_id: A, org_id: org, role: "student_affairs" },
      { user_id: counselor.id, school_id: A, org_id: org, role: "counselor" },
      { user_id: principal.id, school_id: A, org_id: org, role: "principal" },
      { user_id: multi.id, school_id: A, org_id: org, role: "vice_principal" },
      { user_id: multi.id, school_id: A, org_id: org, role: "student_affairs" },
      {
        user_id: denied.id,
        school_id: A,
        org_id: org,
        role: "student_affairs",
      },
      { user_id: other.id, school_id: B, org_id: org, role: "student_affairs" },
      {
        user_id: teacherVice.id,
        school_id: A,
        org_id: org,
        role: "vice_principal",
      },
      { user_id: teacherVice.id, school_id: A, org_id: org, role: "teacher" },
      {
        user_id: counselorVice.id,
        school_id: A,
        org_id: org,
        role: "vice_principal",
      },
      {
        user_id: counselorVice.id,
        school_id: A,
        org_id: org,
        role: "counselor",
      },
    ]),
  );
  const today = must(await owner.c.rpc("school_today")) as string;
  must(
    await owner.c.rpc("org_year_save", {
      _org: org,
      _old: null,
      _name: "عام المراجعة",
      _start: "2026-08-01",
      _end: "2027-07-31",
      _current: null,
      _terms: [
        {
          name: "الفصل الأول",
          start_date: "2026-08-01",
          end_date: "2027-07-31",
        },
      ],
    }),
  );
  const year = must(await admin.from("academic_years").select("id").eq("school_id", A).single()).id;
  must(await owner.c.rpc("school_year_approve", { _school: A, _year: year }));
  const student = must(
    await admin
      .from("students")
      .insert({
        school_id: A,
        full_name: "طالب مراجعة اصطناعي",
        status: "active",
      })
      .select("id")
      .single(),
  ).id;
  const perms = async (c: SupabaseClient) =>
    must(await c.rpc("perm_my_school", { _school: A })) as Record<string, boolean>;
  const grant = async (uid: string, action: string, effect = "grant", section = "attendance") =>
    must(
      await owner.c.rpc("perm_override_set", {
        _org: org,
        _user: uid,
        _section: section,
        _action: action,
        _effect: effect,
        _scope: "branch",
        _reason: "اختبار معزول",
      }),
    );
  const vp = await perms(vice.c),
    sp = await perms(sa.c),
    cp = await perms(counselor.c),
    mp = await perms(multi.c);
  check("vice no automatic attendance", !vp["attendance.view"] && !vp["attendance.approve"], vp);
  check("affairs effective approval", !!sp["attendance.approve"], sp);
  check(
    "counselor follows without approval",
    !!cp["attendance.follow"] && !cp["attendance.approve"],
    cp,
  );
  check("multiple roles retain affairs authority", !!mp["attendance.approve"], mp);
  const tv = await perms(teacherVice.c),
    cv = await perms(counselorVice.c);
  check("vice plus teacher must not gain attendance approval", !tv["attendance.approve"], tv);
  check(
    "vice plus counselor follows but cannot approve",
    !!cv["attendance.follow"] && !cv["attendance.approve"],
    cv,
  );
  check(
    "vice placement independent of record edit",
    !!must(await vice.c.rpc("can_place_students", { _school: A })) &&
      !must(await vice.c.rpc("can_edit_students", { _school: A })),
  );
  await grant(denied.id, "approve", "deny");
  await grant(vice.id, "view");
  const vview = await perms(vice.c);
  check(
    "view grant never grants approval",
    !!vview["attendance.view"] && !vview["attendance.approve"],
  );
  const day = must(
    await admin
      .from("attendance_days")
      .insert({
        school_id: A,
        student_id: student,
        date: today,
        status: "pending_review",
        source: "review",
      })
      .select("id")
      .single(),
  ).id;
  check(
    "ungranted vice cannot escalate",
    !!(await vice.c.rpc("escalate_absence", { _day: day, _reason: "اختبار" })).error,
  );
  check(
    "counselor cannot approve absence",
    !!(
      await counselor.c.rpc("resolve_absence", {
        _day: day,
        _status: "excused",
        _reason: "عذر",
      })
    ).error,
  );
  check(
    "other branch cannot approve",
    !!(
      await other.c.rpc("resolve_absence", {
        _day: day,
        _status: "excused",
        _reason: "عذر",
      })
    ).error,
  );
  check(
    "denied affairs cannot approve",
    !!(
      await denied.c.rpc("resolve_absence", {
        _day: day,
        _status: "excused",
        _reason: "عذر",
      })
    ).error,
  );
  check(
    "empty escalation reason refused",
    !!(await sa.c.rpc("escalate_absence", { _day: day, _reason: " " })).error,
  );
  must(
    await sa.c.rpc("escalate_absence", {
      _day: day,
      _reason: "تصعيد اختبار معزول",
    }),
  );
  const notes = must(
    await admin
      .from("notifications")
      .select("user_id,dedupe_key")
      .eq("school_id", A)
      .like("dedupe_key", `att-esc:${day}:%`),
  );
  const ids = notes.map((x) => x.user_id);
  check("affairs receives escalation", ids.includes(sa.id));
  check("principal receives escalation", ids.includes(principal.id));
  check("owner receives escalation", ids.includes(owner.id));
  check("multiple roles receive one notification", ids.filter((x) => x === multi.id).length === 1);
  check(
    "no escalation to unauthorized vice/counselor/denied/other branch",
    [vice.id, counselor.id, denied.id, other.id].every((x) => !ids.includes(x)),
    ids,
  );
  check(
    "replay refused",
    !!(await sa.c.rpc("escalate_absence", { _day: day, _reason: "تكرار" })).error,
  );
  check(
    "no duplicate notification after replay",
    must(
      await admin
        .from("notifications")
        .select("id")
        .eq("school_id", A)
        .like("dedupe_key", `att-esc:${day}:%`),
    ).length === notes.length,
  );
  await grant(vice.id, "approve");
  const va = await perms(vice.c);
  check("delegated vice can approve", !!va["attendance.approve"]);
  must(
    await vice.c.rpc("resolve_absence", {
      _day: day,
      _status: "excused",
      _reason: "عذر اختباري",
    }),
  );
  check(
    "delegated vice saved excuse",
    must(await admin.from("attendance_days").select("status,recorded_by").eq("id", day).single())
      .status === "excused",
  );
  check(
    "resolved day cannot escalate again",
    !!(await sa.c.rpc("escalate_absence", { _day: day, _reason: "رفض" })).error,
  );
  await grant(vice.id, "approve", "deny");
  check("explicit denial overrides grant", !(await perms(vice.c))["attendance.approve"]);
  await grant(vice.id, "place", "deny", "people_family");
  check(
    "placement denial independent",
    !must(await vice.c.rpc("can_place_students", { _school: A })),
  );
  check(
    "student edit never granted by placement",
    !must(await vice.c.rpc("can_edit_students", { _school: A })),
  );
  check(
    "self grant refused",
    !!(
      await vice.c.rpc("perm_override_set", {
        _org: org,
        _user: vice.id,
        _section: "attendance",
        _action: "approve",
        _effect: "grant",
        _scope: "branch",
        _reason: "ذاتي",
      })
    ).error,
  );
  const gsa = must(await sa.c.rpc("edu_guidance_me", { _school: A })) as Record<string, unknown>,
    gc = must(await counselor.c.rpc("edu_guidance_me", { _school: A })) as Record<string, unknown>,
    gv = must(await vice.c.rpc("edu_guidance_me", { _school: A })) as Record<string, unknown>;
  console.log("GUIDANCE_CAPS", JSON.stringify({ affairs: gsa, counselor: gc, vice: gv }));
  check("private guidance not inferred from attendance", !gsa["counselor"] && !gv["counselor"]);
  check("counselor keeps private guidance", !!gc["counselor"]);
  must(
    await owner.c.rpc("save_attendance_policy", {
      _org: org,
      _school: A,
      _effective_from: today,
      _v: {
        arrival_open: "00:00",
        day_start: "00:01",
        day_end: "23:58",
        study_days: [0, 1, 2, 3, 4, 5, 6],
        absence_review_at: "23:59",
      },
    }),
  );
  const correction = must(
    await sa.c.rpc("request_attendance_correction", {
      _day: day,
      _new_status: "absent",
      _new_late: 0,
      _reason: "اختبار مراجعة التصحيح",
    }),
  );
  check(
    "requester cannot approve own correction",
    !!(
      await sa.c.rpc("decide_attendance_correction", {
        _id: correction,
        _approve: true,
        _note: null,
      })
    ).error,
  );
  check(
    "denied vice cannot approve correction",
    !!(
      await vice.c.rpc("decide_attendance_correction", {
        _id: correction,
        _approve: true,
        _note: null,
      })
    ).error,
  );
  must(
    await principal.c.rpc("decide_attendance_correction", {
      _id: correction,
      _approve: true,
      _note: "اعتماد اختبار",
    }),
  );
  check(
    "independent approver corrected day",
    must(await admin.from("attendance_days").select("status").eq("id", day).single()).status ===
      "absent",
  );
  const guardianRecord = must(
    await admin
      .from("guardians")
      .insert({
        school_id: A,
        user_id: guardian.id,
        full_name: "ولي أمر اصطناعي",
      })
      .select("id")
      .single(),
  ).id;
  must(
    await admin.from("student_guardians").insert({
      school_id: A,
      student_id: student,
      guardian_id: guardianRecord,
      relationship: "أب",
      verified: true,
      can_follow: true,
      can_pickup: true,
    }),
  );
  const pickup = must(
    await guardian.c.rpc("submit_pickup_request", {
      _student: student,
      _kind: "permission",
      _reason: "سبب اصطناعي",
      _planned_at: null,
      _mode: "one_time",
      _person: null,
      _delegate: {
        name: "مستلم تجريبي اصطناعي",
        relationship: "قريب",
        phone: "0551234567",
        id_last4: "4321",
        ack: true,
      },
    }),
  );
  const approvalNotes = must(
    await admin.from("notifications").select("user_id,dedupe_key").eq("school_id", A),
  );
  const pids = approvalNotes
    .filter(
      (x) =>
        String(x.dedupe_key).startsWith("pickup-new:" + pickup) ||
        String(x.dedupe_key).startsWith("pickup-deleg:" + pickup),
    )
    .map((x) => x.user_id);
  check("pickup and delegate notify authorized affairs", pids.includes(sa.id));
  check(
    "pickup/delegate skip denied and ungranted roles",
    [vice.id, counselor.id, denied.id, other.id, teacherVice.id, counselorVice.id].every(
      (x) => !pids.includes(x),
    ),
    pids,
  );
  check(
    "ungranted vice cannot decide pickup",
    !!(
      await vice.c.rpc("decide_pickup", {
        _id: pickup,
        _approve: true,
        _note: null,
      })
    ).error,
  );
  check(
    "counselor cannot decide delegate",
    !!(
      await counselor.c.rpc("decide_delegate", {
        _id: pickup,
        _approve: true,
        _note: null,
      })
    ).error,
  );
  must(
    await sa.c.rpc("decide_pickup", {
      _id: pickup,
      _approve: true,
      _note: null,
    }),
  );
  must(
    await sa.c.rpc("decide_delegate", {
      _id: pickup,
      _approve: true,
      _note: null,
    }),
  );
  for (let i = 0; i < 3; i++)
    must(
      await sa.c.rpc("pickup_arrived", {
        _id: pickup,
        _id_last4: "0000",
        _confirmed: true,
      }),
    );
  const locks = must(
    await admin
      .from("notifications")
      .select("user_id,link")
      .eq("school_id", A)
      .like("dedupe_key", `pickup-lock:${pickup}:%`),
  );
  check(
    "lock alerts open authorized attendance page",
    locks.length > 0 &&
      locks.every(
        (x) =>
          x.link === "/app/attendance" &&
          ![vice.id, counselor.id, denied.id, other.id, teacherVice.id, counselorVice.id].includes(
            x.user_id,
          ),
      ),
  );
  const student2 = must(
    await admin
      .from("students")
      .insert({
        school_id: A,
        full_name: "طالب شاشة اصطناعي",
        status: "active",
      })
      .select("id")
      .single(),
  ).id;
  must(
    await admin.from("attendance_days").insert({
      school_id: A,
      student_id: student2,
      date: today,
      status: "pending_review",
      source: "review",
    }),
  );
  mkdirSync("/tmp/browser/student-role-reconciliation", { recursive: true });
  writeFileSync(
    "/tmp/browser/student-role-reconciliation/result.json",
    JSON.stringify(
      {
        passed,
        failed,
        notes: notes.length,
        guidance: { affairs: gsa, counselor: gc, vice: gv },
      },
      null,
      2,
    ),
  );
  const storageKey = "sb-czoaudsfbinpkwqsmhrd-auth-token";
  writeFileSync(
    "/tmp/browser/student-role-reconciliation/session.json",
    JSON.stringify({
      key: storageKey,
      sessions: {
        affairs: sa.session,
        vice: vice.session,
        counselor: counselor.session,
        denied: denied.session,
      },
    }),
  );
  const browser = spawnSync("python3", ["scripts/student-role-reconciliation-journey.py"], {
    encoding: "utf8",
  });
  console.log(browser.stdout);
  if (browser.status !== 0) console.error(browser.stderr);
  check("four real-role browser control checks", browser.status === 0);
} catch (e) {
  failed++;
  console.error(e);
} finally {
  try {
    await tr.deleteNotifications();
    if (org) {
      const removed = await tr.purgeOrg(org);
      if (!removed) {
        const o = must(
          await admin.from("organizations").select("is_active").eq("id", org).single(),
        );
        const members = must(await admin.from("memberships").select("id").eq("org_id", org));
        if (o.is_active || members.length) {
          failed++;
          console.error("Test retirement incomplete");
        } else console.log("REGISTERED_TEST_ORG_RETIRED");
      }
    }
    for (const id of tr.users) must(await admin.auth.admin.deleteUser(id));
    console.log("REGISTERED_TEST_FIXTURE_REMOVED");
  } catch (e) {
    failed++;
    console.error("Cleanup", e);
  }
  console.log(`${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
