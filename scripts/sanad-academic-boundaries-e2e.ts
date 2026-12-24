import "./lib/user-pool.ts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { runSanadTool } from "../src/lib/sanad-tools.server";
import type { SanadContext } from "../src/lib/sanad-tools.server";
// Only the registered fixture from sanad-agent-e2e --keep + sanad-academic-write-e2e.
const fp = "/tmp/browser/sanad-academic/fixture.json";
const fx = JSON.parse(readFileSync(fp, "utf8")) as {
  org: string;
  school: string;
  schools: string[];
  year: string;
  browserSection: string;
  users: string[];
  owner: { id: string; email: string; password: string };
  writes: {
    course: string;
    student: string;
    hw: string;
    sheet: string;
    slot: string;
    newYear: string;
    nextSection: string;
    teacher: { id: string; email: string };
  };
};
const e = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = e["VITE_SUPABASE_URL"]!,
  key = e["VITE_SUPABASE_PUBLISHABLE_KEY"]!;
if (url !== "https://czoaudsfbinpkwqsmhrd.supabase.co" || process.env["SUPABASE_URL"] !== url)
  throw new Error("Test-only acceptance");
const admin = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const client = () =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init = {}) => {
        const headers = new Headers(init.headers);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
const must = <T>(r: { data: T; error: { message: string } | null }, name: string) => {
  if (r.error) throw new Error(name + ": " + r.error.message);
  return r.data;
};
const owner = client(),
  teacher = client();
must(await owner.auth.signInWithPassword(fx.owner), "owner");
must(
  await teacher.auth.signInWithPassword({
    email: fx.writes.teacher.email,
    password: fx.owner.password,
  }),
  "teacher",
);
const ctx: SanadContext = {
  orgId: fx.org,
  schoolId: fx.school,
  yearId: fx.year,
  userId: fx.writes.teacher.id,
  roleLabel: "معلم",
};
let pass = 0,
  fail = 0;
const check = (n: string, c: boolean, v?: unknown) => {
  if (c) pass++;
  else fail++;
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(v));
};
const stamp = Date.now(),
  today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
type R = {
  status?: string;
  actionId?: string;
  code?: string;
  replayed?: boolean;
};
async function user(role: string) {
  const email = `sanad-boundary-${role}-${stamp}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: fx.owner.password,
      email_confirm: true,
      user_metadata: { full_name: "سند " + role },
    }),
    "user",
  ).user!;
  fx.users.push(u.id);
  writeFileSync(fp, JSON.stringify(fx));
  const c = client();
  must(await c.auth.signInWithPassword({ email, password: fx.owner.password }), "signin");
  must(
    await admin
      .from("memberships")
      .insert({ user_id: u.id, org_id: fx.org, school_id: fx.school, role }),
    "member",
  );
  return { id: u.id, c, email };
}
async function prep(
  c: SupabaseClient,
  operation: string,
  payload: Record<string, unknown>,
  context = ctx,
) {
  const v = await runSanadTool(c, "prepare_academic_change", { operation, payload }, context);
  if (!v.action?.actionId) throw new Error("missing preview");
  return v.action.actionId;
}
async function exec(c: SupabaseClient, id: string) {
  return must(await c.rpc("sanad_academic_execute", { _action: id }), "execute") as R;
}
try {
  const sh = must(await teacher.rpc("la_get", { _id: fx.writes.sheet }), "sheet") as {
    rev: number;
  };
  const m = {
    sheetId: fx.writes.sheet,
    rev: sh.rev,
    marks: [{ student_id: fx.writes.student, status: "late", note: "رصد بديل معتمد" }],
    reason: "تصحيح البديل المعتمد",
  };
  const beforeAbsence = await prep(teacher, "attendance_save", m);
  const sub = await user("teacher");
  const subTeacher = must(
    await admin
      .from("teachers")
      .insert({
        school_id: fx.school,
        user_id: sub.id,
        full_name: "بديل سند " + stamp,
      })
      .select("id")
      .single(),
    "sub teacher",
  ).id;
  const slot = must(
    await admin.from("timetable_slots").select("teacher_id").eq("id", fx.writes.slot).single(),
    "slot",
  );
  const absence = must(
    await owner.rpc("record_absence", {
      _teacher: slot.teacher_id,
      _date: today,
      _note: "اختبار البديل",
    }),
    "absence",
  );
  const substitution = must(
    await owner.rpc("assign_substitute", {
      _absence: absence,
      _slot: fx.writes.slot,
      _substitute: subTeacher,
      _reason: "بديل اصطناعي",
    }),
    "substitute",
  );
  check(
    "original teacher preview revoked by approved substitute",
    (await exec(teacher, beforeAbsence)).status === "failed",
  );
  const subContext = { ...ctx, userId: sub.id };
  const subPreview = await prep(sub.c, "attendance_save", m, subContext);
  check(
    "approved substitute can execute actual correction",
    (await exec(sub.c, subPreview)).status === "succeeded",
  );
  check(
    "substitute result appears in daily register",
    must(
      await admin
        .from("attendance_days")
        .select("status")
        .eq("student_id", fx.writes.student)
        .eq("date", today)
        .single(),
      "day",
    ).status === "late",
  );
  const fresh = must(await sub.c.rpc("la_get", { _id: fx.writes.sheet }), "fresh sheet") as {
    rev: number;
  };
  const cancelled = await prep(
    sub.c,
    "attendance_save",
    {
      ...m,
      rev: fresh.rev,
      marks: [{ student_id: fx.writes.student, status: "present" }],
    },
    subContext,
  );
  must(
    await owner.rpc("cancel_substitution", {
      _id: substitution,
      _reason: "إلغاء البديل الاختباري",
    }),
    "cancel",
  );
  check(
    "cancelled substitute cannot execute prepared correction",
    (await exec(sub.c, cancelled)).status === "failed",
  );
  check(
    "cancelled substitute cannot read the class sheet",
    !!(await sub.c.rpc("la_get", { _id: fx.writes.sheet })).error,
  );
  for (const role of ["principal", "vice_principal"]) {
    const staff = await user(role);
    const s = must(await staff.c.rpc("la_get", { _id: fx.writes.sheet }), "staff sheet") as {
      rev: number;
    };
    const p = await prep(
      staff.c,
      "attendance_save",
      {
        ...m,
        rev: s.rev,
        marks: [{ student_id: fx.writes.student, status: "present" }],
        reason: "تصحيح إداري موثق",
      },
      { ...ctx, userId: staff.id, roleLabel: role },
    );
    check(role + " existing correction authority", (await exec(staff.c, p)).status === "succeeded");
  }
  // One action submitted concurrently returns one canonical grade revision.
  const draft = {
    course_id: fx.writes.course,
    title: "معاينة التزامن " + stamp,
    instructions: "اختبار",
    available_from: new Date(Date.now() - 60000).toISOString(),
    due_at: new Date(Date.now() + 86400000).toISOString(),
    max_score: 10,
    audience: "all",
    students: [],
    submission_types: ["paper"],
    criteria: [],
    late_policy: "none",
    late_until: null,
    allow_resubmit: false,
    max_attempts: 1,
  };
  const concurrent = await prep(teacher, "homework_save", {
    id: null,
    d: draft,
  });
  const pair = await Promise.all([exec(teacher, concurrent), exec(teacher, concurrent)]);
  check(
    "simultaneous confirmations share one outcome",
    pair.every((r) => r.status === "succeeded") && pair.filter((r) => r.replayed).length === 1,
    pair,
  );
  check(
    "simultaneous confirmations create exactly one homework",
    must(await admin.from("homework").select("id").eq("title", draft.title), "concurrent rows")
      .length === 1,
  );
  const unavailable = await prep(teacher, "homework_save", {
    id: null,
    d: { ...draft, title: draft.title + " unavailable" },
  });
  must(
    await owner.from("academic_years").update({ available: false }).eq("id", fx.year),
    "year off",
  );
  check(
    "availability revoked after preview blocks execution",
    (await exec(teacher, unavailable)).status === "failed",
  );
  must(await owner.from("academic_years").update({ available: true }).eq("id", fx.year), "year on");
  const st = must(
    await admin
      .from("students")
      .insert({
        school_id: fx.school,
        full_name: "طالب سعة اصطناعي " + stamp,
        is_synthetic: true,
        status: "active",
      })
      .select("id")
      .single(),
    "capacity student",
  ).id;
  must(
    await admin.from("enrollments").insert({
      school_id: fx.school,
      student_id: st,
      section_id: fx.browserSection,
      year_id: fx.year,
      status: "active",
    }),
    "capacity enrollment",
  );
  const promotion = await prep(
    owner,
    "promotion",
    {
      studentId: st,
      toYearId: fx.writes.newYear,
      sectionId: fx.writes.nextSection,
    },
    { ...ctx, userId: fx.owner.id },
  );
  const cap = must(
    await owner.from("sections").select("capacity").eq("id", fx.writes.nextSection).single(),
    "capacity",
  );
  const occupied = must(
    await admin
      .from("enrollments")
      .select("id")
      .eq("section_id", fx.writes.nextSection)
      .eq("status", "active"),
    "occupied",
  ).length;
  must(
    await owner.from("sections").update({ capacity: occupied }).eq("id", fx.writes.nextSection),
    "full",
  );
  check(
    "capacity changed after promotion preview is refused",
    (await exec(owner, promotion)).status === "failed",
  );
  check(
    "capacity refusal preserves original enrollment",
    must(
      await admin
        .from("enrollments")
        .select("id")
        .eq("student_id", st)
        .eq("year_id", fx.year)
        .eq("status", "active"),
      "preserved",
    ).length === 1,
  );
  must(
    await owner.from("sections").update({ capacity: cap.capacity }).eq("id", fx.writes.nextSection),
    "restore cap",
  );
  const real = must(
    await admin
      .from("students")
      .insert({
        school_id: fx.school,
        full_name: "سجل رفض غير اصطناعي " + stamp,
        is_synthetic: false,
        status: "active",
      })
      .select("id")
      .single(),
    "negative student",
  ).id;
  const refused = await owner.rpc("sanad_academic_prepare", {
    _kind: "promotion",
    _p: {
      studentId: real,
      toYearId: fx.writes.newYear,
      sectionId: fx.writes.nextSection,
    },
    _school: fx.school,
    _year: fx.year,
  });
  check(
    "unflagged students never execute through new tools",
    (refused.data as R)?.status === "failed" &&
      (refused.data as R)?.code === "sanad_synthetic_student_required",
    refused.data,
  );
  const wrong = await teacher.rpc("sanad_academic_prepare", {
    _kind: "homework_save",
    _p: { id: null, d: { ...draft, audience: "selected", students: [real] } },
    _school: fx.school,
    _year: fx.year,
  });
  check("student outside course section refused", (wrong.data as R)?.status === "failed");
  const noSelection = await teacher.rpc("sanad_academic_prepare", {
    _kind: "homework_save",
    _p: { id: null, d: { ...draft, audience: "all", students: [real] } },
    _school: fx.school,
    _year: fx.year,
  });
  const displayed = noSelection.data as R & {
    display?: Array<{ value: string }>;
  };
  check(
    "ignored student IDs cannot leak names in preview",
    !!displayed.actionId && !JSON.stringify(displayed.display).includes("سجل رفض غير اصطناعي"),
    displayed,
  );
  const selected = await prep(teacher, "homework_save", {
    id: null,
    d: { ...draft, audience: "selected", students: [st] },
  });
  check("authorized selected synthetic roster has a usable preview", !!selected);
  check(
    "direct internal procedure cannot be called",
    !!(
      await teacher.schema("private").rpc("_sanad_academic_call", {
        _kind: "homework_save",
        _p: { id: null, d: draft },
        _school: fx.school,
        _year: fx.year,
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  const finance = await owner.rpc("sanad_academic_prepare", {
    _kind: "sf_collect",
    _p: {},
    _school: fx.school,
    _year: fx.year,
  });
  check("arbitrary or financial procedure refused", (finance.data as R)?.status === "failed");
  check(
    "outcomes audited",
    must(
      await admin
        .from("sanad_audit")
        .select("id")
        .eq("org_id", fx.org)
        .eq("tool", "attendance_save.execute"),
      "audits",
    ).length >= 5,
  );
  check(
    "no Wafeq operation",
    must(await admin.from("wf_operations").select("id").in("school_id", fx.schools), "wafeq")
      .length === 0,
  );
  console.log("RESULT", pass, "passed,", fail, "failed");
} catch (error) {
  fail++;
  console.error("BOUNDARY-E2E-ERROR", error);
  console.log("RESULT", pass, "passed,", fail, "failed");
} finally {
  writeFileSync(fp, JSON.stringify(fx));
}
process.exitCode = fail ? 1 : 0;
