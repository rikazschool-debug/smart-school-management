/** Explicit, persistent ISOLATED executions. This module has no external write transport. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  phase2Access,
  phase2Students,
  phase2Read,
  phase2PreviewSource,
  type Phase2Scope,
} from "./wafeq-phase2.server";
import {
  studentContactPlan,
  studentNumberField,
  p2Row,
  p2Rows,
  supplierContactPayload,
  type P2Row,
} from "./wafeq-phase2";
import {
  combinePhase2Previews,
  verifyContactReadback,
  type InvoiceLineEdit,
  type InvoiceDiscount,
} from "./wafeq-phase2-invoice.server";
import { createIsolatedProvider } from "./wafeq/isolated-provider";
import { dispatchFinancial, recoverFinancial } from "./wafeq/worker";
import { requestHash, validateContract } from "./wafeq/financial";
export type SimulationOperation =
  "student.create" | "student.repair" | "supplier.create" | "invoice.create" | "credit.create";
export function phase2SimulationSource(value: unknown) {
  const hash = requestHash(value);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
export async function savePhase2Simulation(
  actor: string,
  org: string,
  connection: string,
  student: string | null,
  source: string,
  operation: SimulationOperation,
  request: P2Row,
  result: P2Row,
  scope?: Phase2Scope,
  expected?: P2Row,
) {
  const current = await phase2Access(actor, org, connection, scope),
    secret = expected ?? current;
  if (
    current["wafeq_organization_id"] !== secret["wafeq_organization_id"] ||
    current["revision"] !== secret["revision"]
  )
    throw new Error("تغير الاتصال أثناء المحاكاة");
  const r = await supabaseAdmin.rpc("_wf_p2_sim_save", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _student: student,
    _source: source,
    _operation: operation,
    _organization: String(secret["wafeq_organization_id"]),
    _revision: Number(secret["revision"]),
    _request: request as never,
    _result: { ...result, isolated: true, noProviderWrites: true } as never,
  } as never);
  if (r.error)
    throw new Error(
      "تعذر حفظ المحاكاة؛ تغيّر المصدر أو الصلاحية أو توجد نتيجة سابقة مختلفة. لا تعِد الإرسال",
    );
  return {
    ...p2Row(r.data),
    replayed: p2Row(r.data)["replayed"] === true,
    isolated: true,
    noProviderWrites: true,
  };
}
export async function readPhase2Simulation(
  actor: string,
  org: string,
  connection: string,
  student: string | null,
  source: string,
  operation: SimulationOperation,
) {
  const scope: Phase2Scope | undefined = student
    ? {
        student,
        action: operation.startsWith("student.") ? "reference" : "preview",
      }
    : undefined;
  await phase2Access(actor, org, connection, scope);
  const r = await supabaseAdmin.rpc("_wf_p2_sim_read", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _student: student,
    _source: source,
    _operation: operation,
  } as never);
  if (r.error) throw new Error("تعذر قراءة المحاكاة المصرح بها");
  return r.data ? { ...p2Row(r.data), isolated: true, noProviderWrites: true } : null;
}
/** Existing contacts are copied only into an isolated provider, never written back to Wafeq. */
export async function simulateStudentContactPlan(
  student: P2Row,
  contacts: P2Row[],
  field: P2Row,
  previous?: string,
) {
  const plan = studentContactPlan(student, contacts, true, field, previous);
  if (plan.action === "blocked") throw new Error(plan.match.reason);
  if (plan.action === "reuse")
    return {
      action: "reuse",
      outcome: "succeeded",
      contactId: plan.contactId,
      noProviderWrites: true,
      isolated: true,
      noTrustedLinkSaved: true,
    };
  const organization = "isolated-phase2";
  const provider = createIsolatedProvider(
    contacts.map((c) => ({
      ...c,
      _kind: "contact",
      organization_id: organization,
    })),
  );
  const patch = plan.action === "repair" || plan.action === "update";
  const payload = validateContract("contact", plan.payload!, patch ? "PATCH" : "POST");
  const request = {
    kind: "contact" as const,
    method: patch ? ("PATCH" as const) : ("POST" as const),
    ...(patch ? { documentId: plan.contactId! } : {}),
    payload,
    organization,
    idempotencyKey: phase2SimulationSource([student["id"], student["student_number"], plan.action]),
  };
  const isolatedRequest = provider.request.bind(provider);
  provider.request = async (r) => {
    const prior =
      r.method === "PATCH" ? await provider.retrieve("contact", r.documentId!, organization) : null;
    return isolatedRequest({ ...r, payload: { ...prior, ...r.payload } });
  };
  const dispatched = await dispatchFinancial(provider, request);
  if (dispatched.outcome !== "succeeded") throw new Error("تعذر تنفيذ محاكاة جهة الاتصال");
  const contactId = String(dispatched.result["documentId"]),
    proof = await provider.retrieve("contact", contactId, organization);
  // PATCH models preserve original identity/fields, rather than treating a partial body as a replacement.
  if (!proof || !verifyContactReadback(student, proof, String(field["id"])))
    throw new Error("لم تُثبت المحاكاة تطابق المرجعين والهوية");
  const recovered = await recoverFinancial(provider, request);
  if (recovered.outcome !== "succeeded") throw new Error("تعذر إثبات التعافي دون تكرار");
  return {
    action: plan.action,
    outcome: "succeeded",
    contactId,
    payload,
    originalContactId: plan.action === "create" ? null : plan.contactId,
    dualReferenceVerified: true,
    recovered: true,
    noProviderWrites: true,
    isolated: true,
    noTrustedLinkSaved: true,
  };
}
export async function phase2SimulateStudent(
  actor: string,
  org: string,
  connection: string,
  studentId: string,
) {
  const scope: Phase2Scope = { student: studentId, action: "reference" };
  const initial = await phase2Access(actor, org, connection, scope);
  const roster = await phase2Students(actor, org, connection, 0, "", studentId, scope),
    student = roster.students[0];
  if (!student) throw new Error("الطالب خارج النطاق");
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
  if (!field) throw new Error("يلزم تهيئة حقل رقم الطالب في وافق");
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
  const result = await simulateStudentContactPlan(
    student,
    contacts,
    field,
    student.previous ?? undefined,
  );
  if (result.action === "reuse") {
    const fresh = await phase2Access(actor, org, connection, scope);
    if (
      fresh["revision"] !== initial["revision"] ||
      fresh["wafeq_organization_id"] !== initial["wafeq_organization_id"]
    )
      throw new Error("تغير الاتصال أثناء المحاكاة");
    return result;
  }
  return savePhase2Simulation(
    actor,
    org,
    connection,
    studentId,
    studentId,
    result.action === "create" ? "student.create" : "student.repair",
    result.payload!,
    result,
    scope,
    initial,
  );
}
export async function phase2SimulateSupplier(
  actor: string,
  org: string,
  connection: string,
  name: string,
) {
  const initial = await phase2Access(actor, org, connection);
  const source = phase2SimulationSource(["isolated-supplier", name.trim()]),
    payload = validateContract("contact", {
      ...supplierContactPayload(name),
      external_id: `synthetic:phase2:supplier:${source}`,
    });
  const provider = createIsolatedProvider(),
    request = {
      kind: "contact" as const,
      method: "POST" as const,
      payload,
      organization: "isolated-phase2",
      idempotencyKey: source,
    };
  const first = await dispatchFinancial(provider, request),
    recovery = await recoverFinancial(provider, request);
  if (first.outcome !== "succeeded" || recovery.outcome !== "succeeded")
    throw new Error("تعذر التحقق من محاكاة المورد");
  const saved = await savePhase2Simulation(
    actor,
    org,
    connection,
    null,
    source,
    "supplier.create",
    payload,
    {
      outcome: first.outcome,
      documentId: first.result["documentId"],
      recovered: true,
      noTrustedLinkSaved: true,
    },
    undefined,
    initial,
  );
  return { ...saved, source, outcome: first.outcome };
}
export type MultiInvoiceInput = {
  studentId: string;
  obligationIds: string[];
  edits: InvoiceLineEdit[];
  invoiceDiscount?: InvoiceDiscount | undefined;
};
export async function phase2MultiPreview(
  actor: string,
  org: string,
  connection: string,
  input: MultiInvoiceInput,
) {
  if (
    new Set(input.obligationIds).size !== input.obligationIds.length ||
    input.edits.some((e) => !input.obligationIds.includes(e.obligationId)) ||
    new Set(input.edits.map((e) => e.obligationId)).size !== input.edits.length
  )
    throw new Error("بنود مكررة أو غير مختارة");
  if (input.invoiceDiscount || input.edits.some((e) => e.discount)) {
    const a = await supabaseAdmin.rpc("_wf_p2_authorize", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _student: input.studentId,
      _action: "discount",
    });
    if (a.error) throw new Error("لا تملك صلاحية خصم المبيعات");
  }
  const previews = [];
  for (const id of input.obligationIds)
    previews.push(await phase2PreviewSource(actor, org, connection, input.studentId, id));
  const rates = await phase2Read(actor, org, connection, "tax-rates", "taxRates", {}, undefined, {
    student: input.studentId,
    action: "preview",
  });
  return combinePhase2Previews(previews, input.edits, input.invoiceDiscount, rates);
}
export async function phase2SimulateDraft(
  actor: string,
  org: string,
  connection: string,
  input: MultiInvoiceInput,
) {
  const scope: Phase2Scope = { student: input.studentId, action: "preview" },
    initial = await phase2Access(actor, org, connection, scope);
  const preview = await phase2MultiPreview(actor, org, connection, input);
  if (preview.blockers.length) throw new Error(`المحاكاة ممنوعة: ${preview.blockers.join("، ")}`);
  const payload = validateContract("invoice", preview.payload),
    source = phase2SimulationSource(["invoice", input.studentId, [...input.obligationIds].sort()]);
  const provider = createIsolatedProvider(),
    request = {
      kind: "invoice" as const,
      method: "POST" as const,
      payload,
      organization: "isolated-phase2",
      idempotencyKey: source,
    };
  const first = await dispatchFinancial(provider, request),
    recovery = await recoverFinancial(provider, request);
  if (first.outcome !== "succeeded" || recovery.outcome !== "succeeded")
    throw new Error("تعذر إثبات إنشاء مسودة محاكاة واحدة");
  return savePhase2Simulation(
    actor,
    org,
    connection,
    input.studentId,
    source,
    "invoice.create",
    payload,
    {
      outcome: first.outcome,
      documentId: first.result["documentId"],
      status: "DRAFT",
      recovered: true,
      sourceIds: preview.sourceIds,
    },
    scope,
    initial,
  );
}
