import { expect, it } from "vitest";
import { studentReceivableRows, phase2JournalStatement } from "@/lib/wafeq-phase2-ledger";
import {
  familyIssuedDocument,
  readableDocument,
  readableStudentPayment,
} from "@/lib/wafeq-phase2-services";
import { isIssuedInvoice } from "@/lib/wafeq/approved-invoice";
const accounts = [
  {
    id: "receivable",
    account_type: "ACCOUNTS_RECEIVABLE",
    classification: "ASSET",
    is_posting: true,
  },
  { id: "bank" },
  { id: "revenue" },
  { id: "vat" },
];
const row = (id: string, account: string, amount: string) => ({
  id,
  account,
  amount,
  contact: "student-contact",
  date: "2026-12-14",
});
it("a partially paid250 invoice keeps its100 receipt visible only to the linked student and remains issued", () => {
  const i = {
    id: "partial-invoice",
    contact: "student-contact",
    branch: "branch",
    status: "PARTIALLY_PAID",
    journal: "posted-journal",
    amount: 250,
    balance: 150,
  };
  expect(familyIssuedDocument(i)).toBe(true);
  expect(isIssuedInvoice(i)).toBe(true);
  expect(readableDocument(i, "student-contact", true, ["branch"], "org")).toBe(true);
  expect(
    readableStudentPayment(
      {
        id: "receipt100",
        contact: "student-contact",
        journal: "payment-journal",
        invoice_payments: [{ invoice: i.id, amount: 100 }],
      },
      "student-contact",
      [i],
      true,
      "org",
    ),
  ).toBe(true);
  expect(readableDocument(i, "other-student", true, ["branch"], "org")).toBe(false);
  expect(familyIssuedDocument({ ...i, journal: null })).toBe(false);
  expect(isIssuedInvoice({ ...i, status: "DRAFT" })).toBe(false);
});
it("an unpaid250 invoice must not appear as zero because revenue and VAT carry the same contact", () => {
  const s = studentReceivableRows(
    [
      row("invoice", "receivable", "250"),
      row("revenue", "revenue", "-217.39"),
      row("tax", "vat", "-32.61"),
    ],
    accounts,
    "student-contact",
  );
  expect(s.missing).toEqual([]);
  expect(
    phase2JournalStatement({
      opening: "0",
      providerClosing: "250",
      complete: true,
      lines: s.rows.map((r) => ({
        id: String(r["id"]),
        date: String(r["date"]),
        description: "",
        amount: String(r["amount"]),
      })),
    }),
  ).toMatchObject({ closing: "250.00" });
});
it("the existing250 payment clears receivables without counting its bank debit as another student charge", () => {
  const s = studentReceivableRows(
    [
      row("invoice", "receivable", "250"),
      row("payment", "receivable", "-250"),
      row("bank", "bank", "250"),
    ],
    accounts,
    "student-contact",
  );
  expect(s.rows).toHaveLength(2);
  expect(
    phase2JournalStatement({
      opening: "0",
      providerClosing: "0",
      complete: true,
      lines: s.rows.map((r) => ({
        id: String(r["id"]),
        date: String(r["date"]),
        description: "",
        amount: String(r["amount"]),
      })),
    }),
  ).toMatchObject({ closing: "0.00" });
});
it("unverified accounts or another student make the statement incomplete", () => {
  expect(
    studentReceivableRows([row("invoice", "unknown", "250")], accounts, "student-contact").missing,
  ).toContain("statement_account_scope_incomplete");
  expect(
    studentReceivableRows([row("invoice", "receivable", "250")], accounts, "other").missing,
  ).toContain("statement_contact_scope_incomplete");
  expect(studentReceivableRows([], [], "student-contact").missing).toContain(
    "statement_receivable_account_unverified",
  );
});
it("a posted PAID invoice remains family-readable and carries its existing receipt, while drafts stay hidden", () => {
  const i = {
    id: "existing-invoice",
    contact: "student-contact",
    branch: "branch",
    status: "PAID",
    journal: "posted-journal",
  };
  expect(familyIssuedDocument(i)).toBe(true);
  expect(readableDocument(i, "student-contact", true, ["branch"], "org")).toBe(true);
  expect(
    readableStudentPayment(
      {
        id: "existing-receipt",
        contact: "student-contact",
        journal: "payment-journal",
        invoice_payments: [{ invoice: i.id, amount: 250 }],
      },
      "student-contact",
      [i],
      true,
      "org",
    ),
  ).toBe(true);
  expect(
    readableDocument({ ...i, status: "DRAFT" }, "student-contact", true, ["branch"], "org"),
  ).toBe(false);
  expect(familyIssuedDocument({ ...i, journal: {} })).toBe(false);
  expect(readableDocument(i, "other-student", true, ["branch"], "org")).toBe(false);
});
