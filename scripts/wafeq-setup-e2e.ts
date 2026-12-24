import "./lib/user-pool";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";
import { buildSourcePreview } from "../src/lib/wafeq/financial";
import { PRIVATE_EDUCATION_CITIZEN_REASON, TAX_SCHEMA_VERSION } from "../src/lib/wafeq/tax";

const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const pub = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!;
const dir = "/tmp/browser/wafeq-setup";
mkdirSync(dir, { recursive: true });
const fixturePath = `${dir}/fixture.json`;
let passed = 0,
  failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(detail));
  if (ok) {
    passed++;
  } else {
    failed++;
  }
}
async function must<T>(promise: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const result = await promise;
  if (result.error) throw new Error(JSON.stringify(result.error));
  return result.data;
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const financeFingerprint = () =>
  execSync("bun scripts/fin-sha-fingerprints.ts live", { encoding: "utf8" });
type Actor = {
  id: string;
  email: string;
  client: SupabaseClient;
  session: unknown;
};
async function user(run: TestRun, prefix: string): Promise<Actor> {
  const email = `${prefix}-${crypto.randomUUID()}@rikaz.test`,
    password = `Ws-${crypto.randomUUID()}`;
  const created = await must(admin.auth.admin.createUser({ email, password, email_confirm: true }));
  if (!created.user) throw new Error("user");
  run.addUser(created.user.id);
  const client = createClient(url!, pub, { auth: { persistSession: false } });
  const signed = await must(client.auth.signInWithPassword({ email, password }));
  return { id: created.user.id, email, client, session: signed.session };
}
async function realReferenceState() {
  const connections = await must(
    admin
      .from("wf_connections")
      .select("id,status,revision,updated_at,wafeq_organization_id")
      .eq("status", "connected")
      .ilike("wafeq_organization_id", "org_%"),
  );
  const connection = connections[0];
  if (!connection)
    throw new Error("No actual imported Wafeq connection on the authorized test database");
  const references = await must(
    admin
      .from("wf_reference")
      .select("resource,external_id,payload,synced_at")
      .eq("connection_id", connection.id)
      .order("resource")
      .order("external_id"),
  );
  return { connection, references, hash: hash({ connections, references }) };
}
async function cleanup(fixture: unknown) {
  const run = new TestRun(admin, "wafeq-setup-cleanup");
  run.addSchool(fixture.school);
  for (const id of fixture.users) run.addUser(id);
  const connections = await must(
    admin.from("wf_connections").select("id,created_by,status").eq("org_id", fixture.org),
  );
  for (const connection of connections)
    if (connection.status !== "archived")
      await admin.rpc("_wf_clear_credentials", {
        _actor: connection.created_by,
        _connection: connection.id,
      });
  await run.deleteNotifications();
  await run.purgeOrg(fixture.org);
  for (const id of fixture.users) {
    const result = await admin.auth.admin.deleteUser(id);
    if (result.error) await admin.auth.admin.updateUserById(id, { ban_duration: "87600h" });
  }
}

if (process.argv.includes("--recover")) {
  const orgs = await must(
    admin.from("organizations").select("id").eq("name", "اختبار إعداد تعيينات وافق"),
  );
  const authUsers = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  const users = (authUsers.data?.users ?? [])
    .filter((user) => user.email?.startsWith("wf-setup-"))
    .map((user) => user.id);
  for (const org of orgs) {
    const run = new TestRun(admin, "wafeq-setup-recovery");
    const schools = await must(admin.from("schools").select("id").eq("org_id", org.id));
    for (const school of schools) run.addSchool(school.id);
    for (const id of users) run.addUser(id);
    await run.deleteNotifications();
    await run.purgeOrg(org.id);
  }
  for (const id of users) {
    const result = await admin.auth.admin.deleteUser(id);
    if (result.error) await admin.auth.admin.updateUserById(id, { ban_duration: "87600h" });
  }
  console.log("RECOVERY_COMPLETE", orgs.length);
} else if (process.argv.includes("--teardown")) {
  const before = readFileSync(`${dir}/finance-before.txt`, "utf8");
  const realHash = readFileSync(`${dir}/real-before.txt`, "utf8");
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  await cleanup(fixture);
  check(
    "original financial fingerprints unchanged after browser fixture cleanup",
    execSync(`bun scripts/fin-sha-fingerprints.ts live-excluding ${fixture.org}`, {
      encoding: "utf8",
    }) === before,
  );
  check(
    "actual connection and references unchanged after browser cleanup",
    (await realReferenceState()).hash === realHash,
  );
  console.log("TEARDOWN_COMPLETE");
  if (failed) process.exitCode = 1;
} else {
  const realBefore = await realReferenceState();
  const financeBefore = financeFingerprint();
  const run = new TestRun(admin, "wafeq-setup");
  let fixture = null;
  try {
    const owner = await user(run, "wf-setup-owner"),
      viewer = await user(run, "wf-setup-viewer"),
      outsider = await user(run, "wf-setup-outsider");
    const org = (await must(
      owner.client.rpc("create_organization", {
        _org_name: "اختبار إعداد تعيينات وافق",
        _school_name: "مدرسة إعداد وافق",
      }),
    )) as string;
    const school = (await must(admin.from("schools").select("id").eq("org_id", org).single())).id;
    run.addSchool(school);
    fixture = {
      org,
      school,
      users: [owner.id, viewer.id, outsider.id],
      ownerEmail: owner.email,
      ownerSession: owner.session,
    };
    writeFileSync(fixturePath, JSON.stringify(fixture));
    await must(
      admin.from("memberships").insert({
        org_id: org,
        school_id: school,
        user_id: viewer.id,
        role: "teacher",
        is_active: true,
      }),
    );
    await must(
      admin.from("perm_overrides").insert({
        org_id: org,
        user_id: viewer.id,
        section: "wafeq",
        action: "view",
        effect: "grant",
        scope: "branch",
        reason: "قراءة إعداد وافق",
        created_by: owner.id,
      }),
    );

    const year = (
      await must(
        owner.client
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
      )
    ).id;
    const stage = (
      await must(
        owner.client
          .from("stages")
          .insert({ school_id: school, name: "الابتدائية" })
          .select("id")
          .single(),
      )
    ).id;
    const grade = (
      await must(
        owner.client
          .from("grades")
          .insert({ school_id: school, stage_id: stage, name: "أول" })
          .select("id")
          .single(),
      )
    ).id;
    await must(
      owner.client.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "stage",
        _name: "الابتدائية",
        _stage: null,
        _order: 0,
      }),
    );
    await must(
      owner.client.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "grade",
        _name: "أول",
        _stage: stage,
        _order: 1,
      }),
    );
    const term = (
      await must(
        owner.client
          .from("terms")
          .insert({
            school_id: school,
            year_id: year,
            name: "الفصل الدراسي الأول",
            start_date: "2026-08-01",
            end_date: "2027-01-15",
          })
          .select("id")
          .single(),
      )
    ).id;
    const section = (
      await must(
        owner.client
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
      )
    ).id;
    const student = (
      await must(
        owner.client
          .from("students")
          .insert({
            school_id: school,
            full_name: "طالب إعداد وافق",
            national_id: `1${String(Date.now()).slice(-9)}`,
            status: "active",
          })
          .select("id,national_id")
          .single(),
      )
    ).id;
    await must(
      admin.from("enrollments").insert({
        school_id: school,
        student_id: student,
        section_id: section,
        year_id: year,
        status: "active",
      }),
    );
    const guardian = (
      await must(
        admin
          .from("guardians")
          .insert({ school_id: school, full_name: "ولي إعداد وافق" })
          .select("id")
          .single(),
      )
    ).id;
    await must(
      admin.from("student_guardians").insert({
        school_id: school,
        student_id: student,
        guardian_id: guardian,
        relationship: "father",
        verified: true,
        can_follow: true,
      }),
    );
    const savePrice = (payload: Record<string, unknown>) =>
      must(
        owner.client.rpc("sf_setup_save", {
          _school: school,
          _kind: "price",
          _p: payload,
        }),
      );
    const tuition = await savePrice({
      year_id: year,
      kind: "tuition",
      grade_id: grade,
      term1: 1000,
      term2: 1000,
      status: "approved",
    });
    await savePrice({
      year_id: year,
      kind: "transport",
      transport_type: "round_trip",
      term1: 500,
      term2: 500,
      status: "approved",
    });
    check("01 actual tuition and transport sources configured", !!tuition);
    await must(owner.client.rpc("sf_create_tuition", { _student: student, _year: year }));
    const studentFinance = await must(
      owner.client.rpc("sf_get", { _student: student, _year: year }),
    );
    const obligation = studentFinance.obligations.find((row) => row.kind === "tuition");
    await must(
      owner.client.rpc("sf_collect", {
        _student: student,
        _request_key: crypto.randomUUID(),
        _p: {
          method: "cash",
          paid_at: "2026-12-14",
          allocations: [{ obligation_id: obligation.id, amount: 100 }],
        },
      }),
    );
    await must(admin.from("pc_categories").insert({ org_id: org, name: "مصروفات إعداد وافق" }));
    const discount = (
      await must(
        admin
          .from("sf_discounts")
          .insert({
            org_id: org,
            year_key: "1448/1449",
            name: "خصم إعداد وافق",
            value_type: "percent",
            value: 10,
            starts: "2026-08-01",
            ends: "2027-07-31",
            kind: "tuition",
            school_ids: [school],
            active: true,
            created_by: owner.id,
          })
          .select("id")
          .single(),
      )
    ).id;
    check(
      "02 actual collection, obligation, customer and discount sources exist",
      !!obligation && !!discount,
    );

    const connection = (await must(
      admin.rpc("_wf_connection_save", {
        _actor: owner.id,
        _org: org,
        _id: null,
        _p: {
          name: "اتصال إعداد معزول",
          environment: "demo",
          auth_method: "api_key",
        },
        _api_key: "synthetic-setup-only",
      }),
    )) as string;
    fixture.connection = connection;
    await must(
      admin.rpc("_wf_record_test", {
        _actor: owner.id,
        _connection: connection,
        _revision: 1,
        _ok: true,
        _state: "connected",
        _error: null,
        _organization: {
          id: `synthetic-setup-${org}`,
          name: "منشأة إعداد اختبارية",
        },
      }),
    );
    const copied = realBefore.references
      .filter(
        (row) =>
          row.resource === "branches" ||
          (row.resource === "accounts" &&
            ["REVENUE", "EXPENSE"].includes(String(row.payload.classification)) &&
            row.payload.is_posting === true) ||
          row.resource === "payment_accounts" ||
          (row.resource === "tax_rates" &&
            ["SALES", "PURCHASES"].includes(String(row.payload.tax_type))),
      )
      .map((row) => ({
        connection_id: connection,
        resource: row.resource,
        external_id: row.external_id,
        payload: row.payload,
      }));
    await must(admin.from("wf_reference").insert(copied));
    const refs = await must(
      admin
        .from("wf_reference")
        .select("resource,external_id,payload")
        .eq("connection_id", connection),
    );
    const pick = (resource: string, predicate: (payload: unknown) => boolean = () => true) =>
      refs.find((row) => row.resource === resource && predicate(row.payload))!;
    const branch = pick("branches"),
      revenue = pick("accounts", (payload) => payload.classification === "REVENUE"),
      expense = pick("accounts", (payload) => payload.classification === "EXPENSE"),
      payment = pick("payment_accounts"),
      salesTax = pick(
        "tax_rates",
        (payload) => payload.tax_type === "SALES" && Number(payload.rate) > 0,
      ),
      citizenTax = pick("tax_rates", (payload) => payload.name === "Zero-Rated Domestic Sales"),
      purchaseTax = pick("tax_rates", (payload) => payload.tax_type === "PURCHASES");
    check(
      "03 actual imported branches/accounts/payment/taxes copied without external calls",
      [branch, revenue, expense, payment, salesTax, citizenTax, purchaseTax].every(Boolean),
    );

    const catalog = async (actor: string, kind: string, selectedYear: string | null = year) =>
      must(
        admin.rpc("_wf_setup_sources", {
          _actor: actor,
          _org: org,
          _connection: connection,
          _kind: kind,
          _school: school,
          _year: selectedYear,
        }),
      );
    const revenueCatalog = await catalog(owner.id, "revenue"),
      paymentCatalog = await catalog(owner.id, "payment", null),
      expenseCatalog = await catalog(owner.id, "expense", null),
      customerCatalog = await catalog(owner.id, "customer", null),
      discountCatalog = await catalog(owner.id, "discount"),
      obligationCatalog = await catalog(owner.id, "obligation");
    check(
      "04 fee catalog returns actual tuition and transport with academic year",
      ["revenue.tuition", "revenue.transport"].every((key) =>
        revenueCatalog.items.some((item) => item.key === key),
      ) && revenueCatalog.years[0].id === year,
    );
    check(
      "05 payment catalog derives the actual recorded cash method",
      paymentCatalog.items.some((item) => item.key === "payment.cash"),
    );
    check(
      "06 expense catalog uses real procurement categories",
      expenseCatalog.items.length > 0 && expenseCatalog.items.every((item) => item.label),
    );
    check(
      "07 customer catalog includes actual student and verified guardian",
      [student, guardian].every((id) => customerCatalog.items.some((item) => item.id === id)),
    );
    check(
      "08 discount and obligation catalogs use the configured records",
      discountCatalog.items.some((item) => item.id === discount) &&
        obligationCatalog.items.some((item) => item.id === obligation.id),
    );
    check(
      "09 a year outside the school is refused",
      !!(
        await admin.rpc("_wf_setup_sources", {
          _actor: owner.id,
          _org: org,
          _connection: connection,
          _kind: "revenue",
          _school: school,
          _year: crypto.randomUUID(),
        })
      ).error,
    );
    check(
      "10 delegated viewer reads only authorized source catalog",
      (await catalog(viewer.id, "revenue")).items.length === 2,
    );
    check(
      "11 outsider cannot read source catalog",
      !!(
        await admin.rpc("_wf_setup_sources", {
          _actor: outsider.id,
          _org: org,
          _connection: connection,
          _kind: "revenue",
          _school: school,
          _year: year,
        })
      ).error,
    );

    const saveMapping = (id: string | null, payload: Record<string, unknown>) =>
      owner.client.rpc("wf_mapping_save", {
        _org: org,
        _id: id,
        _p: { connection_id: connection, school_id: school, ...payload },
      });
    const invalidCitizen = await saveMapping(null, {
      category: "revenue",
      key: "revenue.tuition",
      year_id: year,
      value: {
        account_id: revenue.external_id,
        tax_rate_id: salesTax.external_id,
        citizen_tax_rate_id: salesTax.external_id,
        citizen_exemption_reason: PRIVATE_EDUCATION_CITIZEN_REASON,
        tax_schema_version: TAX_SCHEMA_VERSION,
      },
      approved: true,
    });
    check(
      "11A ordinary sales tax cannot be misused for state-borne education",
      !!invalidCitizen.error,
    );
    const revenueMapping = await saveMapping(null, {
      category: "revenue",
      key: "revenue.tuition",
      year_id: year,
      value: {
        account_id: revenue.external_id,
        tax_rate_id: salesTax.external_id,
        citizen_tax_rate_id: citizenTax.external_id,
        citizen_exemption_reason: PRIVATE_EDUCATION_CITIZEN_REASON,
        tax_schema_version: TAX_SCHEMA_VERSION,
      },
      approved: true,
    });
    check(
      "12 actual fee source saves with compatible real account and tax",
      !revenueMapping.error,
      revenueMapping.error,
    );
    const mappingId = revenueMapping.data as string;
    const saved = await must(
      admin.from("wf_mappings").select("source_label,approved").eq("id", mappingId).single(),
    );
    check(
      "13 server derives the Arabic source label and explicit approval",
      saved.source_label === "الرسوم الدراسية" && saved.approved,
    );
    check(
      "14 duplicate overlapping mapping refused",
      !!(
        await saveMapping(null, {
          category: "revenue",
          key: "revenue.tuition",
          year_id: year,
          value: { account_id: revenue.external_id },
          approved: true,
        })
      ).error,
    );
    check(
      "15 accounting-incompatible expense account refused for revenue",
      !!(
        await saveMapping(null, {
          category: "revenue",
          key: "revenue.transport",
          year_id: year,
          value: { account_id: expense.external_id },
          approved: true,
        })
      ).error,
    );
    check(
      "16 purchase tax refused for a sales mapping",
      !!(
        await saveMapping(null, {
          category: "revenue",
          key: "revenue.transport",
          year_id: year,
          value: {
            account_id: revenue.external_id,
            tax_rate_id: purchaseTax.external_id,
          },
          approved: true,
        })
      ).error,
    );
    check(
      "17 unknown raw source UUID refused",
      !!(
        await saveMapping(null, {
          category: "revenue",
          key: `customer.${crypto.randomUUID()}`,
          value: { contact_id: "missing" },
          approved: false,
        })
      ).error,
    );
    check(
      "18 viewer cannot save even a policy mapping",
      !!(
        await viewer.client.rpc("wf_mapping_save", {
          _org: org,
          _id: null,
          _p: {
            connection_id: connection,
            category: "policy",
            key: "D01",
            value: { organization_model: "single" },
          },
        })
      ).error,
    );
    const expenseMapping = await saveMapping(null, {
      category: "expense",
      key: "expense.default",
      value: {
        account_id: expense.external_id,
        tax_rate_id: purchaseTax.external_id,
      },
      approved: true,
    });
    const paymentMapping = await saveMapping(null, {
      category: "payment",
      key: "payment.cash",
      value: { account_id: payment.external_id },
      approved: true,
    });
    check(
      "19 actual expense and payment references save independently",
      !expenseMapping.error && !paymentMapping.error,
      { expense: expenseMapping.error, payment: paymentMapping.error },
    );

    const link = (await must(
      owner.client.rpc("wf_school_link_save", {
        _org: org,
        _id: null,
        _p: {
          connection_id: connection,
          school_id: school,
          branch_id: branch.external_id,
          approved: true,
        },
      }),
    )) as string;
    fixture.link = link;
    check("20 school links to an actual imported branch by selection value", !!link);
    check(
      "21 conflicting active school link refused",
      !!(
        await owner.client.rpc("wf_school_link_save", {
          _org: org,
          _id: null,
          _p: {
            connection_id: connection,
            school_id: school,
            branch_id: branch.external_id,
          },
        })
      ).error,
    );
    const snapshot = async () =>
      await must(
        admin.rpc("_wf_snapshot", {
          _connection: connection,
          src: { school_id: school, date: "2026-12-14" },
        }),
      );
    check(
      "22 school link requires an official branch",
      !!(
        await owner.client.rpc("wf_school_link_save", {
          _org: org,
          _id: null,
          _p: { connection_id: connection, school_id: school, branch_id: null },
        })
      ).error,
    );
    const initialSnapshot = await snapshot();
    check(
      "23 snapshot contains the saved mapping and school link",
      initialSnapshot.mappings.some((row) => row.id === mappingId) &&
        initialSnapshot.school_link.id === link,
    );
    const identity = await owner.client.rpc("wf_tax_identity_set", {
      _org: org,
      _connection: connection,
      _student: student,
      _citizenship: "saudi",
      _reason: "مراجعة هوية الطالب الاصطناعية للاختبار",
    });
    check(
      "23A owner verifies citizen identity without projecting the national ID",
      !identity.error,
      identity.error,
    );
    const directIdentity = await admin
      .from("students")
      .update({
        education_tax_citizenship: "non_saudi",
        education_tax_verified_by: null,
        education_tax_verified_at: null,
      })
      .eq("id", student);
    check(
      "23A1 direct student edits cannot bypass the owner tax-verification RPC",
      !!directIdentity.error,
      directIdentity.error,
    );
    const projected = await must(
      owner.client.rpc("wf_preview_source", {
        _org: org,
        _connection: connection,
        _type: "sf_obligations",
        _id: obligation.id,
      }),
    );
    check(
      "23B source contains verification facts but never the national ID",
      projected.source.tax_identity_verified === true && !("national_id" in projected.source),
    );
    const taxed = buildSourcePreview(projected.source, projected.mapping_snapshot);
    check(
      "23C citizen tuition uses Wafeq private-education code and historical snapshot",
      (taxed.payload.line_items as unknown[])[0].tax_rate === citizenTax.external_id &&
        (taxed.payload.line_items as unknown[])[0].tax_exemption_reason ===
          PRIVATE_EDUCATION_CITIZEN_REASON &&
        taxed.payload._tax_snapshot.treatment === "private_education_citizen",
    );
    await must(
      owner.client.rpc("wf_tax_identity_set", {
        _org: org,
        _connection: connection,
        _student: student,
        _citizenship: "non_saudi",
        _reason: "اختبار المعالجة العامة المستقلة",
      }),
    );
    const general = buildSourcePreview(
      (
        await must(
          owner.client.rpc("wf_preview_source", {
            _org: org,
            _connection: connection,
            _type: "sf_obligations",
            _id: obligation.id,
          }),
        )
      ).source,
      projected.mapping_snapshot,
    );
    check(
      "23D non-Saudi tuition uses the independent general tax",
      (general.payload.line_items as unknown[])[0].tax_rate === salesTax.external_id &&
        !(general.payload.line_items as unknown[])[0].tax_exemption_reason,
    );
    await must(
      admin
        .from("students")
        .update({ national_id: `1${String(Date.now() + 1).slice(-9)}` })
        .eq("id", student),
    );
    const changed = await must(
      owner.client.rpc("wf_preview_source", {
        _org: org,
        _connection: connection,
        _type: "sf_obligations",
        _id: obligation.id,
      }),
    );
    check(
      "23E changing the identity number resets verification and blocks posting",
      changed.source.tax_identity_verified === false &&
        buildSourcePreview(changed.source, changed.mapping_snapshot).blockers.includes(
          "tax_identity_verification_required",
        ),
    );
    check(
      "23F viewer cannot verify tax identity",
      !!(
        await viewer.client.rpc("wf_tax_identity_set", {
          _org: org,
          _connection: connection,
          _student: student,
          _citizenship: "saudi",
          _reason: "محاولة غير مصرح بها",
        })
      ).error,
    );

    await must(
      admin.rpc("_wf_mapping_state", {
        _actor: owner.id,
        _org: org,
        _id: mappingId,
        _action: "disable",
        _reason: "تعطيل اختباري مؤقت",
      }),
    );
    check(
      "24 disabled mapping leaves future snapshots without deleting history",
      !(await snapshot()).mappings.some((row) => row.id === mappingId) &&
        (await must(admin.from("wf_mappings").select("disabled_at").eq("id", mappingId).single()))
          .disabled_at,
    );
    check(
      "25 disabled mapping cannot be edited",
      !!(
        await saveMapping(mappingId, {
          category: "revenue",
          key: "revenue.tuition",
          year_id: year,
          value: { account_id: revenue.external_id },
          approved: true,
        })
      ).error,
    );
    await must(
      admin.rpc("_wf_mapping_state", {
        _actor: owner.id,
        _org: org,
        _id: mappingId,
        _action: "enable",
        _reason: "إعادة اختبارية",
      }),
    );
    check(
      "26 re-enabled mapping returns without duplication",
      (await snapshot()).mappings.filter((row) => row.id === mappingId).length === 1,
    );
    await must(
      admin.rpc("_wf_mapping_state", {
        _actor: owner.id,
        _org: org,
        _id: mappingId,
        _action: "cancel",
        _reason: "إلغاء اختباري مع حفظ التاريخ",
      }),
    );
    check(
      "27 cancelled mapping remains stored but permanently leaves snapshots",
      !(await snapshot()).mappings.some((row) => row.id === mappingId) &&
        !!(
          await must(admin.from("wf_mappings").select("cancelled_at").eq("id", mappingId).single())
        ).cancelled_at,
    );
    check(
      "28 cancelled mapping cannot be cancelled or edited again",
      !!(
        await admin.rpc("_wf_mapping_state", {
          _actor: owner.id,
          _org: org,
          _id: mappingId,
          _action: "cancel",
          _reason: "تكرار مرفوض",
        })
      ).error &&
        !!(
          await saveMapping(mappingId, {
            category: "revenue",
            key: "revenue.tuition",
            year_id: year,
            value: { account_id: revenue.external_id },
            approved: true,
          })
        ).error,
    );
    check(
      "29 viewer cannot change mapping state",
      !!(
        await admin.rpc("_wf_mapping_state", {
          _actor: viewer.id,
          _org: org,
          _id: mappingId,
          _action: "enable",
          _reason: "محاولة غير مصرح بها",
        })
      ).error,
    );
    const replacement = await saveMapping(null, {
      category: "revenue",
      key: "revenue.tuition",
      year_id: year,
      value: {
        account_id: revenue.external_id,
        tax_rate_id: salesTax.external_id,
      },
      approved: true,
    });
    check(
      "30 cancelled mapping can be replaced by a new audited row",
      !replacement.error && replacement.data !== mappingId,
    );
    fixture.mapping = replacement.data;

    await must(
      admin.rpc("_wf_school_link_cancel", {
        _actor: owner.id,
        _org: org,
        _id: link,
        _reason: "إلغاء ربط اختباري",
      }),
    );
    check(
      "31 cancelled link leaves future snapshots and retains its row",
      !(await snapshot()).school_link &&
        !!(await must(admin.from("wf_school_links").select("cancelled_at").eq("id", link).single()))
          .cancelled_at,
    );
    const newLink = (await must(
      owner.client.rpc("wf_school_link_save", {
        _org: org,
        _id: null,
        _p: {
          connection_id: connection,
          school_id: school,
          branch_id: branch.external_id,
          approved: true,
        },
      }),
    )) as string;
    fixture.link = newLink;
    check(
      "32 cancelled school link can be replaced without rewriting history",
      newLink !== link &&
        (await must(admin.from("wf_school_links").select("id").eq("connection_id", connection)))
          .length === 2,
    );

    const readiness = await must(
      owner.client.rpc("wf_readiness", { _org: org, _connection: connection }),
    );
    check(
      "33 completeness reports real missing items and never activates posting",
      readiness.setup_percent >= 0 &&
        readiness.setup_percent <= 100 &&
        readiness.missing_setup.length > 0 &&
        readiness.complete === false &&
        readiness.financial_posting_enabled === false,
    );
    const audit = (await must(
      owner.client.rpc("wf_audit_list", { _org: org, _connection: connection }),
    )) as unknown[];
    check(
      "34 save/disable/enable/cancel/link actions are audited",
      [
        "mapping.save",
        "mapping.disable",
        "mapping.enable",
        "mapping.cancel",
        "school_link.save",
        "school_link.cancel",
      ].every((action) => audit.some((row) => row.action === action)),
    );
    check(
      "35 financial posting remains disabled on the isolated connection",
      (
        await must(
          admin
            .from("wf_connections")
            .select("financial_posting_enabled")
            .eq("id", connection)
            .single(),
        )
      ).financial_posting_enabled === false,
    );
    const realAfter = await realReferenceState();
    check(
      "36 existing real connection and imported references are byte-identical",
      realAfter.hash === realBefore.hash,
    );

    writeFileSync(fixturePath, JSON.stringify(fixture));
    writeFileSync(`${dir}/finance-before.txt`, financeBefore);
    writeFileSync(`${dir}/real-before.txt`, realBefore.hash);
    if (failed) throw new Error(`${failed} setup checks failed`);
    if (process.argv.includes("--keep")) console.log("FIXTURE_KEPT", fixturePath);
  } finally {
    if (fixture && !process.argv.includes("--keep")) {
      await cleanup(fixture);
      check(
        "37 original financial fingerprints unchanged after fixture cleanup",
        execSync(`bun scripts/fin-sha-fingerprints.ts live-excluding ${fixture.org}`, {
          encoding: "utf8",
        }) === financeBefore,
      );
    }
    console.log(`WAFEQ_SETUP_E2E ${passed}/${passed + failed}`);
    if (failed) process.exitCode = 1;
  }
}
