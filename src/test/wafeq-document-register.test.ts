import { expect, it } from "vitest";
import {
  documentExportRows,
  filterDocuments,
  paidPercent,
  relatedDocuments,
  numericMoney,
} from "@/lib/wafeq-document-register";
import { wafeqSearch } from "@/lib/wafeq-model";
const invoice = {
  id: "inv",
  resource: "invoices",
  invoice_number: "00158",
  studentId: "student",
  studentNumber: "000158",
  studentName: "طالب اختبار",
  _display_school: "school",
  _display_branch: "branch",
  _display_source: "approved_display_scope",
  invoice_date: "2026-12-17",
  amount: 115,
  tax_amount: 15,
  balance: 65,
  status: "PARTIALLY_PAID",
  reconciliation: { state: "matched" },
};
const payment = {
  id: "pay",
  resource: "payments",
  studentId: "student",
  studentNumber: "000158",
  _display_school: "school",
  date: "2026-12-17",
  amount: 50,
  invoice_payments: [{ invoice: "inv", amount: 50 }],
  reconciliation: { state: "matched" },
};
it("financial Excel cells are numeric and student numbers retain leading zeros as text", () => {
  const row = documentExportRows([invoice])[0]!;
  expect(row[1]).toBe("000158");
  expect(row.slice(5, 9)).toEqual([115, 15, 50, 65]);
});
it("payment-only export fields are absent, not invented zero tax/paid/balance", () =>
  expect(documentExportRows([payment])[0]!.slice(5, 9)).toEqual([50, null, null, null]));
it("missing or unsafe amounts never become zero or lose precision", () => {
  expect(numericMoney(undefined)).toBeNull();
  expect(numericMoney("9007199254740993.00")).toBe("9007199254740993.00");
  expect(numericMoney("0.00")).toBe(0);
});
it("filters combine school/child/type/status/date/reconciliation/scope and do not broaden rows", () => {
  const other = {
    ...invoice,
    id: "other",
    _display_school: "other",
    studentId: "other",
    amount: 999,
  };
  expect(
    filterDocuments([invoice, payment, other], {
      query: "000158",
      type: "invoices",
      school: "school",
      student: "student",
      status: "PARTIALLY_PAID",
      from: "2026-12-17",
      to: "2026-12-17",
      reconciliation: "matched",
      scope: "approved",
    }),
  ).toEqual([invoice]);
  expect(filterDocuments([invoice], { from: "2026-12-18" })).toEqual([]);
});
it("amount sorting uses numeric money, with missing values last", () =>
  expect(
    filterDocuments(
      [
        { ...invoice, id: "small", amount: 9 },
        { ...invoice, id: "large", amount: 115 },
        { ...invoice, id: "missing", amount: null },
      ],
      { sort: "amount" },
    ).map((d) => d["id"]),
  ).toEqual(["large", "small", "missing"]));
it("payment progress reflects verified115/50 and remains absent for incomplete or inapplicable data", () => {
  expect(paidPercent(invoice)).toBe(43.5);
  expect(paidPercent(payment)).toBeNull();
  expect(paidPercent({ ...invoice, balance: undefined })).toBeNull();
});
it("linked navigation can select only documents present in the authorized register", () => {
  expect(relatedDocuments(invoice, [invoice, payment])).toEqual([payment]);
  expect(relatedDocuments(payment, [invoice, payment])).toEqual([invoice]);
  expect(relatedDocuments(invoice, [invoice])).toEqual([]);
});
it("document URL fields survive validation without discarding other workspace filters", () =>
  expect(
    wafeqSearch({
      wf_connection: "connection",
      wf_doc_q: "000158",
      wf_doc_type: "invoices",
      wf_doc_scope: "approved",
      wf_doc_from: "2026-12-17",
      wf_doc_sort: "amount",
    }),
  ).toEqual({
    wf_connection: "connection",
    wf_doc_q: "000158",
    wf_doc_type: "invoices",
    wf_doc_scope: "approved",
    wf_doc_from: "2026-12-17",
    wf_doc_sort: "amount",
  }));
