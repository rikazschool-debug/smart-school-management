import {
  cents,
  documentAmounts,
  documentId,
  documentRow,
  DOCUMENT_STATUS,
  type DocumentRow,
} from "./wafeq-documents";

export const DOCUMENT_TYPES: Record<string, string> = {
  invoices: "فاتورة",
  payments: "دفعة",
  credit_notes: "إشعار دائن",
  debit_notes: "إشعار مدين",
};
export const documentNumber = (d: DocumentRow) =>
  String(
    d["invoice_number"] ??
      d["credit_note_number"] ??
      d["debit_note_number"] ??
      d["reference"] ??
      "غير متاح",
  );
export const documentDate = (d: DocumentRow) =>
  String(d["invoice_date"] ?? d["credit_note_date"] ?? d["debit_note_date"] ?? d["date"] ?? "");
export type RegisterFilters = {
  query?: string;
  type?: string;
  school?: string;
  student?: string;
  status?: string;
  from?: string;
  to?: string;
  reconciliation?: string;
  scope?: string;
  sort?: string;
};
/** Presentation filters narrow server-authorized rows; they never confer access. */
export function filterDocuments(rows: DocumentRow[], f: RegisterFilters) {
  const text = (f.query ?? "").trim().toLocaleLowerCase();
  return rows
    .filter((d) => {
      const day = documentDate(d).slice(0, 10),
        state = String(documentRow(d["reconciliation"])["state"] ?? "unknown");
      return (
        (!f.type ||
          f.type === "all" ||
          f.type === d["resource"] ||
          (f.type === "review" && !d["_display_branch"])) &&
        (!f.school || f.school === d["_display_school"]) &&
        (!f.student || f.student === String(d["studentId"])) &&
        (!f.status || f.status === String(d["status"] ?? "recorded")) &&
        (!f.from || (!!day && day >= f.from)) &&
        (!f.to || (!!day && day <= f.to)) &&
        (!f.reconciliation || f.reconciliation === state) &&
        (!f.scope ||
          (f.scope === "approved"
            ? d["_display_source"] === "approved_display_scope"
            : f.scope === "unresolved"
              ? !d["_display_branch"]
              : !!d["_accounting_branch"])) &&
        (!text ||
          [
            documentNumber(d),
            d["reference"],
            d["studentName"],
            d["studentNumber"],
            d["displaySchool"],
          ].some((v) =>
            String(v ?? "")
              .toLocaleLowerCase()
              .includes(text),
          ))
      );
    })
    .sort((a, b) => {
      if (f.sort === "number")
        return documentNumber(a).localeCompare(documentNumber(b), "ar", {
          numeric: true,
        });
      if (f.sort === "amount") {
        const x = cents(a["amount"]),
          y = cents(b["amount"]);
        return x === null ? (y === null ? 0 : 1) : y === null ? -1 : x === y ? 0 : x > y ? -1 : 1;
      }
      const order = documentDate(b).localeCompare(documentDate(a));
      return f.sort === "oldest" ? -order : order;
    });
}
export function reconciliationLabel(d: DocumentRow) {
  const s = documentRow(d["reconciliation"])["state"];
  return s === "matched" ? "مطابقة" : s === "needs_review" ? "تحتاج مراجعة" : "لم تتحقق المطابقة";
}
export function numericMoney(value: unknown): number | string | null {
  const n = cents(value);
  if (n === null) return null;
  return n <= BigInt(Number.MAX_SAFE_INTEGER) && n >= BigInt(Number.MIN_SAFE_INTEGER)
    ? Number(n) / 100
    : String(value);
}
export function documentExportRows(rows: DocumentRow[]) {
  return rows.map((d) => {
    const a = documentAmounts(d),
      invoice = d["resource"] === "invoices";
    return [
      String(d["studentName"] ?? "غير متاح"),
      String(d["studentNumber"] ?? ""),
      documentNumber(d),
      String(d["reference"] ?? ""),
      documentDate(d),
      numericMoney(a.total),
      invoice ? numericMoney(a.tax) : null,
      invoice ? numericMoney(a.paid) : null,
      invoice ? numericMoney(a.balance) : null,
      DOCUMENT_TYPES[String(d["resource"])] ?? "مستند",
      String(d["displaySchool"] ?? "غير متاح"),
      DOCUMENT_STATUS[String(d["status"])] ??
        (d["resource"] === "payments" ? "دفعة مسجلة" : "غير متحققة"),
      reconciliationLabel(d),
    ];
  });
}
export function paidPercent(d: DocumentRow): number | null {
  const a = documentAmounts(d),
    total = cents(a.total),
    paid = cents(a.paid);
  if (
    d["resource"] !== "invoices" ||
    a.issues.length ||
    total === null ||
    total <= 0n ||
    paid === null ||
    paid < 0n ||
    paid > total
  )
    return null;
  return Number((paid * 1000n + total / 2n) / total) / 10;
}
export function relatedDocuments(d: DocumentRow, rows: DocumentRow[]) {
  return rows.filter((r) =>
    d["resource"] === "invoices"
      ? r["resource"] === "payments" &&
        Array.isArray(r["invoice_payments"]) &&
        r["invoice_payments"].some((v) => documentId(documentRow(v)["invoice"]) === d["id"])
      : d["resource"] === "payments" &&
        r["resource"] === "invoices" &&
        Array.isArray(d["invoice_payments"]) &&
        d["invoice_payments"].some((v) => documentId(documentRow(v)["invoice"]) === r["id"]),
  );
}
