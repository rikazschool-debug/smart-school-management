/** View models for Rikaz-designed documents whose financial facts come only from verified Wafeq reads. */
import { wafeqVisibleReference, wafeqStatementControl } from "./statement";
import { money, moneyText } from "./money";
type Row = Record<string, unknown>;
const row = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.map(row) : []);
const idOf = (v: unknown) => String(row(v)["id"] ?? (typeof v === "string" ? v : ""));
const text = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
export const UNAVAILABLE = "غير متاح من وافق";
export type ReceiptIdentity = {
  student: string | null;
  studentNumber: string | null;
  school: string | null;
  guardianName: string | null;
  guardianId: string | null;
  missing: string[];
  guardianNotice: string | null;
};
/** Display precision only: exact cents, never rounded or inferred. */
export function receiptMoney(value: unknown): string | null {
  try {
    return value == null || value === "" ? null : moneyText(money(value));
  } catch {
    return null;
  }
}
/** Current issued-invoice balance, not the student's historical balance at receipt time. */
export function receiptRemaining(documents: Row | undefined): string | null {
  if (
    !documents ||
    !["invoices", "payments", "credits"].every((key) => Array.isArray(documents[key])) ||
    documents["branchScopeNotice"]
  )
    return null;
  const control = wafeqStatementControl({
    invoices: rows(documents["invoices"]),
    payments: rows(documents["payments"]),
    credits: rows(documents["credits"]),
    paymentError: text(documents["paymentError"]),
    creditError: text(documents["creditError"]),
    paymentScopeNotice: text(documents["paymentScopeNotice"]),
  });
  return control.missing.length ? null : control.totalDue;
}
export type ReceiptSettlement = {
  payerName: string | null;
  method: string | null;
  reference: string | null;
  notes: string | null;
  lines: { description: string; amount: string }[];
};
/** Use the verified frozen settlement payer; never substitute the guardian or collector. */
export function receiptPayerName(payment: Row): string | null {
  return text(row(payment["rikaz_settlement"])["payerName"]) ?? text(payment["payer_name"]);
}
/** Only an exact, confirmed same-student payment link may contribute frozen settlement facts. */
export function receiptSettlement(
  payment: Row,
  collection: Row,
  snapshot: Row,
): ReceiptSettlement | null {
  if (
    ![
      payment["amount"],
      collection["amount"],
      ...rows(snapshot["allocations"]).map((a) => a["amount"]),
    ].every((v) => /^(?:\d+)(?:\.\d{1,2})?$/.test(String(v ?? "")))
  )
    return null;
  if (
    !payment["id"] ||
    collection["wafeq_id"] !== payment["id"] ||
    collection["accounting_confirmed"] !== true ||
    collection["status"] === "reversed" ||
    money(collection["amount"]) !== money(payment["amount"])
  )
    return null;
  const labels: Record<string, string> = {
    tuition: "رسوم دراسية",
    transport: "رسوم مواصلات",
    uniform: "رسوم الزي",
    books: "رسوم الكتب",
  };
  const allocations = rows(snapshot["allocations"]);
  const lines = allocations.map((a) => ({
    description: [
      a["carried"] === true ? "رسوم مرحلة من عام سابق" : null,
      text(a["label"]) ?? labels[String(a["kind"])] ?? "بند رسوم غير مسمى",
      text(a["year"]),
      a["term"] ? `الفصل ${String(a["term"])}` : null,
    ]
      .filter(Boolean)
      .join(" — "),
    amount: moneyText(money(a["amount"])),
  }));
  // Never certify a partial or mismatched local distribution as the allocation of this receipt.
  const credit = row(collection["payload"])["credit_amount"] ?? snapshot["credit_amount"] ?? "0";
  if (!/^\d+(\.\d{1,2})?$/.test(String(credit))) return null;
  const creditAmount = money(credit);
  const providerCredit = rows(payment["credit_notes"]);
  if (
    creditAmount > 0n &&
    (providerCredit.some((c) => receiptMoney(c["amount"]) == null) ||
      providerCredit.reduce((sum, c) => sum + money(c["amount"]), 0n) !== creditAmount)
  )
    return null;
  if (
    allocations.some((a) => a["amount"] == null) ||
    allocations.reduce((total, a) => total + money(a["amount"]), 0n) + creditAmount !==
      money(payment["amount"])
  )
    return null;
  if (creditAmount > 0n)
    lines.push({
      description: "رصيد دائن للطالب — مبلغ زائد عن المخصص للفواتير",
      amount: moneyText(creditAmount),
    });
  return {
    payerName: text(snapshot["payer_name"]) ?? text(row(collection["payload"])["payer_name"]),
    method: text(row(collection["method_snapshot"])["name"]) ?? text(snapshot["method"]),
    reference: text(snapshot["ref"]),
    notes: text(snapshot["notes"]),
    lines,
  };
}
export type OfficialReceipt = {
  confirmed: boolean;
  number: string | null;
  documentId: string | null;
  date: string | null;
  customer: string | null;
  amount: string | null;
  currency: string | null;
  method: string | null;
  allocations: {
    invoice: string;
    amount: string | null;
    description?: string;
  }[];
  payerName: string | null;
  missing: string[];
  settlement?: ReceiptSettlement | null;
  remaining?: string | null;
  identity?: ReceiptIdentity;
};
/** Prefer exact settled fee amounts; otherwise show the linked invoice's descriptions as one allocation, never guessed per-fee amounts. */
export function receiptFeeLines(receipt: OfficialReceipt): {
  description: string;
  amount: string | null;
  source: "settlement" | "invoice" | "unknown";
}[] {
  if (receipt.settlement?.lines.length)
    return receipt.settlement.lines.map((line) => ({
      ...line,
      source: "settlement",
    }));
  if (receipt.allocations.length)
    return receipt.allocations.map((line) => ({
      description: line.description || "لم يرد وصف الرسوم في وافق لهذا الجزء من السداد",
      amount: line.amount,
      source: line.description ? "invoice" : "unknown",
    }));
  return [
    {
      description: "لم يرد بيان يحدد نوع الرسوم لهذا السند من المصدر",
      amount: receipt.amount,
      source: "unknown",
    },
  ];
}
/** A payment is official only with its own id and a posted journal; otherwise the Wafeq number stays empty. */
export function officialReceipt(
  payment: Row | null,
  invoices: Row[],
  _rikazPayer: string | null = null,
): OfficialReceipt {
  const posted = !!payment && !!text(payment["id"]) && !!idOf(payment["journal"]);
  if (!payment || !posted)
    return {
      confirmed: false,
      number: null,
      documentId: null,
      date: null,
      customer: null,
      amount: null,
      currency: null,
      method: null,
      allocations: [],
      payerName: null,
      missing: ["payment_unconfirmed"],
    };
  const account = row(payment["paid_through_account"]);
  const model: OfficialReceipt = {
    confirmed: true,
    documentId: String(payment["id"]),
    number: text(wafeqVisibleReference(payment["payment_number"])),
    date: text(payment["date"]),
    customer: text(row(payment["contact"])["name"]),
    amount: text(payment["amount"]),
    currency: text(payment["currency"]),
    method: text(account["name_ar"]) ?? text(account["name"]) ?? text(account["name_en"]),
    allocations: rows(payment["invoice_payments"]).map((a) => {
      const id = idOf(a["invoice"]);
      const invoice = invoices.find((i) => i["id"] === id);
      const descriptions = rows(invoice?.["line_items"] ?? row(a["invoice"])["line_items"])
        .map((l) => text(l["description"]))
        .filter(Boolean)
        .join("؛ ");
      return {
        invoice:
          text(
            wafeqVisibleReference(
              row(a["invoice"])["invoice_number"] ?? invoice?.["invoice_number"],
            ),
          ) ?? UNAVAILABLE,
        amount: text(a["amount"]),
        ...(descriptions ? { description: descriptions } : {}),
      };
    }),
    payerName: receiptPayerName(payment),
    missing: [],
    settlement: (payment["rikaz_settlement"] as ReceiptSettlement | null) ?? null,
    ...(payment["rikaz_identity"]
      ? { identity: payment["rikaz_identity"] as ReceiptIdentity }
      : {}),
  };
  for (const [key, value] of [
    ["number", model.number],
    ["date", model.date],
    ["customer", model.customer],
    ["amount", model.amount],
    ["currency", model.currency],
    ["method", model.method],
  ] as const)
    if (!value) model.missing.push(key);
  if (model.identity) model.missing.push(...model.identity.missing);
  if (receiptMoney(model.amount) == null && !model.missing.includes("amount"))
    model.missing.push("amount");
  return model;
}
export const RECEIPT_FIELD: Record<string, string> = {
  number: "رقم السند من وافق",
  date: "التاريخ",
  customer: "اسم العميل من وافق",
  amount: "المبلغ",
  currency: "العملة",
  method: "طريقة السداد من وافق أو حساب التحصيل",
  payment_unconfirmed: "تأكيد السند",
  student: "اسم الطالب من السجل المصرح به",
  studentNumber: "رقم الطالب من السجل المصرح به",
  school: "اسم المدرسة",
  guardianName: "اسم ولي الأمر المتحقق",
  guardianId: "هوية ولي الأمر (السجل المرتبط وصلاحية القراءة)",
};
export type OfficialStatementLine = {
  date: string;
  kind: string;
  reference: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
};
/** One projection for screen, print, PDF and Excel: exact decimal strings in source order. */
export function statementExportRows(lines: OfficialStatementLine[]) {
  return lines.map((l) => [
    l.date,
    l.kind,
    l.reference,
    l.description,
    l.debit,
    l.credit,
    l.balance,
  ]);
}
