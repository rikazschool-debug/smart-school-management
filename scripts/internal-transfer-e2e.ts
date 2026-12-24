import "./lib/user-pool.ts";
// Internal student transfer on the authorized TEST database only. Two schools, separate principals,
// outgoing/incoming scope, receiver placement, effective-date execution and protected student identity.
import { createClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { acadRow } from "./lib/academic-fixture";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL = env["VITE_SUPABASE_URL"],
  PK = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (
  !URL?.includes("czoaudsfbinpkwqsmhrd") ||
  !PK ||
  env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd"
)
  throw Error("test DB only");
const serviceUrl = process.env["SUPABASE_URL"],
  serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!serviceUrl?.includes("czoaudsfbinpkwqsmhrd") || !serviceKey)
  throw Error("test service DB only");
const admin = createClient(serviceUrl, serviceKey, {
  auth: { persistSession: false },
});
const shim =
  (key: string) =>
  (input: RequestInfo | URL, init: RequestInit = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const tr = new TestRun(admin, "internal-transfer-e2e");
const run = Date.now(),
  password = `Transfer-${crypto.randomUUID()}`;
const fixture = "/tmp/browser/internal-transfer/fixture.json";
let org = "",
  ok = 0,
  bad = 0;
const check = (name: string, condition: boolean, evidence: unknown = "") => {
  if (condition) {
    ok++;
  } else {
    bad++;
  }
  console.log(
    condition ? "PASS" : "FAIL",
    name,
    condition ? "" : JSON.stringify(evidence).slice(0, 600),
  );
};
const must = <T>(r: { data: T; error: unknown }, what: string): T => {
  if (r.error) throw Error(`${what}: ${JSON.stringify(r.error)}`);
  return r.data;
};
type Account = { id: string; email: string; password: string };
const accounts: Record<string, Account> = {};
async function user(tag: string) {
  const email = `itx-${tag}-${run}@rikaz.test`;
  const made = must(
    (await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `اختبار النقل ${tag}` },
    })) as { data: { user: { id: string } }; error: unknown },
    "user",
  );
  tr.addUser(made.user.id);
  const c = createClient(URL!, PK!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK!) },
  });
  must(await c.auth.signInWithPassword({ email, password }), "sign in");
  accounts[tag] = { id: made.user.id, email, password };
  return { c, id: made.user.id };
}
async function cleanup() {
  await tr.deleteNotifications();
  if (org) {
    await admin.from("ad_transfers").delete().eq("org_id", org);
    await admin.from("ad_counters").delete().eq("org_id", org);
    await tr.purgeOrg(org);
  }
  for (const id of tr.users) await admin.auth.admin.deleteUser(id);
}
if (process.argv.includes("--teardown")) {
  if (!existsSync(fixture)) process.exit(0);
  const f = JSON.parse(readFileSync(fixture, "utf8")) as {
    org: string;
    schools: string[];
    users: Account[];
  };
  org = f.org;
  f.schools.forEach((s) => tr.addSchool(s));
  f.users.forEach((u) => tr.addUser(u.id));
  await cleanup();
  console.log("internal-transfer fixture removed");
  process.exit(0);
}
try {
  const owner = await user("owner"),
    pa = await user("pa"),
    pb = await user("pb"),
    guardian = await user("guardian"),
    studentAccount = await user("student"),
    outsider = await user("outsider");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `مجموعة النقل الداخلي ${run}`,
      _school_name: "مدرسة النقل أ",
    }),
    "org",
  ) as string;
  const A = must(await admin.from("schools").select("id").eq("org_id", org).single(), "A")
    .id as string;
  tr.addSchool(A);
  const B = must(
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مدرسة النقل ب",
      _code: null,
      _city: null,
      _stage_type: null,
    }),
    "B",
  ) as string;
  tr.addSchool(B);
  must(
    await admin.from("memberships").insert([
      {
        user_id: pa.id,
        org_id: org,
        school_id: A,
        role: "principal",
        is_active: true,
      },
      {
        user_id: pb.id,
        org_id: org,
        school_id: B,
        role: "principal",
        is_active: true,
      },
      {
        user_id: guardian.id,
        org_id: org,
        school_id: A,
        role: "guardian",
        is_active: true,
      },
      {
        user_id: guardian.id,
        org_id: org,
        school_id: B,
        role: "guardian",
        is_active: true,
      },
      {
        user_id: studentAccount.id,
        org_id: org,
        school_id: A,
        role: "student",
        is_active: true,
      },
      {
        user_id: studentAccount.id,
        org_id: org,
        school_id: B,
        role: "student",
        is_active: true,
      },
    ]),
    "memberships",
  );
  must(
    await admin.from("perm_overrides").insert([
      {
        org_id: org,
        user_id: pa.id,
        section: "people_family",
        action: "place",
        effect: "grant",
        scope: "branch",
        reason: "تفويض تسكين ونقل الاختبار",
        created_by: owner.id,
      },
      {
        org_id: org,
        user_id: pb.id,
        section: "people_family",
        action: "place",
        effect: "grant",
        scope: "branch",
        reason: "تفويض تسكين ونقل الاختبار",
        created_by: owner.id,
      },
    ]),
    "placement grants",
  );
  must(
    await owner.c.rpc("org_year_save", {
      _org: org,
      _old: null,
      _name: "2026/2027",
      _start: "2026-08-01",
      _end: "2027-06-30",
      _current: null,
      _terms: [
        {
          name: "الفصل الأول",
          start_date: "2026-08-01",
          end_date: "2026-12-31",
        },
      ],
    }),
    "year",
  );
  const years = must(
    await admin.from("academic_years").select("id,school_id").in("school_id", [A, B]),
    "years",
  );
  const YA = years.find((y) => y.school_id === A)!.id,
    YB = years.find((y) => y.school_id === B)!.id;
  must(await owner.c.rpc("school_year_approve", { _school: A, _year: YA }), "approve A");
  must(await owner.c.rpc("school_year_approve", { _school: B, _year: YB }), "approve B");
  const structure = async (school: string, year: string) => {
    const stage = must(
      await owner.c.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "stage",
        _name: "الابتدائية",
        _stage: null,
        _order: 0,
      }),
      "stage",
    ) as string;
    const g1 = must(
      await owner.c.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "grade",
        _name: "أول",
        _stage: stage,
        _order: 1,
      }),
      "g1",
    ) as string;
    const g2 = must(
      await owner.c.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "grade",
        _name: "ثاني",
        _stage: stage,
        _order: 2,
      }),
      "g2",
    ) as string;
    return { stage, g1, g2 };
  };
  const SA = await structure(A, YA),
    SB = await structure(B, YB);
  const section = async (
    school: string,
    year: string,
    grade: string,
    name: string,
    capacity = 30,
  ) =>
    must(
      await owner.c
        .from("sections")
        .insert(
          await acadRow(owner.c, "sections", {
            school_id: school,
            year_id: year,
            grade_id: grade,
            name,
            capacity,
          }),
        )
        .select("id")
        .single(),
      "section",
    ).id as string;
  const secA = await section(A, YA, SA.g1, "أول أ"),
    secB = await section(B, YB, SB.g2, "ثاني ب"),
    secFull = await section(B, YB, SB.g1, "أول ب", 1);
  const studentRows = must(
    await admin
      .from("students")
      .insert([
        {
          school_id: A,
          full_name: "طالب النقل الرئيسي",
          user_id: studentAccount.id,
        },
        { school_id: A, full_name: "طالب الرفض" },
        { school_id: A, full_name: "طالب الإلغاء" },
        { school_id: A, full_name: "طالب السعة" },
        { school_id: B, full_name: "طالب يملأ الشعبة" },
      ])
      .select("id,full_name"),
    "students",
  );
  const sid = (name: string) => studentRows.find((s) => s.full_name === name)!.id;
  const S1 = sid("طالب النقل الرئيسي"),
    S2 = sid("طالب الرفض"),
    S3 = sid("طالب الإلغاء"),
    S4 = sid("طالب السعة"),
    SF = sid("طالب يملأ الشعبة");
  must(
    await admin.from("enrollments").insert([
      {
        school_id: A,
        student_id: S1,
        section_id: secA,
        year_id: YA,
        status: "active",
      },
      {
        school_id: A,
        student_id: S2,
        section_id: secA,
        year_id: YA,
        status: "active",
      },
      {
        school_id: A,
        student_id: S3,
        section_id: secA,
        year_id: YA,
        status: "active",
      },
      {
        school_id: A,
        student_id: S4,
        section_id: secA,
        year_id: YA,
        status: "active",
      },
      {
        school_id: B,
        student_id: SF,
        section_id: secFull,
        year_id: YB,
        status: "active",
      },
    ]),
    "enrollments",
  );
  const guardianRow = must(
    await admin
      .from("guardians")
      .insert({ school_id: A, user_id: guardian.id, full_name: "ولي النقل" })
      .select("id")
      .single(),
    "guardian",
  ).id as string;
  must(
    await admin.from("student_guardians").insert({
      school_id: A,
      student_id: S1,
      guardian_id: guardianRow,
      relationship: "father",
      can_follow: true,
      verified: true,
    }),
    "guardian link",
  );
  if (process.argv.includes("--keep")) {
    mkdirSync("/tmp/browser/internal-transfer", { recursive: true });
    writeFileSync(
      fixture,
      JSON.stringify(
        {
          org,
          schools: [A, B],
          users: Object.values(accounts),
          creds: Object.fromEntries(Object.entries(accounts).map(([k, v]) => [k, v.email])),
          pw: password,
          A,
          B,
          YA,
          YB,
          SA,
          SB,
          secA,
          secB,
          secFull,
          S1,
          S2,
          S3,
          S4,
        },
        null,
        2,
      ),
    );
    console.log("KEEP", fixture);
    process.exit(0);
  }
  const today = (await pa.c.rpc("school_today")).data as string;
  const opts = must(
    await pa.c.rpc("ad_transfer_create_options", { _student: S1 }),
    "create options",
  ) as unknown as {
    schools: { id: string }[];
    student: { has_active_enrollment: boolean };
  };
  check(
    "1 sender sees the other group school and an active source enrollment",
    opts.schools.some((s) => s.id === B) && opts.student.has_active_enrollment,
  );
  check(
    "2 receiving principal cannot initiate from the old school",
    !!(await pb.c.rpc("ad_transfer_create_options", { _student: S1 })).error,
  );
  check(
    "3 outsider cannot initiate",
    !!(await outsider.c.rpc("ad_transfer_create_options", { _student: S1 })).error,
  );
  check(
    "4 same-school destination refused",
    !!(
      await pa.c.rpc("ad_transfer_create", {
        _student: S1,
        _to_school: A,
        _effective: today,
        _reason: "نفس المدرسة",
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  check(
    "5 past effective date refused",
    !!(
      await pa.c.rpc("ad_transfer_create", {
        _student: S1,
        _to_school: B,
        _effective: "2020-01-01",
        _reason: "تاريخ قديم",
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  check(
    "6 short reason refused",
    !!(
      await pa.c.rpc("ad_transfer_create", {
        _student: S1,
        _to_school: B,
        _effective: today,
        _reason: "س",
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  const key = crypto.randomUUID();
  const id = must(
    await pa.c.rpc("ad_transfer_create", {
      _student: S1,
      _to_school: B,
      _effective: today,
      _reason: "انتقال الأسرة",
      _key: key,
    }),
    "create",
  ) as string;
  check(
    "7 idempotent create returns the same request",
    (must(
      await pa.c.rpc("ad_transfer_create", {
        _student: S1,
        _to_school: B,
        _effective: today,
        _reason: "انتقال الأسرة",
        _key: key,
      }),
      "retry",
    ) as string) === id,
  );
  check(
    "8 second open request refused",
    !!(
      await pa.c.rpc("ad_transfer_create", {
        _student: S1,
        _to_school: B,
        _effective: today,
        _reason: "طلب آخر",
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  const outA = must(
    await pa.c.rpc("ad_transfer_list", {
      _org: org,
      _direction: "outgoing",
      _status: null,
      _q: null,
      _limit: 25,
      _offset: 0,
    }),
    "out A",
  ) as unknown as { rows: { id: string }[] };
  const inA = must(
    await pa.c.rpc("ad_transfer_list", {
      _org: org,
      _direction: "incoming",
      _status: null,
      _q: null,
      _limit: 25,
      _offset: 0,
    }),
    "in A",
  ) as unknown as { rows: unknown[] };
  const inB = must(
    await pb.c.rpc("ad_transfer_list", {
      _org: org,
      _direction: "incoming",
      _status: null,
      _q: null,
      _limit: 25,
      _offset: 0,
    }),
    "in B",
  ) as unknown as { rows: { id: string }[] };
  const outB = must(
    await pb.c.rpc("ad_transfer_list", {
      _org: org,
      _direction: "outgoing",
      _status: null,
      _q: null,
      _limit: 25,
      _offset: 0,
    }),
    "out B",
  ) as unknown as { rows: unknown[] };
  check(
    "9 request appears only in sender outgoing and receiver incoming",
    outA.rows.some((r) => r.id === id) &&
      inA.rows.length === 0 &&
      inB.rows.some((r) => r.id === id) &&
      outB.rows.length === 0,
  );
  check(
    "10 outsider direct detail refused",
    !!(await outsider.c.rpc("ad_transfer_get", { _id: id })).error,
  );
  check(
    "11 sender cannot accept",
    !!(
      await pa.c.rpc("ad_transfer_act", {
        _id: id,
        _rev: 1,
        _action: "accept",
        _p: { section: secB },
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  check(
    "12 receiver cannot cancel sender request",
    !!(
      await pb.c.rpc("ad_transfer_act", {
        _id: id,
        _rev: 1,
        _action: "cancel",
        _p: { reason: "إلغاء غير مخول" },
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  const rejectNoReason = await pb.c.rpc("ad_transfer_act", {
    _id: id,
    _rev: 1,
    _action: "reject",
    _p: {},
    _key: crypto.randomUUID(),
  });
  check("13 receiver reject requires a reason", !!rejectNoReason.error, rejectNoReason);
  check(
    "14 accept requires a valid destination section",
    !!(
      await pb.c.rpc("ad_transfer_act", {
        _id: id,
        _rev: 1,
        _action: "accept",
        _p: { section: secA },
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  check(
    "15 full destination section refused",
    !!(
      await pb.c.rpc("ad_transfer_act", {
        _id: id,
        _rev: 1,
        _action: "accept",
        _p: { section: secFull },
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  check(
    "16 stale revision refused",
    !!(
      await pb.c.rpc("ad_transfer_act", {
        _id: id,
        _rev: 99,
        _action: "accept",
        _p: { section: secB },
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  const linksBefore = must(
    await admin.from("student_guardians").select("id,guardian_id").eq("student_id", S1),
    "links before",
  );
  const acceptKey = crypto.randomUUID();
  const accepted = must(
    await pb.c.rpc("ad_transfer_act", {
      _id: id,
      _rev: 1,
      _action: "accept",
      _p: { section: secB, note: "مستوفٍ" },
      _key: acceptKey,
    }),
    "accept",
  ) as unknown as { transfer: { status: string; rev: number } };
  check("17 due acceptance completes atomically", accepted.transfer.status === "completed");
  const repeated = must(
    await pb.c.rpc("ad_transfer_act", {
      _id: id,
      _rev: 1,
      _action: "accept",
      _p: { section: secB, note: "مستوفٍ" },
      _key: acceptKey,
    }),
    "accept retry",
  ) as unknown as { transfer: { status: string } };
  check("18 accept retry is idempotent after completion", repeated.transfer.status === "completed");
  const moved = must(
    await admin.from("students").select("id,school_id,user_id,status").eq("id", S1).single(),
    "moved",
  );
  const oldEn = must(
    await admin
      .from("enrollments")
      .select("status")
      .eq("student_id", S1)
      .eq("year_id", YA)
      .single(),
    "old enrollment",
  );
  const newEn = must(
    await admin
      .from("enrollments")
      .select("id,section_id,status")
      .eq("student_id", S1)
      .eq("year_id", YB)
      .single(),
    "new enrollment",
  );
  const linksAfter = must(
    await admin.from("student_guardians").select("id,guardian_id").eq("student_id", S1),
    "links after",
  );
  check(
    "19 same student ID and login moved to the receiving school",
    moved.id === S1 &&
      moved.school_id === B &&
      moved.user_id === studentAccount.id &&
      moved.status === "active",
  );
  check(
    "20 old enrollment ended and new active enrollment uses selected section",
    oldEn.status === "ended" && newEn.status === "active" && newEn.section_id === secB,
  );
  check("21 guardian links unchanged", JSON.stringify(linksBefore) === JSON.stringify(linksAfter));
  check(
    "22 old-school principal no longer reads the student",
    (await pa.c.from("students").select("id").eq("id", S1)).data?.length === 0,
  );
  check(
    "23 receiving principal reads the same student",
    (await pb.c.from("students").select("id").eq("id", S1)).data?.length === 1,
  );
  check(
    "24 student and guardian retain access to the same file",
    (await studentAccount.c.from("students").select("id").eq("id", S1)).data?.length === 1 &&
      (await guardian.c.from("students").select("id").eq("id", S1)).data?.length === 1,
  );
  const detail = must(await pb.c.rpc("ad_transfer_get", { _id: id }), "detail") as unknown as {
    events: { action: string }[];
  };
  check(
    "25 create/accept/complete events retained",
    ["create", "accept", "complete"].every((a) => detail.events.some((e) => e.action === a)),
  );
  const tick = must(await admin.rpc("ad_transfer_tick"), "tick");
  check(
    "26 reconciliation does not duplicate a completed transfer",
    tick === 0 &&
      (await admin.from("enrollments").select("id").eq("student_id", S1).eq("status", "active"))
        .data?.length === 1,
  );
  const rejectId = must(
    await pa.c.rpc("ad_transfer_create", {
      _student: S2,
      _to_school: B,
      _effective: today,
      _reason: "اختبار الرفض",
      _key: crypto.randomUUID(),
    }),
    "reject request",
  ) as string;
  must(
    await pb.c.rpc("ad_transfer_act", {
      _id: rejectId,
      _rev: 1,
      _action: "reject",
      _p: { reason: "لا يوجد مقعد" },
      _key: crypto.randomUUID(),
    }),
    "reject",
  );
  check(
    "27 rejection keeps student in old school",
    (await admin.from("students").select("school_id").eq("id", S2).single()).data?.school_id === A,
  );
  const future = "2027-01-01";
  const cancelId = must(
    await pa.c.rpc("ad_transfer_create", {
      _student: S3,
      _to_school: B,
      _effective: future,
      _reason: "اختبار الإلغاء",
      _key: crypto.randomUUID(),
    }),
    "future request",
  ) as string;
  const futureAccepted = must(
    await pb.c.rpc("ad_transfer_act", {
      _id: cancelId,
      _rev: 1,
      _action: "accept",
      _p: { section: secB },
      _key: crypto.randomUUID(),
    }),
    "future accept",
  ) as unknown as { transfer: { status: string } };
  check(
    "28 future acceptance does not move before effective date",
    futureAccepted.transfer.status === "accepted" &&
      (await admin.from("students").select("school_id").eq("id", S3).single()).data?.school_id ===
        A,
  );
  must(
    await pa.c.rpc("ad_transfer_act", {
      _id: cancelId,
      _rev: 2,
      _action: "cancel",
      _p: { reason: "تراجع ولي الأمر" },
      _key: crypto.randomUUID(),
    }),
    "cancel",
  );
  check(
    "29 sender cancels accepted future request without moving student",
    (await admin.from("students").select("school_id").eq("id", S3).single()).data?.school_id === A,
  );
  const directRead = await pa.c.from("ad_transfers").select("id");
  const directWrite = await pa.c
    .from("ad_transfers")
    .update({ reason: "تجاوز" })
    .eq("id", id)
    .select();
  check(
    "30 request tables remain RPC-only",
    !!directRead.error || (directRead.data ?? []).length === 0,
    directRead,
  );
  check(
    "31 direct request mutation denied",
    !!directWrite.error || (directWrite.data ?? []).length === 0,
    directWrite,
  );
  await cleanup();
  console.log(`RESULT ${ok}/${ok + bad}`);
  if (bad) process.exit(1);
} catch (error) {
  console.error("JOURNEY ERROR", error);
  await cleanup();
  process.exit(1);
}
