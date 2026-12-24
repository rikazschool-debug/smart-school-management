/** Typed policy fields do not set defaults or approve management decisions. */
import type { PolicyCode } from "./wafeq-model";
export interface PolicyField {
  key: string;
  label: string;
  choices?: readonly string[];
  boolean?: boolean;
  account?: boolean;
  item?: boolean;
}
export const POLICY_FIELDS: Record<PolicyCode, readonly PolicyField[]> = {
  D01: [
    {
      key: "organization_model",
      label: "نموذج المنشآت",
      choices: ["single", "multiple"],
    },
  ],
  D02: [
    {
      key: "customer_type",
      label: "العميل المحاسبي",
      choices: ["student", "guardian", "sponsor"],
    },
  ],
  D03: [
    {
      key: "invoice_type",
      label: "نوع الفاتورة",
      choices: ["standard", "simplified"],
    },
    {
      key: "payment_method",
      label: "طريقة سداد الفاتورة المبسطة",
      choices: ["cash", "mada", "credit_card", "electronic", "bank"],
    },
  ],
  D04: [
    { key: "currency", label: "رمز العملة المعتمد (ثلاثة أحرف)" },
    {
      key: "intercompany_approved",
      label: "اعتماد خرائط تسوية بين منشآت متعددة",
      boolean: true,
    },
  ],
  D05: [
    {
      key: "item_id",
      label: "الصنف الذي يسري عليه احتساب الضريبة (اتركه فقط لسياسة المدرسة العامة)",
      item: true,
    },
    {
      key: "tax_amount_type",
      label: "علاقة المبلغ بالضريبة",
      choices: ["TAX_INCLUSIVE", "TAX_EXCLUSIVE"],
    },
  ],
  D06: [
    { key: "fee_period", label: "فترة الفوترة", choices: ["annual", "term"] },
    {
      key: "issue_mode",
      label: "حالة الإصدار المعتمدة",
      choices: ["draft_only", "review_before_issue"],
    },
  ],
  D07: [{ key: "zero_invoice", label: "السماح بمستند صفر أو إعفاء", boolean: true }],
  D08: [
    {
      key: "discount_mode",
      label: "مصدر الخصومات",
      choices: ["approved_rikaz_source"],
    },
  ],
  D09: [
    {
      key: "opening_mode",
      label: "معالجة الرصيد السابق",
      choices: ["linked_existing", "approved_opening_journal"],
    },
    {
      key: "debit_account",
      label: "الحساب المدين للقيد الافتتاحي",
      account: true,
    },
    {
      key: "credit_account",
      label: "الحساب الدائن للقيد الافتتاحي",
      account: true,
    },
    { key: "opening_date", label: "تاريخ القيد الافتتاحي المعتمد" },
  ],
  D10: [
    {
      key: "credit_mode",
      label: "معالجة الرصيد الدائن",
      choices: ["apply", "refund", "liability"],
    },
    {
      key: "remainder_mode",
      label: "معالجة المبلغ غير المخصص",
      choices: ["advance", "unallocated"],
    },
  ],
  D11: [
    {
      key: "correction_mode",
      label: "المستند التصحيحي",
      choices: ["credit_note", "debit_note"],
    },
  ],
  D12: [
    {
      key: "custody_mode",
      label: "تصنيف حساب العهدة",
      choices: ["employee_advance", "cash_clearing"],
    },
    { key: "debit_account", label: "حساب مدين تمويل العهدة", account: true },
    { key: "credit_account", label: "حساب دائن تمويل العهدة", account: true },
    {
      key: "settlement_debit_account",
      label: "حساب مدين تسوية العهدة",
      account: true,
    },
    {
      key: "settlement_credit_account",
      label: "حساب دائن تسوية العهدة",
      account: true,
    },
  ],
  D13: [
    {
      key: "document_type",
      label: "مستند المشتريات",
      choices: ["bill", "expense"],
    },
  ],
  D14: [
    {
      key: "send_invoice_email",
      label: "إرسال الفاتورة بالبريد عبر وافق",
      boolean: true,
    },
  ],
  D15: [
    {
      key: "send_attachments",
      label: "السماح بإرسال المرفقات المعتمدة",
      boolean: true,
    },
    {
      key: "data_level",
      label: "مستوى البيانات المسموح",
      choices: ["minimum_required", "approved_fields_only"],
    },
  ],
  D16: [
    {
      key: "approval_rule",
      label: "مرجع اعتماد المصروف",
      choices: ["approved_source_only"],
    },
  ],
  D17: [
    { key: "invoice_prefix", label: "بادئة رقم فاتورة العميل" },
    { key: "bill_prefix", label: "بادئة فاتورة المورد" },
    { key: "credit_note_prefix", label: "بادئة الإشعار الدائن" },
    { key: "debit_note_prefix", label: "بادئة الإشعار المدين" },
    { key: "purchase_order_prefix", label: "بادئة أمر الشراء" },
  ],
  D18: [
    {
      key: "period_open",
      label: "الفترة المالية معتمدة ومفتوحة",
      boolean: true,
    },
  ],
  D19: [
    {
      key: "transfer_approver",
      label: "صلاحية اعتماد الحوالة",
      choices: ["delegated_accountant", "owner_only"],
    },
  ],
  D20: [
    {
      key: "commission_required",
      label: "تعميد الصرف مطلوب قبل المعاينة المالية",
      boolean: true,
    },
  ],
  D21: [
    {
      key: "recognition_mode",
      label: "توقيت الاعتراف بالإيراد",
      choices: ["approved_obligation", "service_period"],
    },
    {
      key: "withdrawal_proration",
      label: "السماح بتجزئة الانسحاب وفق قرار الإدارة",
      boolean: true,
    },
  ],
  D22: [
    {
      key: "difference_mode",
      label: "معالجة العمولات والفروقات",
      choices: ["review_only", "approved_separate_accounts"],
    },
    { key: "fees_account", label: "حساب العمولات المعتمد", account: true },
    {
      key: "unallocated_mode",
      label: "مستند المبلغ غير المخصص",
      choices: ["credit_note"],
    },
  ],
  D23: [
    {
      key: "reimbursement_policy",
      label: "شراء الموظف بماله",
      choices: ["approved_reimbursement", "liability_pending_payment"],
    },
  ],
};
export const POLICY_CHOICES: Record<string, string> = {
  draft_only: "مسودة فقط",
  review_before_issue: "مراجعة قبل الإصدار",
  employee_advance: "سلفة موظف",
  cash_clearing: "مقاصة نقدية",
  minimum_required: "الحد الأدنى اللازم",
  approved_fields_only: "حقول معتمدة فقط",
  delegated_accountant: "المحاسب المفوض بصلاحية مستقلة",
  owner_only: "مدير النظام فقط",
  approved_obligation: "المستحق المعتمد",
  service_period: "فترة تقديم الخدمة",
  review_only: "مراجعة دون تسوية تلقائية",
  approved_separate_accounts: "حسابات فروقات معتمدة منفصلة",
  single: "منشأة واحدة",
  multiple: "عدة منشآت",
  student: "الطالب",
  guardian: "ولي الأمر",
  sponsor: "الجهة الراعية",
  standard: "فاتورة عادية",
  simplified: "فاتورة مبسطة",
  cash: "نقد",
  mada: "شبكة",
  credit_card: "بطاقة ائتمان",
  electronic: "إلكتروني",
  bank: "حوالة بنكية",
  TAX_INCLUSIVE: "شامل الضريبة",
  TAX_EXCLUSIVE: "غير شامل الضريبة",
  annual: "سنوية",
  term: "فصلية",
  approved_rikaz_source: "الخصومات المعتمدة في ركاز",
  linked_existing: "ربط مستند سابق دون إيراد جديد",
  approved_opening_journal: "قيد افتتاحي يعتمد منفصلًا",
  apply: "تطبيق على مستحق",
  refund: "استرداد",
  liability: "التزام دائن",
  credit_note: "إشعار دائن",
  debit_note: "إشعار مدين",
  retain_original_documents: "الإبقاء على المستندات الأصلية",
  approved_intercompany: "تسوية بين منشآت تعتمد منفصلًا",
  bill: "فاتورة مورد",
  expense: "مصروف مباشر",
  approved_source_only: "المصدر المعتمد فقط",
  verify_before_resend: "التحقق قبل أي إعادة إرسال",
  school_mapping: "ربط المدرسة",
  approved_document_mapping: "ربط المستند المعتمد",
  manual_readonly: "مزامنة يدوية للقراءة",
  approved_future_worker: "عامل مستقبلي يحتاج اعتمادًا مستقلًا",
  approved_reimbursement: "استرداد موظف معتمد",
  liability_pending_payment: "التزام حتى سداد الموظف",
};
export function makePolicyValue(
  code: PolicyCode,
  values: Record<string, unknown>,
  decision: string,
): Record<string, unknown> {
  const output: Record<string, unknown> = { decision: decision.trim() };
  for (const f of POLICY_FIELDS[code]) {
    const v = values[f.key];
    if (v === undefined || v === "") continue;
    if (f.boolean) {
      if (typeof v !== "boolean") throw new Error("invalid_policy_boolean");
    } else if (typeof v !== "string" || v.length > 120 || (f.choices && !f.choices.includes(v)))
      throw new Error("invalid_policy_field");
    if (f.key === "currency" && !/^[A-Z]{3}$/.test(String(v)))
      throw new Error("invalid_policy_currency");
    output[f.key] = v;
  }
  return output;
}
