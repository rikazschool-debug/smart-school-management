import { integrationOrigins } from "./integration-origins";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authHeaders } from "./wafeq";
import { approvedRead, connectionRead, liveReadRuntime, wafeqSecret } from "./wafeq.server";
import { requireWafeqTestDemo } from "./wafeq/environment";
import {
  matchStudent,
  p2Row,
  p2Rows,
  studentNumberField,
  phase2TermField,
  phase2Term,
  phase2CalendarTerms,
  studentReferenceEvidence,
  studentMatchCategory,
  verifyPhase2Items,
  phase2AcademicYearField,
  contactPayloadMatches,
  studentContactPayload,
  type P2Row,
} from "./wafeq-phase2";
import { phase2InvoicePreview } from "./wafeq-phase2-invoice.server";
import {
  serviceBinding,
  readableDocument,
  readableStudentPayment,
  familyIssuedDocument,
  extraFeeMapping,
  mappedExtraItemProof,
  WAFEQ_PHASE2_BRANCHES,
} from "./wafeq-phase2-services";
import { additionalWorkbookItems, unmappedWorkbookItems } from "./wafeq-phase2-workbook";
import { phase2JournalStatement, studentReceivableRows } from "./wafeq-phase2-ledger";
import { wafeqStatementControl, wafeqStatementMovementDetail } from "./wafeq/statement";
import { money } from "./wafeq/financial";
import { receiptSettlement } from "./wafeq/official-documents";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
/** Official reads finish first; frozen facts use the existing caller-authorized finance RPCs. */
export async function supplementReceiptPayments(
  client: SupabaseClient<Database>,
  org: string,
  connection: string,
  student: string,
  payments: P2Row[],
) {
  if (!payments.length) return payments;
  const ids = payments.map((p) => String(p["id"]));
  // These tables intentionally have no authenticated SELECT policies/grants.
  // Direct table reads silently discarded the payer; never bypass this with an admin read.
  const finance = await client.rpc("sf_get", { _student: student });
  const collections = {
    error: finance.error,
    data: p2Rows(p2Row(finance.data)["collections"]).filter(
      (c) =>
        c["org_id"] === org &&
        c["student_id"] === student &&
        c["accounting_confirmed"] === true &&
        c["status"] !== "reversed" &&
        ids.includes(String(c["wafeq_id"])),
    ),
  };
  if (collections.error || !collections.data.length) return payments;
  const collectionIds = collections.data.map((c) => String(c["id"]));
  const [receipts, operations] = await Promise.all([
    client.rpc("sf_student_receipts", { _student: student }),
    supabaseAdmin
      .from("wf_operations")
      .select("source_id,wafeq_id")
      .eq("connection_id", connection)
      .eq("source_type", "sf_collections")
      .eq("operation", "payment.create")
      .eq("state", "succeeded")
      .in("source_id", collectionIds)
      .in("wafeq_id", ids),
  ]);
  if (receipts.error || operations.error) return payments;
  const receiptRows = p2Rows(receipts.data).filter(
    (r) =>
      r["org_id"] === org &&
      r["student_id"] === student &&
      collectionIds.includes(String(r["collection_id"])),
  );
  const extraIds = [
    ...new Set(
      receiptRows.flatMap((r) =>
        p2Rows(p2Row(r["snapshot"])["allocations"])
          .map((a) => String(a["kind"] ?? ""))
          .filter((kind) => /^extra:[0-9a-f-]{36}$/i.test(kind))
          .map((kind) => kind.slice(6)),
      ),
    ),
  ];
  const extraFees = extraIds.length
    ? await client.from("sf_extra_fees").select("id,name").in("id", extraIds)
    : null;
  const years = await client
    .from("academic_years")
    .select("name,start_date,end_date,school_id")
    .in("school_id", [...new Set(collections.data.map((c) => String(c["school_id"])))]);
  return payments.map((payment) => {
    const candidates = collections.data.filter(
      (c) =>
        c["wafeq_id"] === payment["id"] &&
        operations.data.some((o) => o.source_id === c["id"] && o.wafeq_id === payment["id"]),
    );
    const collection = candidates.length === 1 ? candidates[0] : undefined;
    const receipt = collection && receiptRows.find((r) => r["collection_id"] === collection["id"]);
    if (!collection || !receipt) return payment;
    const snapshot = p2Row(receipt["snapshot"]);
    snapshot["allocations"] = p2Rows(snapshot["allocations"]).map((a) => ({
      ...a,
      label: a["label"] ?? extraFees?.data?.find((f) => `extra:${f.id}` === a["kind"])?.name,
    }));
    const current = years.data?.filter(
      (y) =>
        y.school_id === collection["school_id"] &&
        y.start_date &&
        y.end_date &&
        y.start_date <= String(collection["paid_at"]) &&
        y.end_date >= String(collection["paid_at"]),
    );
    if (current?.length === 1)
      snapshot["allocations"] = p2Rows(snapshot["allocations"]).map((a) => {
        const original = years.data?.filter(
          (y) => y.school_id === collection["school_id"] && y.name === a["year"],
        );
        return {
          ...a,
          carried:
            original?.length === 1 &&
            !!original[0]?.start_date &&
            !!current[0]?.start_date &&
            original[0].start_date < current[0].start_date,
        };
      });
    const settlement = receiptSettlement(payment, collection, snapshot);
    return settlement ? { ...payment, rikaz_settlement: settlement } : payment;
  });
}
async function rpc(name: string, args: P2Row) {
  const r = await supabaseAdmin.rpc(name as never, args as never);
  if (r.error) throw new Error("تعذر الإجراء؛ تحقق من الصلاحية والمرجع والمنشأة");
  return r.data as unknown;
}
export type Phase2Scope = {
  student: string;
  action: "read" | "preview" | "reference";
};
function scopedRead(s: Record<string, unknown>, id: string, resource: string) {
  return process.env["RIKAZ_PAYMENT_RUNTIME"] === "production"
    ? connectionRead(s, id, resource)
    : approvedRead(s, id, resource);
}
export async function phase2Access(
  actor: string,
  org: string,
  connection: string,
  scope?: Phase2Scope,
) {
  const live = process.env["RIKAZ_PAYMENT_RUNTIME"] === "production" && liveReadRuntime();
  if (!live) requireWafeqTestDemo(process.env["SUPABASE_URL"], "demo", "بيئة الاختبار فقط");
  if (scope)
    await rpc("_wf_p2_authorize", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _student: scope.student,
      _action: scope.action,
    });
  else {
    await rpc("_wf_connection_authorize", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _action: "manage",
    });
    if ((await rpc("_wf_owner", { _org: org, _actor: actor })) !== true)
      throw new Error("مدير النظام فقط");
  }
  const secret = await wafeqSecret(connection);
  if (
    secret["org_id"] !== org ||
    secret["status"] !== "connected" ||
    !secret["wafeq_organization_id"]
  )
    throw new Error("يلزم اتصال متحقق في بيئة الاختبار");
  if (live) {
    if (
      secret["environment"] !== "live" ||
      String(secret["api_key"] ?? "").startsWith("synthetic_")
    )
      throw new Error("wafeq_environment");
  } else
    requireWafeqTestDemo(
      process.env["SUPABASE_URL"],
      secret["environment"],
      "يلزم اتصال متحقق في بيئة الاختبار",
    );
  return secret;
}
/** Strict GET-only, rechecked before and after every page. No provider write capability. */
export async function phase2Read(
  actor: string,
  org: string,
  connection: string,
  path:
    | "items"
    | "custom-fields"
    | "contacts"
    | "invoices"
    | "credit-notes"
    | "tax-rates"
    | "payments"
    | "accounts"
    | "journal-line-items",
  resource:
    | "items"
    | "customers"
    | "suppliers"
    | "invoices"
    | "creditNotes"
    | "taxRates"
    | "payments"
    | "accounts"
    | "journals",
  params: Record<string, string> = {},
  document?: string,
  scope?: Phase2Scope,
) {
  const initial = await phase2Access(actor, org, connection, scope),
    approval = scopedRead(initial, connection, resource);
  if (document && !/^[A-Za-z0-9_-]{1,200}$/.test(document)) throw new Error("معرّف مستند غير صالح");
  const base = `${integrationOrigins.wafeqApi}/v1/${path}/`,
    expectedPath = new URL(`${base}${document ? `${document}/` : ""}`).pathname;
  let url = `${base}${document ? `${document}/` : ""}?${new URLSearchParams(params)}`,
    visits = 0;
  const visited = new Set<string>(),
    result: P2Row[] = [];
  const recheck = async () => {
    const current = await phase2Access(actor, org, connection, scope);
    const a = scopedRead(current, connection, resource);
    if (
      a.id !== approval.id ||
      current["revision"] !== initial["revision"] ||
      current["wafeq_organization_id"] !== initial["wafeq_organization_id"]
    )
      throw new Error("تغير الاتصال أو التصريح أثناء القراءة");
    await phase2ReadCheck(actor, org, connection, current, resource, scope);
    return current;
  };
  while (url) {
    const u = new URL(url);
    if (
      visited.has(url) ||
      ++visits > 100 ||
      u.origin !== integrationOrigins.wafeqApi ||
      u.pathname !== expectedPath ||
      u.username ||
      u.password ||
      u.hash
    )
      throw new Error("قراءة غير مكتملة؛ لا يمكن إثبات غياب السجل");
    visited.add(url);
    const current = await recheck();
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      headers: authHeaders(
        current["auth_method"] === "oauth"
          ? { kind: "bearer", value: String(current["access_token"]) }
          : { kind: "apiKey", value: String(current["api_key"]) },
        approval.organization,
      ),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok)
      throw new Error(`تعذر قراءة وافق (${response.status})؛ لا يعني ذلك غياب السجل`);
    const raw = await response.text();
    if (raw.length > 2_000_000) throw new Error("استجابة أكبر من الحد");
    const body = p2Row(JSON.parse(raw));
    await recheck();
    const rows = document ? [body] : p2Rows(body["results"]);
    if (
      rows.some((row) => {
        const value = row["organization"] ?? row["organization_id"];
        return value != null && String(p2Row(value)["id"] ?? value) !== approval.organization;
      })
    )
      throw new Error("استجابة خارج المنشأة المصرح بها");
    if (document) return [body];
    if (!Array.isArray(body["results"])) throw new Error("نتيجة القراءة غير مكتملة");
    result.push(...p2Rows(body["results"]));
    if (result.length > 10000) throw new Error("قراءة غير مكتملة؛ تجاوز حد الصفحة");
    if (body["next"] === null || body["next"] === undefined || body["next"] === "") {
      if (typeof body["count"] === "number" && body["count"] !== result.length)
        throw new Error("عدد النتائج لا يطابق القراءة المكتملة؛ لا يمكن إثبات الغياب");
      break;
    }
    if (typeof body["next"] !== "string") throw new Error("ترقيم غير صالح");
    url = new URL(body["next"], url).href;
  }
  return result;
}
export async function phase2Catalog(
  actor: string,
  org: string,
  connection: string,
  scope?: Phase2Scope,
) {
  const [items, fields] = await Promise.all([
    phase2Read(actor, org, connection, "items", "items", {}, undefined, scope),
    phase2Read(actor, org, connection, "custom-fields", "customers", {}, undefined, scope),
  ]);
  const numberField = studentNumberField(fields),
    termField = phase2TermField(fields),
    academicYearField = phase2AcademicYearField(fields);
  const termFieldReady = [1, 2, 3].every((term) => !!phase2Term(termField, term, [1, 2, 3]));
  return {
    items: verifyPhase2Items(items),
    additionalItems: additionalWorkbookItems(items),
    unmappedItems: unmappedWorkbookItems(items),
    fields,
    studentFieldReady: !!numberField,
    studentFieldId: numberField?.["id"] ?? null,
    studentFieldReason: numberField
      ? "حقل نصي لجهات الاتصال يحفظ الأصفار الأولى"
      : "يلزم تهيئة حقل رقم الطالب في وافق",
    termFieldReady,
    termFieldId: termFieldReady ? termField?.["id"] : null,
    termFieldReason: termFieldReady
      ? "حقل الفصل الدراسي متحقق؛ يُستخدم فقط الفصل المتاح في تقويم ركاز، ولا يُفعّل الثالث تلقائيًا"
      : "يلزم حقل مبيعات اختياري فريد بخيارات الأول والثاني والثالث",
    academicYearFieldReady: !!academicYearField,
    academicYearFieldId: academicYearField?.["id"] ?? null,
    academicYearFieldReason: academicYearField
      ? "حقل العام الدراسي متحقق؛ تؤخذ قيمته من عام الاستحقاق الأصلي"
      : "حقل العام الدراسي في وافق غير متاح ومؤجل؛ يؤخذ العام من الاستحقاق الأصلي ولا يمنع غياب الحقل المعاينة",
    liveRead: true,
    noProviderWrites: true,
  };
}
export async function phase2Students(
  actor: string,
  org: string,
  connection: string,
  offset: number,
  query: string,
  studentId?: string,
  scope?: Phase2Scope,
) {
  if (scope && scope.student !== studentId) throw new Error("الطالب خارج النطاق");
  await phase2Access(actor, org, connection, scope);
  const schoolResult = await supabaseAdmin.from("schools").select("id,name").eq("org_id", org);
  if (schoolResult.error) throw new Error("تعذر قراءة المدارس");
  const schools = schoolResult.data;
  if (!schools.length) return { students: [], total: 0 };
  let request = supabaseAdmin
    .from("students")
    .select("id,school_id,full_name,national_id,csmart_no,student_no,birth_date,gender", {
      count: "exact",
    })
    .in(
      "school_id",
      schools.map((s) => s.id),
    )
    .order("id")
    .range(offset, offset + 49);
  if (query) {
    const safe = query.replace(/[^\p{L}\p{N}\s-]/gu, "").trim();
    if (safe)
      request = request.or(`full_name.ilike.%${safe}%,national_id.eq.${safe},csmart_no.eq.${safe}`);
  }
  if (studentId) request = request.eq("id", studentId);
  const r = await request;
  if (r.error) throw new Error("تعذر قراءة الطلاب");
  const ids = r.data.map((s) => s.id);
  if (!ids.length) return { students: [], total: r.count ?? 0 };
  const [refs, guardians, links, enrollments] = await Promise.all([
    supabaseAdmin
      .from("wf_student_refs" as never)
      .select("*")
      .eq("org_id", org)
      .in("student_id", ids),
    supabaseAdmin
      .from("student_guardians")
      .select(
        "student_id,guardian_id,relationship,verified,can_follow,created_at,guardians(full_name,national_id,phone,email)",
      )
      .in("student_id", ids)
      .order("created_at"),
    supabaseAdmin
      .from("wf_customer_links")
      .select("party_id,wafeq_contact_id,student_number,wafeq_organization_id,verified_at")
      .eq("org_id", org)
      .eq("connection_id", connection)
      .eq("party_kind", "student")
      .is("ended_at", null)
      .in("party_id", ids),
    supabaseAdmin
      .from("enrollments")
      .select(
        "student_id,status,start_date,academic_years(name),sections(name,grades(name,stages(name)))",
      )
      .in("student_id", ids)
      .order("start_date", { ascending: false }),
  ]);
  if (refs.error || guardians.error || links.error || enrollments.error)
    throw new Error("تعذر قراءة مرجع الطالب أو أولياء الأمور أو بياناته الدراسية");
  return {
    students: r.data.map((s) => {
      const ref = p2Rows(refs.data).find((r) => r["student_id"] === s.id) ?? {};
      const gs: P2Row[] = p2Rows(guardians.data)
        .filter((g) => g["student_id"] === s.id)
        .map((g) => ({
          ...p2Row(g["guardians"]),
          relationship: g["relationship"],
          verified: g["verified"] === true,
          can_follow: g["can_follow"] === true,
        }));
      const complete = gs.filter((g) => g["full_name"] && g["national_id"] && g["phone"]);
      const g: P2Row =
        complete.find((g) => g["verified"]) ??
        complete[0] ??
        gs.find((g) => g["verified"]) ??
        gs[0] ??
        {};
      const es = p2Rows(enrollments.data).filter((e) => e["student_id"] === s.id),
        e = es.find((e) => e["status"] === "active") ?? es[0] ?? {};
      const section = p2Row(e["sections"]),
        grade = p2Row(section["grades"]),
        stage = p2Row(grade["stages"]),
        year = p2Row(e["academic_years"]);
      return {
        id: s.id,
        school_id: s.school_id,
        school: schools.find((h) => h.id === s.school_id)?.name,
        name: s.full_name,
        national_id: s.national_id,
        rikaz_number: s.student_no ?? "",
        birth_date: s.birth_date ?? "",
        gender: s.gender ?? "",
        academic_year: year["name"] ?? "",
        stage: stage["name"] ?? "",
        grade: grade["name"] ?? "",
        section: section["name"] ?? "",
        ...studentReferenceEvidence(s, ref),
        guardian_name: g["full_name"] ?? "",
        guardian_national_id: g["national_id"] ?? "",
        phone: g["phone"] ?? "",
        guardian_email: g["email"] ?? "",
        guardian_relationship: g["relationship"] ?? "",
        guardians: gs.map((g) => ({
          name: g["full_name"] ?? "",
          national_id: g["national_id"] ?? "",
          phone: g["phone"] ?? "",
          email: g["email"] ?? "",
          relationship: g["relationship"] ?? "",
          verified: g["verified"],
        })),
        guardian_count: gs.length,
        previous: links.data.find((l) => l.party_id === s.id)?.wafeq_contact_id ?? null,
      };
    }),
    total: r.count ?? 0,
  };
}
async function studentScope(
  actor: string,
  org: string,
  connection: string,
  student: string,
  scope?: Phase2Scope,
) {
  const r = await phase2Students(actor, org, connection, 0, "", student, scope);
  const s = r.students.find((s) => s.id === student);
  if (!s) throw new Error("الطالب خارج النطاق");
  return s;
}
export async function phase2Lookup(
  actor: string,
  org: string,
  connection: string,
  studentId: string,
  save = false,
  scope?: Phase2Scope,
) {
  const student = await studentScope(actor, org, connection, studentId, scope);
  const fields = await phase2Read(
      actor,
      org,
      connection,
      "custom-fields",
      "customers",
      {},
      undefined,
      scope,
    ),
    field = studentNumberField(fields);
  // Supplier-only and unclassified contacts can still reserve a student's reference or identity.
  const contacts = await phase2Read(
    actor,
    org,
    connection,
    "contacts",
    "customers",
    {},
    undefined,
    scope,
  );
  const match = matchStudent(student, contacts, true, field, student.previous ?? undefined);
  if (save) {
    if (!field || !match.contactId || !["ready", "linked"].includes(match.state))
      throw new Error(match.reason);
    const secret = await phase2Access(actor, org, connection, scope);
    const proof = (
      await phase2Read(actor, org, connection, "contacts", "customers", {}, match.contactId, scope)
    )[0]!;
    const freshStudent = await studentScope(actor, org, connection, studentId, scope);
    const freshFields = await phase2Read(
        actor,
        org,
        connection,
        "custom-fields",
        "customers",
        {},
        undefined,
        scope,
      ),
      freshField = studentNumberField(freshFields);
    if (
      !freshField ||
      freshStudent.student_number !== student.student_number ||
      freshStudent.national_id !== student.national_id ||
      freshStudent.previous !== student.previous ||
      JSON.stringify(freshField) !== JSON.stringify(field)
    )
      throw new Error("تغير مرجع الطالب أو هويته أو تعريف الحقل أثناء التحقق؛ أعد المعاينة");
    const currentMatch = matchStudent(
      freshStudent,
      [proof],
      true,
      freshField,
      freshStudent.previous ?? undefined,
    );
    if (!["ready", "linked"].includes(currentMatch.state)) throw new Error(currentMatch.reason);
    const expected = studentContactPayload(freshStudent, freshField, freshFields, proof);
    if (!contactPayloadMatches(proof, expected))
      throw new Error(
        "لم تثبت القراءة اللاحقة حفظ بيانات الطالب وولي الأمر والبيانات الدراسية؛ لن يُحفظ ربط ناقص",
      );
    await rpc(scope ? "_wf_p2_link_verified" : "_wf_phase2_link_verified", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _student: studentId,
      _number: student.student_number,
      _organization: secret["wafeq_organization_id"],
      _contact: match.contactId,
      _field: field["id"],
      _proof: proof,
    });
    const persisted = await supabaseAdmin
      .from("wf_customer_links")
      .select("wafeq_contact_id,student_number,wafeq_organization_id,verified_at")
      .eq("org_id", org)
      .eq("connection_id", connection)
      .eq("party_kind", "student")
      .eq("party_id", studentId)
      .is("ended_at", null)
      .single();
    const current = await phase2Access(actor, org, connection, scope);
    if (
      persisted.error ||
      !persisted.data?.verified_at ||
      persisted.data.wafeq_contact_id !== match.contactId ||
      persisted.data.student_number !== student.student_number ||
      persisted.data.wafeq_organization_id !== secret["wafeq_organization_id"] ||
      current["revision"] !== secret["revision"] ||
      current["wafeq_organization_id"] !== secret["wafeq_organization_id"]
    )
      throw new Error(
        "لم تتأكد إعادة قراءة ربط الطالب بنفس المرجع والاتصال؛ أعد القراءة دون إنشاء عميل آخر",
      );
  }
  return {
    ...match,
    saved: save,
    persistenceVerified: save,
    noProviderWrites: true,
  };
}
export async function phase2BulkPreview(
  actor: string,
  org: string,
  connection: string,
  offset: number,
  q: string,
) {
  const roster = await phase2Students(actor, org, connection, offset, q);
  const [contacts, fields] = await Promise.all([
    phase2Read(actor, org, connection, "contacts", "customers"),
    phase2Read(actor, org, connection, "custom-fields", "customers"),
  ]);
  const field = studentNumberField(fields);
  return {
    total: roster.total,
    students: roster.students.map((s) => {
      const match = matchStudent(s, contacts, true, field, s.previous ?? undefined);
      return {
        ...s,
        match: { ...match, category: studentMatchCategory(match) },
      };
    }),
    previewOnly: true,
    noProviderWrites: true,
  };
}
export async function phase2PreviewSource(
  actor: string,
  org: string,
  connection: string,
  studentId: string,
  obligationId: string,
) {
  const scope: Phase2Scope = { student: studentId, action: "preview" };
  await phase2Access(actor, org, connection, scope);
  const p = p2Row(
    await rpc("_wf_p2_source", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _student: studentId,
      _id: obligationId,
    }),
  );
  const source = p2Row(p["source"]);
  if (source["student_id"] !== studentId) throw new Error("الفاتورة خارج نطاق الطالب");
  const student = await studentScope(actor, org, connection, studentId, scope);
  const catalog = await phase2Catalog(actor, org, connection, scope);
  const snapshot = p2Row(p["mapping_snapshot"]);
  const secret = await phase2Access(actor, org, connection, scope);
  snapshot["wafeq_organization_id"] = secret["wafeq_organization_id"];
  const link = await supabaseAdmin
    .from("wf_customer_links")
    .select("*")
    .eq("org_id", org)
    .eq("connection_id", connection)
    .eq("party_id", studentId)
    .eq("party_kind", "student")
    .is("ended_at", null)
    .maybeSingle();
  if (link.error) throw new Error("تعارض ربط الطالب");
  if (link.data)
    snapshot["linked_student_customer"] = {
      ...link.data,
      student_id: studentId,
      contact_id: link.data.wafeq_contact_id,
    };
  const terms = await supabaseAdmin
    .from("terms")
    .select("id,available")
    .eq("year_id", String(source["year_id"]))
    .eq("school_id", String(source["school_id"]))
    .order("start_date")
    .order("name");
  if (terms.error) throw new Error("تعذر التحقق من تقويم الفصول");
  const enrollment = await supabaseAdmin
    .from("enrollments")
    .select("sections(grade_id,grades(stage_id))")
    .eq("student_id", studentId)
    .eq("year_id", String(source["year_id"]))
    .eq("school_id", String(source["school_id"]))
    .eq("status", "active")
    .maybeSingle();
  const serviceLinks = await supabaseAdmin
    .from("wf_phase2_service_links")
    .select("*")
    .eq("connection_id", connection)
    .eq("school_id", String(source["school_id"]))
    .eq("year_id", String(source["year_id"]));
  if (enrollment.error || serviceLinks.error) throw new Error("تعذر قراءة التسكين أو ربط الخدمات");
  if (source["kind"] === "transport") {
    const tr = await supabaseAdmin
      .from("sf_transport")
      .select("transport_type")
      .eq("student_id", studentId)
      .eq("school_id", String(source["school_id"]))
      .eq("year_id", String(source["year_id"]))
      .eq("term", Number(source["term"]))
      .eq("active", true)
      .maybeSingle();
    if (tr.error) throw new Error("تعذر التحقق من خيار نقل الطالب");
    source["transport"] = { type: tr.data?.transport_type };
  }
  const serviceItems = [
    ...catalog.items,
    ...catalog.additionalItems
      .filter((i) => i.state === "present")
      .map((i) => ({ ...i, state: "verified" })),
  ];
  const extraFeeId = String(source["kind"]).startsWith("extra:")
    ? String(source["kind"]).slice(6)
    : "";
  const serviceKey = String(source["service_key"] ?? `revenue.${String(source["kind"])}`);
  let binding: { blocker?: string; itemId?: string; description?: string };
  let mappedExtraItemId = "";
  if (extraFeeId) {
    const extraFee = await supabaseAdmin
      .from("sf_extra_fees")
      .select("id,name,school_id,year_id,status")
      .eq("id", extraFeeId)
      .maybeSingle();
    const branchCode =
      Object.entries(WAFEQ_PHASE2_BRANCHES).find(
        ([, id]) => id === p2Row(snapshot["school_link"])["branch_id"],
      )?.[0] ?? "";
    if (
      extraFee.error ||
      !extraFee.data ||
      extraFee.data.status !== "approved" ||
      extraFee.data.school_id !== source["school_id"] ||
      extraFee.data.year_id !== source["year_id"]
    )
      binding = { blocker: "يلزم رسم إضافي فعلي معتمد ضمن فرع وعام الاستحقاق" };
    else {
      source["service_label"] = extraFee.data.name;
      const mapping = extraFeeMapping(branchCode, extraFee.data.name);
      if (mapping.mode === "workbook")
        binding = serviceBinding(
          source,
          {
            ...p2Row(enrollment.data?.sections),
            stage_id: p2Row(p2Row(enrollment.data?.sections)["grades"])["stage_id"],
          },
          p2Rows(serviceLinks.data),
          secret["wafeq_organization_id"],
          secret["revision"],
          serviceItems,
          extraFeeId,
        );
      else {
        const serviceMapping = p2Rows(snapshot["mappings"]).find(
          (m) =>
            m["category"] === "revenue" &&
            m["key"] === serviceKey &&
            m["approved"] === true &&
            (m["school_id"] == null || m["school_id"] === source["school_id"]),
        );
        const expectedItemId = p2Row(serviceMapping?.["value"])["item_id"];
        const item = expectedItemId
          ? (
              await phase2Read(
                actor,
                org,
                connection,
                "items",
                "items",
                {},
                String(expectedItemId),
                scope,
              )
            )[0]
          : undefined;
        const proof = mappedExtraItemProof(item, expectedItemId);
        if (proof.blocker) binding = { blocker: proof.blocker };
        else {
          mappedExtraItemId = proof.itemId!;
          binding = { itemId: proof.itemId!, description: extraFee.data.name };
        }
      }
    }
  } else
    binding = serviceBinding(
      source,
      {
        ...p2Row(enrollment.data?.sections),
        stage_id: p2Row(p2Row(enrollment.data?.sections)["grades"])["stage_id"],
      },
      p2Rows(serviceLinks.data),
      secret["wafeq_organization_id"],
      secret["revision"],
      serviceItems,
      extraFeeId,
    );
  if (!binding.blocker)
    snapshot["mappings"] = p2Rows(snapshot["mappings"]).map((m) =>
      m["category"] === "revenue" &&
      (m["key"] === serviceKey || (extraFeeId && m["key"] === "revenue.extra"))
        ? { ...m, value: { ...p2Row(m["value"]), item_id: binding.itemId } }
        : m,
    );
  const year = await supabaseAdmin
    .from("academic_years")
    .select("name")
    .eq("id", String(source["year_id"]))
    .maybeSingle();
  if (year.error || !year.data?.name) throw new Error("تعذر التحقق من عام الاستحقاق الأصلي");
  const preview = phase2InvoicePreview(
    source,
    snapshot,
    student,
    catalog.fields,
    phase2CalendarTerms(terms.data),
    year.data.name,
  );
  if (binding.blocker) preview.blockers.push(binding.blocker);
  else
    preview.payload["line_items"] = p2Rows(preview.payload["line_items"]).map((l) => ({
      ...l,
      item: binding.itemId,
      description: `${binding.description}\nالفصل الدراسي ${String(source["term"])}`,
    }));
  const validItems = new Set([
    ...serviceItems.filter((i) => i.state === "verified").map((i) => i.itemId),
    ...(mappedExtraItemId ? [mappedExtraItemId] : []),
  ]);
  if (p2Rows(preview.payload["line_items"]).some((l) => !validItems.has(l["item"] as never)))
    preview.blockers.push("الصنف غير متحقق ضمن خريطة الأصناف المعتمدة");
  const historicSchool = await supabaseAdmin
    .from("schools")
    .select("name")
    .eq("org_id", org)
    .eq("id", String(source["school_id"]))
    .single();
  if (historicSchool.error) throw new Error("تعذر التحقق من فرع الاستحقاق");
  return {
    ...preview,
    branchName: historicSchool.data.name,
    yearName: year.data?.name ?? "غير متحقق",
    term: source["term"],
    approvedTotal: source["amount"],
    realSendAllowed: false,
    message: "معاينة فقط؛ إرسال مسودة فعلية يحتاج تصريح اختبار محدد",
  };
}
export async function phase2ReadCheck(
  actor: string,
  org: string,
  connection: string,
  secret: P2Row,
  resource: string,
  scope?: Phase2Scope,
) {
  const approval = scopedRead(secret, connection, resource);
  return scope
    ? rpc("_wf_p2_read_check", {
        _actor: actor,
        _org: org,
        _connection: connection,
        _student: scope.student,
        _action: scope.action,
        _revision: secret["revision"],
        _organization: approval.organization,
        _resource: resource,
      })
    : rpc("_wf_read_check", {
        _actor: actor,
        _connection: connection,
        _revision: secret["revision"],
        _organization: approval.organization,
        _resource: resource,
        _action: "manage",
      });
}
export async function phase2Documents(
  actor: string,
  org: string,
  connection: string,
  studentId: string,
) {
  const scope: Phase2Scope = { student: studentId, action: "read" };
  const caps = p2Row(
    await rpc("_wf_p2_authorize", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _student: studentId,
      _action: "read",
    }),
  );
  const secret = await phase2Access(actor, org, connection, scope);
  const link = await supabaseAdmin
    .from("wf_customer_links")
    .select("wafeq_contact_id,verified_at,wafeq_organization_id")
    .eq("org_id", org)
    .eq("connection_id", connection)
    .eq("party_id", studentId)
    .eq("party_kind", "student")
    .is("ended_at", null)
    .single();
  if (
    link.error ||
    !link.data.verified_at ||
    link.data.wafeq_organization_id !== secret["wafeq_organization_id"]
  )
    throw new Error("يلزم ربط طالب متحقق قبل قراءة مستنداته");
  const contactId = link.data.wafeq_contact_id;
  const branches = (
    (await rpc("_wf_p2_document_branches", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _student: studentId,
    })) as unknown[]
  ).filter((value): value is string => typeof value === "string");
  const { approvedDocumentScopes, decorateDocument } = await import("./wafeq-documents.server");
  const scopes = await approvedDocumentScopes(actor, org, connection, studentId);
  const keep = (i: P2Row) =>
    readableDocument(
      i,
      String(contactId),
      caps["family"] === true,
      branches,
      String(secret["wafeq_organization_id"]),
    );
  const [invoices, creditRead, paymentRead] = await Promise.all([
    phase2Read(
      actor,
      org,
      connection,
      "invoices",
      "invoices",
      { contact: String(contactId) },
      undefined,
      scope,
    ),
    phase2Read(
      actor,
      org,
      connection,
      "credit-notes",
      "creditNotes",
      { contact: String(contactId) },
      undefined,
      scope,
    )
      .then((rows) => ({ rows, error: null as string | null }))
      .catch(() => ({
        rows: [] as P2Row[],
        error: "تعذر قراءة الإشعارات الدائنة؛ ليست نتيجة فارغة مؤكدة",
      })),
    phase2Read(
      actor,
      org,
      connection,
      "payments",
      "payments",
      {
        contact: String(contactId),
        expand: "contact,paid_through_account,journal",
      },
      undefined,
      scope,
    )
      .then((rows) => ({ rows, error: null as string | null }))
      .catch(() => ({
        rows: [] as P2Row[],
        error: "تعذر قراءة سندات وافق؛ تحقق من تصريح قراءة المدفوعات، ولا تعني النتيجة عدم وجودها",
      })),
  ]);
  const credits = creditRead.rows,
    creditError = creditRead.error,
    payments = paymentRead.rows,
    paymentError = paymentRead.error;
  const freshCaps = p2Row(
    await rpc("_wf_p2_authorize", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _student: studentId,
      _action: "read",
    }),
  );
  const fresh = await supabaseAdmin
    .from("wf_customer_links")
    .select("wafeq_contact_id,verified_at,wafeq_organization_id")
    .eq("org_id", org)
    .eq("connection_id", connection)
    .eq("party_id", studentId)
    .eq("party_kind", "student")
    .is("ended_at", null)
    .single();
  if (
    fresh.error ||
    !fresh.data.verified_at ||
    fresh.data.wafeq_contact_id !== contactId ||
    fresh.data.wafeq_organization_id !== secret["wafeq_organization_id"]
  )
    throw new Error("تغير ربط الطالب أثناء القراءة");
  const freshBranches = await rpc("_wf_p2_document_branches", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _student: studentId,
  });
  if (JSON.stringify(freshBranches) !== JSON.stringify(branches))
    throw new Error("تغيرت صلاحية الفروع أثناء القراءة");
  const freshScopes = await approvedDocumentScopes(actor, org, connection, studentId);
  if (JSON.stringify(freshScopes) !== JSON.stringify(scopes))
    throw new Error("تغير اعتماد نطاق العرض أثناء القراءة");
  let journalLines: P2Row[] = [],
    journalComplete = false;
  if (invoices.some((i) => !i["branch"])) {
    try {
      journalLines = await phase2Read(
        actor,
        org,
        connection,
        "journal-line-items",
        "journals",
        { contact: String(contactId), expand: "journal,account" },
        undefined,
        scope,
      );
      journalComplete = true;
    } catch {
      /* Missing journal authority keeps the document in review, never guesses a branch. */
    }
  }
  const decorate = (i: P2Row, resource: string) =>
    decorateDocument(i, resource, freshScopes, journalLines, journalComplete);
  const scopedInvoices = invoices.map((i) => decorate(i, "invoices")),
    scopedCredits = credits.map((i) => decorate(i, "credit_notes"));
  const familyKeep = (i: P2Row) =>
    keep(i) && (freshCaps["family"] !== true || familyIssuedDocument(i));
  const endScopes = await approvedDocumentScopes(actor, org, connection, studentId);
  if (JSON.stringify(endScopes) !== JSON.stringify(freshScopes))
    throw new Error("تغير اعتماد نطاق المستند أثناء فحص القيد");
  const allowedInvoices = scopedInvoices.filter(familyKeep),
    allowedPayments = payments.filter((p) =>
      readableStudentPayment(
        p,
        String(contactId),
        allowedInvoices,
        freshCaps["family"] === true,
        String(secret["wafeq_organization_id"]),
      ),
    );
  return {
    invoices: allowedInvoices,
    credits: scopedCredits.filter(familyKeep),
    payments: allowedPayments,
    creditError,
    paymentError,
    branchScopeNotice:
      invoices.length !== allowedInvoices.length
        ? "توجد مستندات تحتاج مراجعة الفرع؛ لا تُفترض مدرسة الطالب فرعًا محاسبيًا"
        : null,
    paymentScopeNotice:
      payments.length !== allowedPayments.length
        ? "حُجبت سندات لا يمكن إثبات ارتباط جميع بنودها بفواتير الطالب المصرح بها؛ لا تُفترض ملكيتها أو فرعها"
        : null,
    family: freshCaps["family"] === true,
    realRead: true,
  };
}
export async function phase2StudentStatement(
  actor: string,
  org: string,
  connection: string,
  studentId: string,
) {
  const scope: Phase2Scope = { student: studentId, action: "read" };
  await rpc("_wf_p2_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _student: studentId,
    _action: "read",
  });
  const secret = await phase2Access(actor, org, connection, scope);
  const link = await supabaseAdmin
    .from("wf_customer_links")
    .select("wafeq_contact_id,verified_at,wafeq_organization_id")
    .eq("org_id", org)
    .eq("connection_id", connection)
    .eq("party_id", studentId)
    .eq("party_kind", "student")
    .is("ended_at", null)
    .single();
  if (
    link.error ||
    !link.data.verified_at ||
    link.data.wafeq_organization_id !== secret["wafeq_organization_id"]
  )
    throw new Error("يلزم ربط طالب متحقق قبل قراءة كشفه");
  const contactId = String(link.data.wafeq_contact_id);
  const branches = (
    (await rpc("_wf_p2_document_branches", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _student: studentId,
    })) as unknown[]
  ).filter((value): value is string => typeof value === "string");
  let documents;
  try {
    documents = await phase2Documents(actor, org, connection, studentId);
  } catch {
    return {
      status: "incomplete" as const,
      opening: null,
      closing: null,
      providerClosing: null,
      totalDue: null,
      unallocated: null,
      lines: [],
      reasons: ["statement_documents_unavailable"],
      movementCount: 0,
      source: "wafeq_journal_line_items",
      realRead: false,
      lastBalanceReadAt: null,
      noProviderWrites: true,
    };
  }
  const control = wafeqStatementControl(documents);
  const rows = await phase2Read(
    actor,
    org,
    connection,
    "journal-line-items",
    "journals",
    { contact: contactId, expand: "journal,account" },
    undefined,
    scope,
  );
  // Only account definitions attached to this student's authorized movements, no broader accounts grant.
  const accounts = rows.map((row) => p2Row(row["account"]));
  const selected = rows.length
    ? studentReceivableRows(rows, accounts, contactId)
    : {
        rows,
        missing: documents.invoices.length ? ["statement_receivable_account_unverified"] : [],
      };
  const freshLink = await supabaseAdmin
    .from("wf_customer_links")
    .select("wafeq_contact_id,verified_at,wafeq_organization_id")
    .eq("org_id", org)
    .eq("connection_id", connection)
    .eq("party_id", studentId)
    .eq("party_kind", "student")
    .is("ended_at", null)
    .single();
  const freshBranches = await rpc("_wf_p2_document_branches", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _student: studentId,
  });
  if (
    freshLink.error ||
    !freshLink.data.verified_at ||
    freshLink.data.wafeq_contact_id !== contactId ||
    freshLink.data.wafeq_organization_id !== secret["wafeq_organization_id"] ||
    JSON.stringify(freshBranches) !== JSON.stringify(branches)
  )
    throw new Error("تغير ربط الطالب أو نطاق فروع الكشف أثناء القراءة");
  const missing = new Set<string>([...selected.missing, ...control.missing]);
  const lines = selected.rows
    .map((row) => {
      const contact = String(p2Row(row["contact"])["id"] ?? row["contact"] ?? ""),
        branch = String(p2Row(row["branch"])["id"] ?? row["branch"] ?? ""),
        journal = p2Row(row["journal"]);
      const date = String(journal["date"] ?? row["date"] ?? ""),
        currency = String(journal["currency"] ?? row["currency"] ?? ""),
        amount = row["amount_to_bcy"] ?? row["amount"];
      if (contact !== contactId) missing.add("statement_contact_scope_incomplete");
      if (branch && !branches.includes(branch)) missing.add("statement_branch_scope_incomplete");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) missing.add("statement_journal_date_missing");
      if (currency !== "SAR") missing.add("statement_base_currency_unverified");
      try {
        money(amount);
      } catch {
        missing.add("statement_journal_amount_invalid");
      }
      const references = [
        journal["id"],
        journal["reference"],
        typeof row["journal"] === "string" ? row["journal"] : null,
        journal["description"],
        row["description"],
      ].filter((value): value is string => typeof value === "string" && !!value);
      const detail = wafeqStatementMovementDetail(
        references,
        String(row["description"] ?? journal["description"] ?? ""),
        documents,
      );
      return {
        id: String(row["id"] ?? ""),
        date,
        order: String(journal["created_ts"] ?? row["created_ts"] ?? ""),
        ...detail,
        amount: String(amount ?? ""),
      };
    })
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.order.localeCompare(b.order) || a.id.localeCompare(b.id),
    );
  const statement = phase2JournalStatement({
    opening: "0.00",
    providerClosing: control.providerClosing,
    complete: missing.size === 0,
    ...(missing.size ? { missing: [...missing] } : {}),
    lines,
  });
  return {
    ...statement,
    totalDue: statement.status === "incomplete" ? null : control.totalDue,
    unallocated: statement.status === "incomplete" ? null : control.unallocated,
    movementCount: lines.length,
    source: "wafeq_journal_line_items",
    controlSource: "wafeq_issued_documents",
    realRead: true,
    lastBalanceReadAt: statement.status === "incomplete" ? null : new Date().toISOString(),
    noProviderWrites: true,
  };
}

export async function phase2Download(
  actor: string,
  org: string,
  connection: string,
  studentId: string,
  invoiceId: string,
  kind: "invoice" | "credit" | "payment" = "invoice",
) {
  const documents = await phase2Documents(actor, org, connection, studentId);
  const documentList = (docs: typeof documents) =>
    kind === "invoice" ? docs.invoices : kind === "credit" ? docs.credits : docs.payments;
  const path = kind === "invoice" ? "invoices" : kind === "credit" ? "credit-notes" : "payments",
    resource = kind === "invoice" ? "invoices" : kind === "credit" ? "creditNotes" : "payments";
  if (
    !/^[A-Za-z0-9_-]{1,200}$/.test(invoiceId) ||
    !documentList(documents).some((i) => i["id"] === invoiceId)
  )
    throw new Error("المستند خارج نطاق الطالب");
  const scope: Phase2Scope = { student: studentId, action: "read" };
  const secret = await phase2Access(actor, org, connection, scope),
    approval = scopedRead(secret, connection, resource);
  await phase2ReadCheck(actor, org, connection, secret, resource, scope);
  const r = await fetch(
    `${integrationOrigins.wafeqApi}/v1/${path}/${encodeURIComponent(invoiceId)}/download/`,
    {
      method: "GET",
      redirect: "manual",
      headers: authHeaders(
        secret["auth_method"] === "oauth"
          ? { kind: "bearer", value: String(secret["access_token"]) }
          : { kind: "apiKey", value: String(secret["api_key"]) },
        approval.organization,
      ),
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!r.ok || !r.headers.get("content-type")?.includes("application/pdf"))
    throw new Error("النسخة الرسمية غير متاحة من وافق؛ لم تُنشأ نسخة بديلة");
  if (Number(r.headers.get("content-length")) > 2_000_000) {
    await r.body?.cancel();
    throw new Error("النسخة الرسمية تتجاوز حد التنزيل");
  }
  const reader = r.body?.getReader();
  if (!reader) throw new Error("النسخة الرسمية غير متاحة");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 2_000_000) throw new Error("النسخة الرسمية تتجاوز حد التنزيل");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const bytes = Buffer.concat(chunks);
  if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new Error("النسخة الرسمية غير صالحة");
  const current = await phase2Access(actor, org, connection, scope);
  await phase2ReadCheck(actor, org, connection, current, resource, scope);
  if (
    scopedRead(current, connection, resource).id !== approval.id ||
    current["revision"] !== secret["revision"] ||
    current["wafeq_organization_id"] !== secret["wafeq_organization_id"]
  )
    throw new Error("تغير التصريح أثناء التنزيل");
  const finalDocs = await phase2Documents(actor, org, connection, studentId);
  if (!documentList(finalDocs).some((i) => i["id"] === invoiceId))
    throw new Error("تغيرت صلاحية المستند أثناء التنزيل");
  return {
    base64: bytes.toString("base64"),
    filename: `${invoiceId}.pdf`,
    official: true,
  };
}
export async function phase2InvoiceDetail(
  actor: string,
  org: string,
  connection: string,
  studentId: string,
  invoiceId: string,
) {
  const allowed = await phase2Documents(actor, org, connection, studentId);
  const original = allowed.invoices.find((i) => i["id"] === invoiceId);
  if (!original) throw new Error("المستند خارج نطاق الطالب أو غير مسموح بعرضه");
  const scope: Phase2Scope = { student: studentId, action: "read" };
  const detail = (
    await phase2Read(actor, org, connection, "invoices", "invoices", {}, invoiceId, scope)
  )[0];
  if (
    !detail ||
    detail["id"] !== invoiceId ||
    String(p2Row(detail["contact"])["id"] ?? detail["contact"]) !==
      String(p2Row(original["contact"])["id"] ?? original["contact"]) ||
    String(p2Row(detail["branch"])["id"] ?? detail["branch"]) !==
      String(p2Row(original["branch"])["id"] ?? original["branch"]) ||
    (allowed.family && !familyIssuedDocument(detail))
  )
    throw new Error("تغير نطاق المستند أثناء القراءة");
  const final = await phase2Documents(actor, org, connection, studentId);
  const current = final.invoices.find((i) => i["id"] === invoiceId);
  const finalSecret = await phase2Access(actor, org, connection, scope);
  if (
    !current ||
    String(p2Row(detail["branch"])["id"] ?? detail["branch"]) !==
      String(p2Row(current["branch"])["id"] ?? current["branch"]) ||
    String(p2Row(detail["contact"])["id"] ?? detail["contact"]) !==
      String(p2Row(current["contact"])["id"] ?? current["contact"])
  )
    throw new Error("تغيرت صلاحية المستند أثناء القراءة");
  return {
    ...detail,
    _display_branch: current["_display_branch"],
    _display_source: current["_display_source"],
    _branch_evidence: current["_branch_evidence"],
  };
}

export async function phase2Suppliers(
  actor: string,
  org: string,
  connection: string,
  query: string,
) {
  const contacts = await phase2Read(actor, org, connection, "contacts", "suppliers", {
    is_supplier: "true",
  });
  const q = query.trim().toLocaleLowerCase();
  const suppliers = contacts.filter(
    (c) =>
      c["is_supplier"] === true &&
      (!q ||
        ["name", "external_id", "code"].some((k) =>
          String(c[k] ?? "")
            .toLocaleLowerCase()
            .includes(q),
        )),
  );
  return {
    suppliers: suppliers
      .slice(0, 50)
      .map((c) =>
        Object.fromEntries(
          ["id", "name", "external_id", "code", "is_supplier", "address", "phone", "email"].map(
            (k) => [k, c[k] ?? null],
          ),
        ),
      ),
    total: suppliers.length,
    completeRead: true,
    noProviderWrites: true,
  };
}
export async function phase2DocumentDetail(
  actor: string,
  org: string,
  connection: string,
  studentId: string,
  id: string,
  kind: "credit" | "payment",
) {
  const allowed = await phase2Documents(actor, org, connection, studentId);
  const list = kind === "credit" ? allowed.credits : allowed.payments;
  if (!list.some((d) => d["id"] === id)) throw new Error("المستند خارج نطاق الطالب");
  const scope: Phase2Scope = { student: studentId, action: "read" };
  const detail = (
    await phase2Read(
      actor,
      org,
      connection,
      kind === "credit" ? "credit-notes" : "payments",
      kind === "credit" ? "creditNotes" : "payments",
      kind === "payment" ? { expand: "contact,paid_through_account,journal" } : {},
      id,
      scope,
    )
  )[0];
  const current = await phase2Documents(actor, org, connection, studentId);
  const original = (kind === "credit" ? current.credits : current.payments).find(
    (d) => d["id"] === id,
  );
  if (
    !detail ||
    !original ||
    detail["id"] !== id ||
    String(p2Row(detail["contact"])["id"] ?? detail["contact"]) !==
      String(p2Row(original["contact"])["id"] ?? original["contact"])
  )
    throw new Error("تغيرت ملكية المستند أثناء القراءة");
  if (
    kind === "credit" &&
    (String(p2Row(detail["branch"])["id"] ?? detail["branch"]) !==
      String(p2Row(original["branch"])["id"] ?? original["branch"]) ||
      (current.family && !familyIssuedDocument(detail)))
  )
    throw new Error("المستند خارج نطاق الطالب");
  if (
    kind === "payment" &&
    !readableStudentPayment(
      detail,
      String(p2Row(original["contact"])["id"] ?? original["contact"]),
      current.invoices,
      current.family,
      String((await phase2Access(actor, org, connection, scope))["wafeq_organization_id"]),
    )
  )
    throw new Error("المستند خارج نطاق الطالب");
  return detail;
}
