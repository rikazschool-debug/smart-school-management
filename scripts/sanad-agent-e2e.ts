import "./lib/user-pool.ts";
// Real Sanad tool + collection execution on the isolated test database. Synthetic records only; no Wafeq connection or send.
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { TestRun } from "./lib/test-run.ts";
import { runSanadTool } from "../src/lib/sanad-tools.server.ts";

const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((line) => line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i), line.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL = env.VITE_SUPABASE_URL,
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (URL !== "https://czoaudsfbinpkwqsmhrd.supabase.co" || process.env["SUPABASE_URL"] !== URL)
  throw new Error("Sanad acceptance is test-only");
const shim =
  (key: string) =>
  (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const client = () =>
  createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
const stamp = Date.now(),
  password = `Test-${crypto.randomUUID()}`;
const tracker = new TestRun(admin, "sanad-agent");
let passed = 0,
  failed = 0;
const check = (name: string, condition: boolean, evidence?: unknown) => {
  if (condition) passed++;
  else failed++;
  console.log(condition ? "PASS" : "FAIL", name, condition ? "" : JSON.stringify(evidence));
};
const must = <T>(result: { data: T; error: { message: string } | null }, label: string) => {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
};
async function makeUser(tag: string) {
  const email = `sanad-${tag}-${stamp}@rikaz.test`;
  must(
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `محاسب سند ${tag}` },
    }),
    "create user",
  );
  const c = client();
  const session = must(await c.auth.signInWithPassword({ email, password }), "sign in");
  tracker.addUser(session.user.id);
  return { c, id: session.user.id, email };
}
let org = "";
let kept = false;
if (process.argv.includes("--teardown")) {
  const fx = JSON.parse(readFileSync("/tmp/browser/sanad-academic/fixture.json", "utf8")) as {
    org: string;
    school: string;
    schools?: string[];
    users: string[];
  };
  for (const school of fx.schools ?? [fx.school]) tracker.addSchool(school);
  await tracker.purgeOrg(fx.org);
  for (const id of fx.users) await admin.auth.admin.deleteUser(id);
  console.log("SANAD_FIXTURE_RETIRED_AND_USERS_REMOVED");
  process.exit(0);
}
try {
  const owner = await makeUser("owner");
  const outsider = await makeUser("outsider");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار سند ${stamp}`,
      _school_name: "مدرسة سند الاصطناعية",
    }),
    "organization",
  );
  tracker.addSchool(
    must(await admin.from("schools").select("id").eq("org_id", org).single(), "school").id,
  );
  const school = [...tracker.schools][0]!;
  must(
    await admin.rpc("_test_sandbox_register", {
      _org: org,
      _label: `sanad-agent ${tracker.id}`,
    }),
    "register sandbox",
  );
  const year = must(
    await owner.c
      .from("academic_years")
      .insert({
        school_id: school,
        name: "1448/1449",
        start_date: "2026-08-01",
        end_date: "2027-07-31",
        is_current: true,
      })
      .select("id")
      .single(),
    "year",
  ).id;
  must(await owner.c.rpc("school_year_approve", { _school: school, _year: year }), "approve year");
  const stage = must(
    await owner.c
      .from("stages")
      .insert({ school_id: school, name: "الابتدائية" })
      .select("id")
      .single(),
    "stage",
  ).id;
  const grade = must(
    await owner.c
      .from("grades")
      .insert({ school_id: school, stage_id: stage, name: "أول" })
      .select("id")
      .single(),
    "grade",
  ).id;
  must(
    await owner.c.rpc("school_year_grades_set", {
      _school: school,
      _year: year,
      _grades: [grade],
    }),
    "offer grade",
  );
  const term = must(
    await owner.c
      .from("terms")
      .insert({
        school_id: school,
        year_id: year,
        name: "الفصل الأول",
        start_date: "2026-08-01",
        end_date: "2027-07-31",
      })
      .select("id")
      .single(),
    "term",
  ).id;
  const section = must(
    await owner.c
      .from("sections")
      .insert({
        school_id: school,
        grade_id: grade,
        year_id: year,
        term_id: term,
        name: "أ",
        capacity: 30,
      })
      .select("id")
      .single(),
    "section",
  ).id;
  const studentName = `طالب سند الاصطناعي ${stamp}`;
  const studentRow = must(
    await owner.c
      .from("students")
      .insert({
        school_id: school,
        full_name: studentName,
        student_no: String(stamp).slice(-8),
        status: "active",
        is_synthetic: true,
      })
      .select("id,student_no,csmart_no")
      .single(),
    "student",
  );
  const studentId = studentRow.id;
  const studentNumber = studentRow.csmart_no || studentRow.student_no;
  if (!studentNumber) throw new Error("test student number missing");
  must(
    await admin.from("enrollments").insert({
      school_id: school,
      student_id: studentId,
      section_id: section,
      year_id: year,
      status: "active",
    }),
    "enrollment",
  );
  must(
    await owner.c.rpc("sf_setup_save", {
      _school: school,
      _kind: "price",
      _p: {
        year_id: year,
        kind: "tuition",
        grade_id: grade,
        term1: 500,
        term2: 500,
        status: "approved",
      },
    }),
    "price",
  );
  must(
    await owner.c.rpc("sf_create_tuition", {
      _student: studentId,
      _year: year,
    }),
    "tuition",
  );
  const ctx = {
    orgId: org,
    userId: owner.id,
    schoolId: school,
    yearId: year,
    roleLabel: "مدير النظام",
  };

  const found = await runSanadTool(
    owner.c,
    "find_students",
    { query: studentNumber, schoolId: null },
    ctx,
  );
  check(
    "exact student-number search takes precedence and returns the synthetic student",
    JSON.stringify(found.output).includes(studentId) &&
      (found.output as { exactNumber?: boolean }).exactNumber === true,
    found.output,
  );
  const account = await runSanadTool(owner.c, "student_account", { studentId }, ctx);
  check(
    "account tool reads the real tuition obligation",
    JSON.stringify(account.output).includes("الرسوم الدراسية") &&
      (account.output as { openFees?: unknown[] }).openFees?.length === 1,
    account.output,
  );
  const preview = await runSanadTool(
    owner.c,
    "prepare_collection",
    {
      studentId,
      amount: 100,
      method: "cash",
      payerName: "مسدد سند الاصطناعي",
      paidAt: null,
      reference: null,
      notes: "اختبار سند الفعلي",
      outletId: null,
      methodId: null,
    },
    ctx,
  );
  check(
    "preview is durable, exact and not yet executed",
    preview.action?.executable === true &&
      preview.action.amount === 100 &&
      preview.action.payerName === "مسدد سند الاصطناعي" &&
      preview.action.allocations.length === 1 &&
      preview.action.allocations[0]?.amount === 100,
    preview.action,
  );
  const actionId = preview.action?.actionId;
  if (!actionId) throw new Error("missing preview action");
  const before = must(
    await admin.from("sf_collections").select("id").eq("student_id", studentId),
    "before collections",
  );
  check("preview alone creates no payment", before.length === 0, before);
  const first = must(
    await owner.c.rpc("sanad_collection_execute", { _action: actionId }),
    "execute",
  ) as { status: string; collectionId?: string };
  check(
    "confirmed execution creates the real collection",
    first.status === "succeeded" && !!first.collectionId,
    first,
  );
  const second = must(
    await owner.c.rpc("sanad_collection_execute", { _action: actionId }),
    "replay",
  ) as { status: string; collectionId?: string; replayed?: boolean };
  const collections = must(
    await admin
      .from("sf_collections")
      .select("id,amount,request_key,payload")
      .eq("student_id", studentId),
    "collections after replay",
  );
  check(
    "retry returns the original result without a duplicate",
    second.status === "succeeded" &&
      second.collectionId === first.collectionId &&
      second.replayed === true &&
      collections.length === 1 &&
      Number(collections[0]?.amount) === 100,
    { second, collections },
  );
  check(
    "canonical payer name survived in the immutable request payload",
    (collections[0]?.payload as { payer_name?: string })?.payer_name === "مسدد سند الاصطناعي",
    collections,
  );
  const receipts = must(
    await owner.c.rpc("sf_student_receipts", { _student: studentId }),
    "receipts",
  ) as Array<{
    collection_id: string;
    number?: string;
    snapshot?: { payer_name?: string };
  }>;
  check(
    "the real internal receipt can be read after execution",
    receipts.some((r) => r.collection_id === first.collectionId && !!r.number),
    receipts,
  );
  check(
    "receipt snapshot freezes the payer name",
    receipts.find((r) => r.collection_id === first.collectionId)?.snapshot?.payer_name ===
      "مسدد سند الاصطناعي",
    receipts,
  );
  const afterAccount = await runSanadTool(owner.c, "student_account", { studentId }, ctx);
  check(
    "account read reflects the recorded 100.00 payment",
    JSON.stringify(afterAccount.output).includes('"paid":100'),
    afterAccount.output,
  );
  const actions = must(
    await admin.from("sanad_actions").select("status,collection_id").eq("id", actionId),
    "action audit",
  );
  const audits = must(
    await admin.from("sanad_audit").select("tool,result").eq("org_id", org),
    "read audit",
  );
  check(
    "action and read/write audits are persisted",
    actions[0]?.status === "succeeded" &&
      actions[0]?.collection_id === first.collectionId &&
      audits.some((a) => a.tool === "collection.execute" && a.result === "completed") &&
      audits.some((a) => a.tool === "find_students"),
    { actions, audits },
  );
  const realStudent = must(
    await owner.c
      .from("students")
      .insert({
        school_id: school,
        full_name: `طالب حقيقي للحماية ${stamp}`,
        status: "active",
        is_synthetic: false,
      })
      .select("id")
      .single(),
    "real guard student",
  ).id;
  must(
    await admin.from("enrollments").insert({
      school_id: school,
      student_id: realStudent,
      section_id: section,
      year_id: year,
      status: "active",
    }),
    "real guard enrollment",
  );
  const realPreview = await runSanadTool(
    owner.c,
    "prepare_collection",
    {
      studentId: realStudent,
      amount: 50,
      method: "cash",
      payerName: "مسدد معاينة فقط",
      paidAt: null,
      reference: null,
      notes: null,
      outletId: null,
      methodId: null,
    },
    ctx,
  );
  const realActions = must(
    await admin.from("sanad_actions").select("id").eq("student_id", realStudent),
    "real student actions",
  );
  check(
    "non-synthetic student receives preview only and no executable action",
    realPreview.action?.executable === false &&
      realPreview.action.actionId === null &&
      realActions.length === 0,
    { preview: realPreview.action, realActions },
  );
  const denied = await runSanadTool(
    outsider.c,
    "prepare_collection",
    { studentId, amount: 10, method: "cash", payerName: "خارج النطاق" },
    { ...ctx, userId: outsider.id },
  ).catch((error) => error);
  check(
    "outsider cannot prepare or execute another organization's payment",
    denied instanceof Error &&
      !(
        await admin
          .from("sanad_actions")
          .select("id")
          .eq("student_id", studentId)
          .eq("actor", outsider.id)
      ).data?.length,
    denied,
  );

  // Same-school academic action, persisted preview, idempotency and safe rejection.
  const target = must(
    await owner.c
      .from("sections")
      .insert({
        school_id: school,
        grade_id: grade,
        year_id: year,
        term_id: term,
        name: "ب",
        capacity: 1,
      })
      .select("id")
      .single(),
    "target section",
  ).id;
  const sectionRead = await runSanadTool(owner.c, "school_sections", {}, ctx);
  check(
    "section tool reads both actual offered sections",
    (sectionRead.output as { count: number }).count === 2,
    sectionRead.output,
  );
  const placeRead = await runSanadTool(owner.c, "student_placement", { studentId }, ctx);
  check(
    "placement read reflects the existing enrollment",
    JSON.stringify(placeRead.output).includes(section),
    placeRead.output,
  );
  const placed = await runSanadTool(
    owner.c,
    "prepare_placement",
    { studentId, sectionId: target },
    ctx,
  );
  const placement = placed.action;
  if (!placement || !("kind" in placement)) throw new Error("placement preview missing");
  check(
    "placement preview does not change enrollment",
    must(
      await admin
        .from("enrollments")
        .select("section_id")
        .eq("student_id", studentId)
        .eq("status", "active")
        .single(),
      "prior enrollment",
    ).section_id === section,
  );
  const executed = must(
    await owner.c.rpc("sanad_placement_execute", {
      _action: placement.actionId,
    }),
    "execute placement",
  ) as { status: string; enrollmentId: string };
  check(
    "confirmed placement executes through canonical RPC and appears in Rikaz",
    executed.status === "succeeded" &&
      must(
        await owner.c
          .from("enrollments")
          .select("section_id")
          .eq("id", executed.enrollmentId)
          .single(),
        "new enrollment",
      ).section_id === target,
    executed,
  );
  const replay = must(
    await owner.c.rpc("sanad_placement_execute", {
      _action: placement.actionId,
    }),
    "replay placement",
  ) as { enrollmentId: string; replayed: boolean };
  check(
    "placement retry returns original enrollment with no duplicate",
    replay.replayed &&
      replay.enrollmentId === executed.enrollmentId &&
      must(
        await admin
          .from("enrollments")
          .select("id")
          .eq("student_id", studentId)
          .eq("status", "active"),
        "active count",
      ).length === 1,
    replay,
  );
  check(
    "another actor cannot execute the placement preview",
    !!(
      await outsider.c.rpc("sanad_placement_execute", {
        _action: placement.actionId,
      })
    ).error,
  );
  const stale = must(
    await owner.c.rpc("sanad_placement_prepare", {
      _student: studentId,
      _section: section,
      _school: school,
      _year: year,
    }),
    "stale preview",
  ) as { actionId: string };
  must(
    await owner.c.rpc("student_place", {
      _student: studentId,
      _section: section,
    }),
    "change after preview",
  );
  const staleResult = must(
    await owner.c.rpc("sanad_placement_execute", { _action: stale.actionId }),
    "stale execution",
  ) as { status: string; code: string };
  check(
    "changed enrollment invalidates preview without undoing newer placement",
    staleResult.status === "failed" &&
      staleResult.code === "preview_stale" &&
      must(
        await admin
          .from("enrollments")
          .select("section_id")
          .eq("student_id", studentId)
          .eq("status", "active")
          .single(),
        "stale state",
      ).section_id === section,
    staleResult,
  );
  const fullPreview = must(
    await owner.c.rpc("sanad_placement_prepare", {
      _student: studentId,
      _section: target,
      _school: school,
      _year: year,
    }),
    "capacity preview",
  ) as { actionId: string };
  const blocker = must(
    await owner.c
      .from("students")
      .insert({
        school_id: school,
        full_name: `طالب سعة اصطناعي ${stamp}`,
        is_synthetic: true,
        status: "active",
      })
      .select("id")
      .single(),
    "capacity student",
  ).id;
  must(
    await owner.c.rpc("student_place", { _student: blocker, _section: target }),
    "fill capacity",
  );
  const fullResult = must(
    await owner.c.rpc("sanad_placement_execute", {
      _action: fullPreview.actionId,
    }),
    "capacity refusal",
  ) as { status: string };
  check(
    "capacity failure rolls back and preserves prior active enrollment",
    fullResult.status === "failed" &&
      must(
        await admin
          .from("enrollments")
          .select("section_id")
          .eq("student_id", studentId)
          .eq("status", "active")
          .single(),
        "capacity state",
      ).section_id === section,
    fullResult,
  );
  const noYear = await runSanadTool(owner.c, "school_sections", {}, { ...ctx, yearId: null }).catch(
    (error) => error,
  );
  check("academic reads never silently select a year", noYear instanceof Error, noYear);
  const mismatch = await runSanadTool(
    owner.c,
    "find_students",
    { query: studentNumber, schoolId: crypto.randomUUID() },
    ctx,
  ).catch((error) => error);
  check("tools reject a school override even for the owner", mismatch instanceof Error, mismatch);
  const expired = must(
    await owner.c.rpc("sanad_placement_prepare", {
      _student: studentId,
      _section: section,
      _school: school,
      _year: year,
    }),
    "expired preview",
  ) as { actionId: string };
  must(
    await admin
      .from("sanad_placements")
      .update({ expires_at: "2000-01-01T00:00:00Z" })
      .eq("id", expired.actionId),
    "expire preview",
  );
  const expiredResult = must(
    await owner.c.rpc("sanad_placement_execute", { _action: expired.actionId }),
    "expired refusal",
  ) as { status: string; code: string };
  check(
    "expired preview refuses execution",
    expiredResult.status === "failed" && expiredResult.code === "preview_expired",
    expiredResult,
  );
  const unavailablePreview = must(
    await owner.c.rpc("sanad_placement_prepare", {
      _student: studentId,
      _section: section,
      _school: school,
      _year: year,
    }),
    "availability preview",
  ) as { actionId: string };
  must(
    await owner.c.from("academic_years").update({ available: false }).eq("id", year),
    "hide test year",
  );
  const unavailableResult = await owner.c.rpc("sanad_placement_execute", {
    _action: unavailablePreview.actionId,
  });
  must(
    await owner.c.from("academic_years").update({ available: true }).eq("id", year),
    "restore test year",
  );
  check("year availability is rechecked after preview", !!unavailableResult.error);
  const branchB = must(
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "فرع سند الثاني",
      _code: null,
      _city: null,
      _stage_type: null,
    }),
    "second branch",
  ) as string;
  tracker.addSchool(branchB);
  const branchStudent = must(
    await owner.c
      .from("students")
      .insert({
        school_id: branchB,
        full_name: `طالب فرع ب اصطناعي ${stamp}`,
        is_synthetic: true,
        status: "active",
      })
      .select("id,csmart_no,student_no")
      .single(),
    "branch student",
  );
  const wrongBranch = await runSanadTool(
    owner.c,
    "student_account",
    { studentId: branchStudent.id },
    ctx,
  ).catch((error) => error);
  check(
    "owner cannot leak another branch through the active school's account tool",
    wrongBranch instanceof Error,
    wrongBranch,
  );
  check(
    "cross-branch placement is refused by the SQL guard",
    !!(
      await owner.c.rpc("sanad_placement_prepare", {
        _student: branchStudent.id,
        _section: section,
        _school: school,
        _year: year,
      })
    ).error,
  );
  const branchSearch = await runSanadTool(
    owner.c,
    "find_students",
    { query: branchStudent.csmart_no || branchStudent.student_no },
    ctx,
  );
  check(
    "active branch search excludes an authorized other-branch student",
    (branchSearch.output as { count: number }).count === 0,
    branchSearch.output,
  );
  for (const tag of [
    "principal",
    "vice_principal",
    "teacher",
    "counselor",
    "guardian",
    "student",
    "accountant",
  ] as const) {
    const u = await makeUser(tag);
    must(
      await admin.from("memberships").insert({
        user_id: u.id,
        org_id: org,
        school_id: school,
        role: tag === "accountant" ? "teacher" : tag,
      }),
      `membership ${tag}`,
    );
    if (tag === "guardian") {
      const g = must(
        await admin
          .from("guardians")
          .insert({
            school_id: school,
            full_name: "ولي سند الاصطناعي",
            user_id: u.id,
          })
          .select("id")
          .single(),
        "guardian",
      ).id;
      must(
        await admin.from("student_guardians").insert({
          school_id: school,
          student_id: realStudent,
          guardian_id: g,
          relationship: "father",
          verified: true,
          can_follow: true,
        }),
        "guardian link",
      );
      const own = await runSanadTool(
        u.c,
        "student_account",
        { studentId: realStudent },
        { ...ctx, userId: u.id },
      );
      check(
        "linked guardian can read only the child's real authorized account",
        JSON.stringify(own.output).includes(realStudent),
        own.output,
      );
      const otherFamily = must(
        await owner.c
          .from("students")
          .insert({
            school_id: school,
            full_name: `طالب أسرة أخرى اصطناعي ${stamp}`,
            is_synthetic: false,
            status: "active",
          })
          .select("id")
          .single(),
        "other family student",
      ).id;
      const other = await runSanadTool(
        u.c,
        "student_account",
        { studentId: otherFamily },
        { ...ctx, userId: u.id },
      ).catch((error) => error);
      check(
        "guardian cannot read another family's child in the same school",
        other instanceof Error,
        other,
      );
    }
    if (tag === "accountant")
      must(
        await owner.c.rpc("perm_apply", {
          _org: org,
          _user: u.id,
          _changes: {
            overrides: ["view", "collect"].map((action) => ({
              section: "student_finance",
              action,
              effect: "grant",
              scope: "branch",
            })),
          },
          _reason: "اختبار سند الاصطناعي",
        }),
        "accountant grants",
      );
    const r = await u.c.rpc("sanad_placement_prepare", {
      _student: studentId,
      _section: section,
      _school: school,
      _year: year,
    });
    check(
      `${tag} retains existing placement authority without new defaults`,
      tag === "vice_principal" ? !r.error : !!r.error,
      r.error?.message ?? r.data,
    );
    check(
      `${tag} cannot execute owner's preview`,
      !!(
        await u.c.rpc("sanad_placement_execute", {
          _action: placement.actionId,
        })
      ).error,
    );
    if (tag === "principal") {
      must(
        await owner.c.rpc("perm_apply", {
          _org: org,
          _user: u.id,
          _changes: {
            overrides: [
              {
                section: "people_family",
                action: "place",
                effect: "grant",
                scope: "branch",
              },
            ],
          },
          _reason: "تفويض اختبار التسكين",
        }),
        "placement grant",
      );
      const delegated = must(
        await u.c.rpc("sanad_placement_prepare", {
          _student: studentId,
          _section: section,
          _school: school,
          _year: year,
        }),
        "delegated preview",
      ) as { actionId: string };
      must(
        await owner.c.rpc("perm_apply", {
          _org: org,
          _user: u.id,
          _changes: {
            overrides: [
              {
                section: "people_family",
                action: "place",
                effect: "deny",
                scope: "branch",
              },
            ],
          },
          _reason: "سحب تفويض اختبار التسكين",
        }),
        "placement revoke",
      );
      check(
        "permission revocation after preview blocks confirmation",
        !!(
          await u.c.rpc("sanad_placement_execute", {
            _action: delegated.actionId,
          })
        ).error,
      );
    }
  }
  const reads = await Promise.all(
    ["student_attendance", "student_homework", "student_schedule"].map((name) =>
      runSanadTool(owner.c, name, { studentId }, ctx),
    ),
  );
  check(
    "actual attendance homework and published schedule read paths complete",
    reads.every((r) => r.view.status === "completed"),
    reads.map((r) => r.output),
  );
  check(
    "placement outcomes are audited",
    must(
      await admin
        .from("sanad_audit")
        .select("id")
        .eq("school_id", school)
        .eq("tool", "placement.execute"),
      "placement audits",
    ).length >= 4,
  );
  const wafeq = must(
    await admin.from("wf_operations").select("id").eq("school_id", school),
    "wafeq operations",
  );
  check("no Wafeq operation or document was created", wafeq.length === 0, wafeq);

  if (process.env["SANAD_AI"] === "1") {
    const { runSanadAgent } = await import("../src/lib/sanad-agent.server.ts");
    const reply = await runSanadAgent(
      owner.c,
      [
        {
          role: "user",
          text: `ابحث عن الطالب الذي رقمه ${studentNumber} واذكر اسمه فقط.`,
        },
      ],
      ctx,
    );
    check(
      "the real model invokes the scoped student-search tool",
      reply.tools.some((tool) => tool.name === "find_students" && tool.status === "completed") &&
        reply.text.includes(studentName),
      reply,
    );
  }
  if (process.argv.includes("--keep") && failed === 0) {
    const browserSection = must(
      await owner.c
        .from("sections")
        .insert({
          school_id: school,
          grade_id: grade,
          year_id: year,
          term_id: term,
          name: "ج-سند",
          capacity: 30,
        })
        .select("id")
        .single(),
      "browser section",
    ).id;
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync("/tmp/browser/sanad-academic", { recursive: true });
    writeFileSync(
      "/tmp/browser/sanad-academic/fixture.json",
      JSON.stringify({
        org,
        school,
        schools: [...tracker.schools],
        year,
        studentId,
        studentNumber,
        studentName,
        browserSection,
        users: [...tracker.users],
        owner: { id: owner.id, email: owner.email, password },
      }),
    );
    kept = true;
    console.log("ISOLATED_FIXTURE_READY_FOR_BROWSER");
  }
} catch (error) {
  failed++;
  console.error("SANAD-E2E-ERROR", error);
} finally {
  if (org && !kept) {
    const purged = await tracker.purgeOrg(org);
    console.log(
      "CLEANUP",
      purged
        ? "test organization purged"
        : "protected financial history retired; Sanad preview/audit rows removed",
    );
  }
  if (!kept)
    for (const id of tracker.users) await admin.auth.admin.deleteUser(id).catch(() => undefined);
}
console.log(`RESULT ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
