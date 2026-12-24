import { createIsolatedProvider } from "./wafeq/isolated-provider";
import { dispatchFinancial, recoverFinancial, type DispatchRequest } from "./wafeq/worker";
import { resolveSourceTax } from "./wafeq/tax";
import {
  matchStudent,
  studentContactPayload,
  supplierContactPayload,
  verifyPhase2Items,
  phase2Term,
  type P2Row,
} from "./wafeq-phase2";
import {
  distributeDiscount,
  phase2CreditPreview,
  verifyContactReadback,
} from "./wafeq-phase2-invoice.server";
import { WAFEQ_PHASE2_ITEMS, WAFEQ_ORIGINAL_TERM } from "./wafeq-phase2-map";
/** All values are labeled synthetic and invocation-local; NEVER uses external transport or business tables. */
export async function simulatePhase2Acceptance() {
  const organization = "isolated-phase2",
    provider = createIsolatedProvider(),
    results: { name: string; passed: boolean }[] = [];
  const record = (name: string, passed: boolean) => results.push({ name, passed });
  const student: P2Row = {
    student_number: "000158",
    name: "طالب محاكاة المرحلة الثانية",
    national_id: "1000000001",
    address: "عنوان اصطناعي",
    guardian_name: "ولي أمر اصطناعي",
    guardian_national_id: "1000000002",
    phone: "0500000000",
  };
  const field: P2Row = {
    id: "cf_student",
    name_ar: "رقم الطالب",
    apply_to: ["CONTACTS"],
    config: { field_type: "TEXT" },
    is_active: true,
  };
  const request = (
    kind: DispatchRequest["kind"],
    payload: P2Row,
    idempotencyKey: string,
  ): DispatchRequest => ({
    kind,
    payload,
    idempotencyKey,
    organization,
    method: "POST",
  });
  const contact = request(
    "contact",
    studentContactPayload(student, field),
    "00000000-0000-4000-8000-000000000001",
  );
  const first = await dispatchFinancial(provider, contact),
    second = await dispatchFinancial(provider, contact);
  const readback = await provider.retrieve(
    "contact",
    String(first.result["documentId"]),
    organization,
  );
  record(
    "الطالب 000158 وحفظ المرجعين دون فقد الأصفار",
    !!readback && verifyContactReadback(student, readback, String(field["id"])),
  );
  record(
    "منع تكرار الإنشاء وإعادة الطلب",
    first.outcome === "succeeded" && second.result["documentId"] === first.result["documentId"],
  );
  const parallel = await Promise.all([
    dispatchFinancial(provider, contact),
    dispatchFinancial(provider, contact),
  ]);
  record(
    "الطلبات المتزامنة تحفظ عميلًا واحدًا",
    parallel.every((p) => p.result["documentId"] === first.result["documentId"]),
  );
  record(
    "منع تعارض العميل القديم بالهوية",
    matchStudent(student, [{ ...readback, external_id: "another" }], true, field).state ===
      "conflict",
  );
  record(
    "منع تعدد نتائج المرجع",
    matchStudent(student, [readback!, readback!], true, field).state === "conflict",
  );
  record(
    "انتقال الطالب لا يغير حسابه أو مستنداته",
    matchStudent(
      { ...student, school_id: "new-school" },
      [readback!],
      true,
      field,
      String(readback!["id"]),
    ).state === "linked",
  );
  record(
    "نقص البيانات يمنع الربط",
    matchStudent({ ...student, phone: "" }, [], true, field).state === "incomplete",
  );
  record(
    "غياب حقل رقم الطالب يمنع اكتمال الربط",
    matchStudent(student, [], true).state === "review",
  );
  record(
    "فشل القراءة لا يعني غياب العميل",
    matchStudent(student, [], false, field).state === "review",
  );
  const supplier = await dispatchFinancial(
    provider,
    request(
      "contact",
      supplierContactPayload("مورد محاكاة مستقل"),
      "00000000-0000-4000-8000-000000000002",
    ),
  );
  record("إنشاء المورد دون بيانات ولي أمر", supplier.outcome === "succeeded");
  record(
    "اختبار خريطة 64 صنفًا ببيانات محاكاة",
    verifyPhase2Items(
      WAFEQ_PHASE2_ITEMS.map((i) => ({
        id: i.wafeq_item_id,
        sku: i.sku,
        is_active: true,
      })),
    ).every((i) => i.state === "verified"),
  );
  const termField = {
    id: WAFEQ_ORIGINAL_TERM.wafeq_custom_field_id,
    apply_to: ["SALES"],
    config: {
      field_type: "SELECT",
      metadata: { choices: WAFEQ_ORIGINAL_TERM.choices },
    },
  };
  record(
    "فصل ثالث غير مفعّل لا يُستخدم تلقائيًا",
    !phase2Term(termField, 3, [1, 2]) && !!phase2Term(termField, 3, [1, 2, 3]),
  );
  const service = {
    tax_schema_version: 2,
    tax_rate_id: "tax15",
    citizen_tax_rate_id: "tax0",
    citizen_exemption_reason: "VATEX-SA-EDU",
  };
  const identity = {
    tax_citizenship: "saudi",
    tax_identity_verified: true,
    tax_identity_verified_at: "2026-12-15",
  };
  const tuition = resolveSourceTax({ ...identity, kind: "tuition" }, service, "student"),
    transport = resolveSourceTax({ ...identity, kind: "transport" }, service, "student");
  record(
    "رسوم سعودي مؤهلة صفر ونقل بتصنيف مستقل",
    tuition.decision?.taxRateId === "tax0" &&
      tuition.decision.exemptionReason === "VATEX-SA-EDU" &&
      transport.decision?.taxRateId === "tax15",
  );
  record(
    "غياب سبب التعليم يمنع الإرسال",
    resolveSourceTax(
      { ...identity, kind: "tuition" },
      { ...service, citizen_exemption_reason: "" },
      "student",
    ).blockers.includes("citizen_education_reason_required"),
  );
  record(
    "توزيع الخصم الثابت والنسبي يحفظ الإجمالي",
    distributeDiscount(["100.00", "100.00"], {
      kind: "fixed",
      value: "20.00",
    }).join() === "10.00,10.00" &&
      distributeDiscount(["100.00", "100.00"], {
        kind: "percent",
        value: "10.00",
      }).join() === "10.00,10.00",
  );
  const invoice = request(
    "invoice",
    {
      status: "DRAFT",
      contact: readback!["id"],
      branch: "synthetic-branch",
      currency: "SAR",
      invoice_date: "2026-12-15",
      invoice_due_date: "2026-12-31",
      invoice_number: "SYN-P2-000158",
      external_id: "synthetic:invoice:000158:term1",
      tax_amount_type: "TAX_EXCLUSIVE",
      custom_fields: phase2Term(termField, 1, [1, 2]),
      line_items: [
        {
          item: WAFEQ_PHASE2_ITEMS[0]!.wafeq_item_id,
          description: "رسوم محاكاة",
          quantity: 1,
          unit_amount: "100.00",
          tax_rate: "tax0",
          tax_exemption_reason: "VATEX-SA-EDU",
        },
      ],
    },
    "00000000-0000-4000-8000-000000000003",
  );
  const inv = await dispatchFinancial(provider, invoice),
    repeated = await dispatchFinancial(provider, invoice);
  const saved = await provider.retrieve("invoice", String(inv.result["documentId"]), organization);
  record(
    "إنشاء مسودة واحدة بسعر ركاز والفرع والفصل",
    inv.outcome === "succeeded" &&
      saved?.["status"] === "DRAFT" &&
      repeated.result["documentId"] === inv.result["documentId"],
  );
  const recovered = await recoverFinancial(provider, invoice);
  record(
    "استعادة نتيجة الطلب دون إعادة إنشاء",
    recovered.result["documentId"] === inv.result["documentId"],
  );
  const original: P2Row = { ...saved, status: "SENT", amount: "100.00" },
    originalCopy = JSON.stringify(original);
  const credit = phase2CreditPreview(
    original,
    "10.00",
    "خصم محاكاة لاحق",
    "2026-12-15",
    "SYN-CN-000158",
  );
  const note = await dispatchFinancial(
    provider,
    request("credit", credit.payload, "00000000-0000-4000-8000-000000000004"),
  );
  record(
    "إشعار دائن مرتبط بالأصل دون تعديل الأصل أو الضريبة",
    note.outcome === "succeeded" &&
      credit.originalInvoiceId === original["id"] &&
      JSON.stringify(original) === originalCopy &&
      (credit.payload["line_items"] as P2Row[])[0]?.["tax_exemption_reason"] === "VATEX-SA-EDU",
  );
  return {
    results,
    isolated: true,
    providerWrites: 0,
    realProviderAcceptance: false,
  };
}
