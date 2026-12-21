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
  return { c, id: session.user.id };
}
let org = "";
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
    await admin.rpc("_test_sandbox_register", { _org: org, _label: `sanad-agent ${tracker.id}` }),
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
    await owner.c.rpc("school_year_grades_set", { _school: school, _year: year, _grades: [grade] }),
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
  must(await owner.c.rpc("sf_create_tuition", { _student: studentId, _year: year }), "tuition");
  const ctx = { userId: owner.id, schoolId: school, yearId: year, roleLabel: "مدير النظام" };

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
  ) as Array<{ collection_id: string; number?: string; snapshot?: { payer_name?: string } }>;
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
  const wafeq = must(
    await admin.from("wf_operations").select("id").eq("school_id", school),
    "wafeq operations",
  );
  check("no Wafeq operation or document was created", wafeq.length === 0, wafeq);

  if (process.env["SANAD_AI"] === "1") {
    const { runSanadAgent } = await import("../src/lib/sanad-agent.server.ts");
    const reply = await runSanadAgent(
      owner.c,
      [{ role: "user", text: `ابحث عن الطالب الذي رقمه ${studentNumber} واذكر اسمه فقط.` }],
      ctx,
    );
    check(
      "the real model invokes the scoped student-search tool",
      reply.tools.some((tool) => tool.name === "find_students" && tool.status === "completed") &&
        reply.text.includes(studentName),
      reply,
    );
  }
} catch (error) {
  failed++;
  console.error("SANAD-E2E-ERROR", error);
} finally {
  if (org) {
    const purged = await tracker.purgeOrg(org);
    console.log(
      "CLEANUP",
      purged
        ? "test organization purged"
        : "protected financial history retired; Sanad preview/audit rows removed",
    );
  }
  for (const id of tracker.users) await admin.auth.admin.deleteUser(id).catch(() => undefined);
}
console.log(`RESULT ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
