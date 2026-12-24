/** Client-only vocabulary; never import the server connector here. */
export const WAFEQ_LOGO = "/wafeq-logo.svg";
export const STATUS_LABELS = {
  disconnected: "غير متصل",
  pending: "بانتظار التحقق",
  connected: "متصل",
  invalid: "بيانات اتصال غير صالحة",
  insufficient: "صلاحيات غير كافية",
  disabled: "معطّل",
  archived: "مؤرشف",
} as const;
export type WafeqStatus = keyof typeof STATUS_LABELS;
export const RESOURCE_LABELS = {
  organization: "المنشأة الحالية",
  organizations: "المنشآت",
  branches: "الفروع",
  accounts: "الحسابات",
  bankAccounts: "الحسابات البنكية",
  paymentAccounts: "حسابات السداد",
  costCenters: "مراكز التكلفة",
  taxRates: "الضرائب",
  customers: "العملاء",
  suppliers: "الموردون",
  items: "الخدمات والبنود",
  financial_settings: "الإعدادات المالية",
  invoices: "الفواتير",
  payments: "المدفوعات",
  creditNotes: "الإشعارات الدائنة",
  debitNotes: "الإشعارات المدينة",
  bills: "فواتير الموردين",
  expenses: "المصروفات",
  purchaseOrders: "أوامر الشراء",
  journals: "القيود",
} as const;
export type WafeqResource = keyof typeof RESOURCE_LABELS;
export const REFERENCE_KEYS: Record<WafeqResource, string> = {
  organization: "organizations",
  organizations: "organizations",
  branches: "branches",
  accounts: "accounts",
  bankAccounts: "bank_accounts",
  paymentAccounts: "payment_accounts",
  costCenters: "cost_centers",
  taxRates: "tax_rates",
  customers: "customers",
  suppliers: "suppliers",
  items: "items",
  financial_settings: "financial_settings",
  invoices: "invoices",
  payments: "payments",
  creditNotes: "credit_notes",
  debitNotes: "debit_notes",
  bills: "bills",
  expenses: "expenses",
  purchaseOrders: "purchase_orders",
  journals: "manual_journals",
};
export type MappingKind =
  | "revenue"
  | "payment"
  | "expense"
  | "tax"
  | "customer"
  | "service"
  | "credit"
  | "obligation"
  | "discount"
  | "receivable";
export type MappingField = {
  key: string;
  label: string;
  resource: WafeqResource;
  required?: boolean;
  classifications?: readonly string[];
  accountTypes?: readonly string[];
  taxTypes?: readonly string[];
};
export const MAPPING_FIELDS: Record<MappingKind, readonly MappingField[]> = {
  revenue: [
    {
      key: "account_id",
      label: "حساب الإيراد",
      resource: "accounts",
      required: true,
      classifications: ["REVENUE"],
    },
    { key: "item_id", label: "الخدمة", resource: "items" },
    {
      key: "tax_rate_id",
      label: "الضريبة العامة للخدمة وغير السعوديين",
      resource: "taxRates",
      taxTypes: ["SALES", "OUT_OF_SCOPE"],
    },
    {
      key: "citizen_tax_rate_id",
      label: "ضريبة الرسوم الدراسية للمواطن المستحق",
      resource: "taxRates",
      taxTypes: ["SALES"],
    },
  ],
  payment: [
    {
      key: "account_id",
      label: "حساب السداد",
      resource: "paymentAccounts",
      required: true,
    },
  ],
  expense: [
    {
      key: "account_id",
      label: "حساب المصروف",
      resource: "accounts",
      required: true,
      classifications: ["EXPENSE"],
    },
    {
      key: "tax_rate_id",
      label: "ضريبة الشراء",
      resource: "taxRates",
      taxTypes: ["PURCHASES", "REVERSE_CHARGE", "OUT_OF_SCOPE"],
    },
    { key: "bill_id", label: "فاتورة المورد الأصلية", resource: "bills" },
    { key: "contact_id", label: "المورد الرسمي", resource: "suppliers" },
  ],
  tax: [
    {
      key: "tax_rate_id",
      label: "الضريبة الرسمية",
      resource: "taxRates",
      required: true,
      taxTypes: ["SALES", "OUT_OF_SCOPE"],
    },
  ],
  customer: [
    {
      key: "contact_id",
      label: "العميل الرسمي",
      resource: "customers",
      required: true,
    },
  ],
  service: [
    {
      key: "item_id",
      label: "الخدمة الرسمية",
      resource: "items",
      required: true,
    },
  ],
  credit: [
    {
      key: "credit_note_id",
      label: "الإشعار الدائن الأصلي",
      resource: "creditNotes",
      required: true,
    },
  ],
  obligation: [
    {
      key: "invoice_id",
      label: "الفاتورة الأصلية للمستحق",
      resource: "invoices",
      required: true,
    },
  ],
  discount: [
    {
      key: "account_id",
      label: "حساب الخصم من الإيراد",
      resource: "accounts",
      required: true,
      classifications: ["REVENUE"],
    },
    {
      key: "tax_rate_id",
      label: "ضريبة الخصم",
      resource: "taxRates",
      taxTypes: ["SALES", "OUT_OF_SCOPE"],
    },
  ],
  receivable: [
    {
      key: "account_id",
      label: "حساب ذمم الأرصدة الافتتاحية",
      resource: "accounts",
      required: true,
      classifications: ["ASSET"],
      accountTypes: ["ACCOUNTS_RECEIVABLE"],
    },
  ],
};
export const MAPPING_LABELS: Record<MappingKind, string> = {
  revenue: "الإيرادات والرسوم",
  payment: "طرق السداد",
  expense: "المصروفات",
  tax: "الضرائب",
  customer: "العملاء",
  service: "الخدمات",
  credit: "ربط الرصيد الدائن",
  obligation: "ربط المستحق بفاتورته",
  discount: "الخصومات",
  receivable: "ذمم الأرصدة الافتتاحية",
};
export const POLICY_LABELS = {
  D01: "المنشأة القانونية لكل مجموعة/مدرسة وعدد منشآت وافق",
  D02: "هل العميل المحاسبي ولي الأمر أم الطالب؟",
  D03: "هل المبيعات B2B أم B2C أم كلاهما؟ ومن يتحمل إصدار الفاتورة؟",
  D04: "الحسابات: إيراد دراسة/نقل، ذمة، نقدية، شبكة، بنك، خصومات، عهد، مصروفات",
  D05: "معدل ونوع الضريبة لكل خدمة/خصم وشمول السعر بالضريبة",
  D06: "متى تكون الفاتورة Draft/FINALIZED ومتى تُرسل للضريبة؟",
  D07: "معالجة الإعفاء والمبلغ الصفري",
  D08: "معالجة الخصومات المتعددة والضرائب المختلفة",
  D09: "الأرصدة الافتتاحية الموجودة مسبقًا في وافق",
  D10: "سياسة الدفعات المقدمة والأرصدة الدائنة",
  D11: "دورة إلغاء السداد والاسترداد والمستندات الضريبية الصادرة",
  D12: "حساب العهدة: Employee advance/Cash clearing/غيره",
  D13: "أي مشتريات تكون Bill وما يكون Expense وما يبدأ Purchase order",
  D14: "هل يرسل وافق الفاتورة بالبريد أم يكتفي ركاز بالسند الداخلي؟",
  D15: "مستوى البيانات والمرفقات المسموح إرسالها",
  D16: "هل الترحيل تلقائي أم بمراجعة لكل دفعة/مورد؟",
  D17: "أسلوب ترقيم المستندات داخل وافق ومنع تعارض الأرقام",
  D18: "الفترات المالية المغلقة وعلاقتها بالأعوام الدراسية المغلقة",
  D19: "من يملك `approve` لاعتماد الحوالة اليدوية فعليًا؟",
  D20: "هل `pc_disb_commission` إلزامي قبل `pc_disb_pay`؟",
  D21: "متى يُعترف بالإيراد، وهل الانسحاب/بدء النقل يستلزمان تجزئة؟",
  D22: "كيف تعالج عمولات البنك والمبالغ غير الموزعة وفروق المطابقة؟",
  D23: "هل مشتريات الموظف `own_funds` التزام مستحق له أم مصروف مدفوع؟",
} as const;
export type PolicyCode = keyof typeof POLICY_LABELS;
export const OPERATION_LABELS: Record<string, string> = {
  blocked: "محظور",
  pending: "بانتظار المعالجة",
  queued: "في الطابور",
  sending: "قيد الإرسال",
  sent: "أُرسل",
  confirmed: "مؤكد",
  succeeded: "ناجح",
  failed: "فشل",
  rejected: "مرفوض",
  unknown: "نتيجة غير معروفة — مطابقة مطلوبة",
  needs_review: "يحتاج مراجعة",
  resolved: "تمت المعالجة",
  open: "مفتوح",
  disabled: "معطّل",
};

export const TECHNICAL_SECTIONS = [
  { value: "overview", label: "نظرة عامة على الاتصال" },
  { value: "connection", label: "إعدادات الاتصال" },
  { value: "schools", label: "ربط المنشآت والمدارس" },
];
export const FINANCE_SECTIONS = [
  { value: "overview", label: "النظرة العامة المالية" },
  { value: "accounts", label: "الحسابات ومراكز التكلفة" },
  { value: "customers", label: "العملاء والخدمات والرسوم" },
  { value: "payments", label: "طرق السداد والضرائب" },
  { value: "policies", label: "السياسات المحاسبية" },
  { value: "sync", label: "المزامنة والمطابقة المحاسبية" },
  { value: "operations", label: "العمليات والترحيل المحاسبي" },
  { value: "audit", label: "سجل التدقيق المالي" },
];
export type WafeqFilters = {
  wf_step?: string;
  wf_payment?: string;
  wf_outlet?: string;
  wf_connection?: string;
  wf_detail?: string;
  wf_tab?: string;
  wf_school?: string;
  wf_from?: string;
  wf_to?: string;
  wf_operation?: string;
  wf_offset?: string;
  wf_q?: string;
  wf_filter?: string;
  wf_doc_q?: string;
  wf_doc_type?: string;
  wf_doc_school?: string;
  wf_doc_student?: string;
  wf_doc_status?: string;
  wf_doc_from?: string;
  wf_doc_to?: string;
  wf_doc_reconciliation?: string;
  wf_doc_scope?: string;
  wf_doc_sort?: string;
};
export function wafeqSearch(s: Record<string, unknown>): WafeqFilters {
  const values = typeof s["wf_step"] === "number" ? { ...s, wf_step: String(s["wf_step"]) } : s;
  return Object.fromEntries(
    [
      "wf_step",
      "wf_payment",
      "wf_outlet",
      "wf_connection",
      "wf_detail",
      "wf_tab",
      "wf_school",
      "wf_from",
      "wf_to",
      "wf_operation",
      "wf_offset",
      "wf_q",
      "wf_filter",
      "wf_doc_q",
      "wf_doc_type",
      "wf_doc_school",
      "wf_doc_student",
      "wf_doc_status",
      "wf_doc_from",
      "wf_doc_to",
      "wf_doc_reconciliation",
      "wf_doc_scope",
      "wf_doc_sort",
    ].flatMap((k) => (typeof values[k] === "string" && values[k] ? [[k, values[k]]] : [])),
  );
}
export function wafeqDestination(tab: string | undefined): "technical" | "financial" {
  return tab &&
    [
      ...FINANCE_SECTIONS.map((x) => x.value),
      "contacts",
      "services",
      "receipts",
      "setup",
      "tax",
    ].includes(tab) &&
    tab !== "overview"
    ? "financial"
    : "technical";
}
export const POLICY_GROUPS: { label: string; codes: PolicyCode[] }[] = [
  { label: "سياسات العملاء", codes: ["D01", "D02", "D03", "D15"] },
  { label: "سياسات الفوترة", codes: ["D06", "D07", "D08", "D14", "D17"] },
  { label: "سياسات الإيرادات", codes: ["D21"] },
  { label: "سياسات التحصيل", codes: ["D19", "D22"] },
  { label: "سياسات الضرائب", codes: ["D05"] },
  { label: "سياسات الأرصدة السابقة والدائنة", codes: ["D09", "D10"] },
  { label: "سياسات الإلغاء والاسترداد", codes: ["D11"] },
  {
    label: "سياسات المشتريات والمصروفات",
    codes: ["D04", "D12", "D13", "D20", "D23"],
  },
  { label: "سياسات الترحيل المحاسبي", codes: ["D16"] },
  { label: "سياسات الفترات المالية", codes: ["D18"] },
];
