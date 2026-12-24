/** Read-only document presentation. Neither this module nor its output authorizes a write. */
export type DocumentRow = Record<string, unknown>;
export const documentRow = (v: unknown): DocumentRow =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as DocumentRow) : {};
export const documentRows = (v: unknown): DocumentRow[] =>
  Array.isArray(v) ? v.map(documentRow) : [];
export const documentId = (v: unknown): string =>
  String(documentRow(v)["id"] ?? (typeof v === "string" ? v : ""));
export const DOCUMENT_STATUS: Record<string, string> = {
  DRAFT: "مسودة",
  SENT: "معتمدة",
  FINALIZED: "معتمدة",
  PAID: "مدفوعة",
  PARTIALLY_PAID: "مدفوعة جزئيًا",
  VOID: "ملغاة",
  VOIDED: "ملغاة",
  CANCELLED: "ملغاة",
};
export function cents(v: unknown): bigint | null {
  const s = typeof v === "number" || typeof v === "string" ? String(v) : "";
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole = "0", frac = ""] = s.replace(/^-/, "").split(".");
  return (BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"))) * (s.startsWith("-") ? -1n : 1n);
}
export function amountText(v: bigint | null): string | null {
  if (v === null) return null;
  const n = v < 0n ? -v : v;
  return `${v < 0n ? "-" : ""}${n / 100n}.${String(n % 100n).padStart(2, "0")}`;
}
export function documentAmounts(d: DocumentRow) {
  const total = cents(d["amount"]),
    tax = cents(d["tax_amount"]),
    balance = cents(d["balance"]);
  const explicit = cents(d["paid_amount"] ?? d["amount_paid"]);
  const derived =
    total !== null && balance !== null && balance >= 0n && balance <= total
      ? total - balance
      : null;
  const paid = explicit ?? derived;
  const issues: string[] = [];
  if (
    total !== null &&
    balance !== null &&
    ((d["status"] === "PAID" && balance !== 0n) ||
      (d["status"] === "PARTIALLY_PAID" && !(balance > 0n && balance < total)))
  )
    issues.push("حالة السداد لا تطابق إجمالي المستند والمتبقي");
  if (explicit !== null && derived !== null && explicit !== derived)
    issues.push("المسدد المباشر يختلف عن الإجمالي ناقص المتبقي");
  if (total !== null && balance !== null && (balance < 0n || balance > total))
    issues.push("المتبقي خارج نطاق إجمالي المستند");
  const lines = documentRows(d["line_items"]);
  const lineTotals = lines.map((l) => cents(l["line_amount"] ?? l["amount"]));
  const rounding = cents(d["rounding_amount"] ?? 0),
    discount = cents(d["discount_amount"] ?? 0);
  if (
    total !== null &&
    lines.length &&
    lineTotals.every((v) => v !== null) &&
    rounding !== null &&
    discount !== null &&
    discount === 0n &&
    lineTotals.reduce<bigint>((sum, v) => sum + (v ?? 0n), 0n) + rounding !== total
  )
    issues.push("إجمالي البنود لا يطابق إجمالي المستند");
  return {
    total: amountText(total),
    tax: amountText(tax),
    net: amountText(total !== null && tax !== null ? total - tax : null),
    paid: amountText(paid),
    balance: amountText(balance),
    paidSource:
      explicit !== null ? "حقل وافق" : derived !== null ? "الإجمالي ناقص المتبقي" : "غير متحقق",
    issues,
  };
}
export type BranchEvidence = {
  branchId: string | null;
  source: "document" | "journal" | "missing" | "conflict";
  journalId: string;
  reason: string;
};
export function accountingBranch(
  d: DocumentRow,
  journalLines: DocumentRow[] = [],
  complete = false,
): BranchEvidence {
  const explicit = documentId(d["branch"] ?? d["branch_id"]),
    journalId = documentId(d["journal"]);
  const related = journalLines.filter((l) => documentId(l["journal"]) === journalId);
  const branches = new Set(
    related.map((l) => documentId(l["branch"] ?? l["branch_id"])).filter(Boolean),
  );
  if (explicit && complete && branches.size && (branches.size !== 1 || !branches.has(explicit)))
    return {
      branchId: null,
      source: "conflict",
      journalId,
      reason: "فرع المستند يختلف عن فروع القيد المرتبط",
    };
  if (explicit)
    return {
      branchId: explicit,
      source: "document",
      journalId,
      reason: "فرع صريح في المستند الأصلي",
    };
  if (
    complete &&
    journalId &&
    related.length &&
    related.every((l) => !!documentId(l["branch"] ?? l["branch_id"])) &&
    branches.size === 1
  )
    return {
      branchId: [...branches][0] ?? null,
      source: "journal",
      journalId,
      reason: "فرع واحد مثبت في جميع بنود القيد المرتبط",
    };
  return {
    branchId: null,
    source: branches.size > 1 ? "conflict" : "missing",
    journalId,
    reason:
      branches.size > 1
        ? "القيد موزع على أكثر من فرع؛ يلزم مراجعة نطاق العرض"
        : "لا يوجد دليل فرع مكتمل في المستند والقيد",
  };
}
export function documentOrigin(id: string, operations: DocumentRow[]) {
  const matches = operations.filter(
    (o) => o["wafeq_id"] === id && ["succeeded", "confirmed"].includes(String(o["state"])),
  );
  return matches.length === 1 ? "ركاز" : "غير محدد"; // Absence, sync time and reference prefixes are not provenance.
}
export function reverseReconcile(
  d: DocumentRow,
  payments: DocumentRow[],
  operations: DocumentRow[] = [],
) {
  const a = documentAmounts(d),
    issues = [...a.issues],
    id = documentId(d["id"]);
  const allocations = payments.flatMap((p) =>
    documentRows(p["invoice_payments"])
      .filter((l) => documentId(l["invoice"]) === id)
      .map((l) => ({ p, l })),
  );
  let allocated = 0n;
  for (const { p, l } of allocations) {
    const value = cents(l["amount"]);
    if (value === null || value < 0n) issues.push("تخصيص دفعة غير صالح");
    else allocated += value;
    if (documentId(p["contact"]) !== documentId(d["contact"]))
      issues.push("عميل الدفعة يختلف عن عميل الفاتورة");
    if (p["currency"] !== d["currency"]) issues.push("عملة الدفعة تختلف عن عملة الفاتورة");
    const total = cents(p["amount"]),
      parts = documentRows(p["invoice_payments"]).map((x) => cents(x["amount"]));
    if (
      total !== null &&
      parts.every((x) => x !== null) &&
      parts.reduce<bigint>((s, x) => s + (x ?? 0n), 0n) > total
    )
      issues.push("تخصيصات الدفعة تتجاوز مبلغها");
  }
  const paid = cents(a.paid),
    hasOtherSettlement =
      documentRows(d["credit_notes"]).length > 0 || documentRows(d["prepayments"]).length > 0;
  if (paid !== null && !hasOtherSettlement && paid !== allocated)
    issues.push("المسدد لا يطابق تخصيصات المدفوعات المقروءة");
  if (a.total === null || a.balance === null) issues.push("قراءة الإجمالي أو المتبقي غير مكتملة");
  for (const o of operations.filter((o) => o["wafeq_id"] === id)) {
    const expected = documentRow(o["request_payload"]);
    for (const k of ["contact", "currency", "branch"])
      if (
        expected[k] != null &&
        (k === "currency" ? expected[k] !== d[k] : documentId(expected[k]) !== documentId(d[k]))
      )
        issues.push(
          `اختلاف ${k === "contact" ? "العميل" : k === "branch" ? "الفرع" : "العملة"} بين ركاز ووافق`,
        );
  }
  return {
    state: issues.length ? "needs_review" : "matched",
    issues: [...new Set(issues)],
    allocated: amountText(allocated),
    origin: documentOrigin(id, operations),
    amounts: a,
    localPostingRequired: false,
  };
}
export function reconcileExternalDocument(
  resource: string,
  d: DocumentRow,
  documents: DocumentRow[],
  operations: DocumentRow[] = [],
) {
  if (resource === "invoices")
    return reverseReconcile(
      d,
      documents.filter((x) => x["resource"] === "payments"),
      operations,
    );
  const issues: string[] = [],
    total = cents(d["amount"]);
  if (total === null) issues.push("مبلغ المستند غير مكتمل");
  if (resource === "payments") {
    const allocations = documentRows(d["invoice_payments"]);
    let allocated = 0n;
    for (const a of allocations) {
      const amount = cents(a["amount"]);
      if (amount === null || amount < 0n) issues.push("مبلغ تخصيص غير صالح");
      else allocated += amount;
      const invoice = documents.find(
        (x) => x["resource"] === "invoices" && x["id"] === documentId(a["invoice"]),
      );
      if (!invoice) issues.push("الفاتورة المخصصة غير متاحة في القراءة");
      else if (documentId(invoice["contact"]) !== documentId(d["contact"]))
        issues.push("العميل يختلف عن عميل الفاتورة المخصصة");
    }
    if (total !== null && allocated > total) issues.push("التخصيصات تتجاوز مبلغ الدفعة");
    return {
      state: issues.length ? "needs_review" : "matched",
      issues,
      allocated: amountText(allocated),
      unallocated: amountText(total === null ? null : total - allocated),
      origin: documentOrigin(documentId(d["id"]), operations),
      amounts: documentAmounts(d),
      localPostingRequired: false,
    };
  }
  // Credits/debits are reviewed as independent external documents; missing original evidence is not success.
  const original = documentId(
    d["invoice"] ?? d["original_invoice"] ?? d["bill"] ?? d["original_bill"],
  );
  if (!original) issues.push("لم تُرجع القراءة مرجع المستند الأصلي؛ يلزم التحقق");
  else if (!documents.some((x) => x["id"] === original))
    issues.push("المستند الأصلي خارج القراءة الحالية");
  return {
    state: issues.length ? "needs_review" : "matched",
    issues,
    allocated: null,
    origin: documentOrigin(documentId(d["id"]), operations),
    amounts: documentAmounts(d),
    localPostingRequired: false,
  };
}
