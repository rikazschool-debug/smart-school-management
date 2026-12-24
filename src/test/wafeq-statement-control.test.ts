import { expect, it } from "vitest";
import {
  wafeqStatementControl,
  wafeqStatementDateView,
  wafeqStatementMovementKind,
  wafeqStatementMovementDetail,
} from "@/lib/wafeq/statement";

const documents = {
  invoices: [
    {
      id: "inv_1",
      invoice_number: "INV-1",
      status: "PARTIALLY_PAID",
      currency: "SAR",
      balance: "150.00",
    },
  ],
  payments: [
    {
      id: "pay_1",
      reference: "PAY-1",
      currency: "SAR",
      amount: "100.00",
      invoice_payments: [{ invoice: "inv_1", amount: "100.00" }],
    },
  ],
  credits: [],
};

it("uses issued invoice balances as an independent closing control and keeps advances separate", () => {
  expect(wafeqStatementControl(documents)).toEqual({
    providerClosing: "150.00",
    totalDue: "150.00",
    unallocated: "0.00",
    missing: [],
  });
  expect(
    wafeqStatementControl({
      ...documents,
      invoices: [],
      payments: [
        {
          id: "advance",
          amount: "75.00",
          currency: "SAR",
          invoice_payments: [],
        },
      ],
    }),
  ).toMatchObject({ providerClosing: "0.00", unallocated: "75.00" });
});

it("fails closed on incomplete documents, invalid allocations and non-SAR controls", () => {
  expect(wafeqStatementControl({ ...documents, paymentError: "read failed" }).missing).toContain(
    "statement_payments_unavailable",
  );
  expect(
    wafeqStatementControl({
      ...documents,
      paymentScopeNotice: "hidden mixed payment",
    }).missing,
  ).toContain("statement_payment_scope_incomplete");
  expect(
    wafeqStatementControl({
      ...documents,
      payments: [
        {
          id: "bad",
          amount: "1.00",
          currency: "SAR",
          invoice_payments: [{ amount: "2.00" }],
        },
      ],
    }).missing,
  ).toContain("statement_payment_allocation_invalid");
  expect(
    wafeqStatementControl({
      ...documents,
      invoices: [{ ...documents.invoices[0]!, currency: "USD" }],
    }).missing,
  ).toContain("statement_invoice_balance_unverified");
});

it("classifies only exact official references and preserves the opening balance for date filters", () => {
  expect(wafeqStatementMovementKind("INV-1", documents)).toBe("invoice");
  expect(wafeqStatementMovementKind("PAY-1", documents)).toBe("payment");
  expect(wafeqStatementMovementKind("INV", documents)).toBe("adjustment");
  expect(
    wafeqStatementMovementKind("journal-1", {
      ...documents,
      invoices: [{ ...documents.invoices[0]!, journal: "journal-1" }],
    }),
  ).toBe("invoice");
  const lines = [
    {
      id: "invoice",
      date: "2026-12-14",
      debit: "250.00",
      credit: "0.00",
      balance: "250.00",
      description: "فاتورة",
    },
    {
      id: "payment",
      date: "2026-12-16",
      debit: "0.00",
      credit: "100.00",
      balance: "150.00",
      description: "سداد",
    },
  ];
  expect(wafeqStatementDateView("0.00", lines, "2026-12-16", "2026-12-16")).toMatchObject({
    opening: "250.00",
    closing: "150.00",
  });
  expect(wafeqStatementDateView("0.00", lines, "2026-12-15", "2026-12-15")).toMatchObject({
    opening: "250.00",
    closing: "250.00",
    lines: [],
  });
  expect(() => wafeqStatementDateView("0.00", lines, "2026-12-17", "2026-12-16")).toThrow(
    "invalid_statement_period",
  );
});

it("uses tuition wording from the exact Wafeq invoice instead of the journal reference", () => {
  const docs = {
    ...documents,
    invoices: [
      {
        ...documents.invoices[0]!,
        journal: "journal-1",
        line_items: [
          {
            description: "رسوم دراسية | الطفولة المبكرة | الثاني\nالفصل الدراسي 1",
          },
        ],
      },
    ],
  };
  expect(wafeqStatementMovementDetail(["journal-1"], "INV-1", docs)).toEqual({
    kind: "invoice",
    reference: "INV-1",
    description: "رسوم دراسية | الطفولة المبكرة | الثاني\nالفصل الدراسي 1",
  });
});
it("does not invent tuition for an unknown or ambiguous journal identity", () => {
  expect(wafeqStatementMovementDetail(["unknown"], "وصف القيد الأصلي", documents)).toEqual({
    kind: "adjustment",
    reference: "unknown",
    description: "وصف القيد الأصلي",
  });
  const docs = {
    ...documents,
    invoices: [
      { ...documents.invoices[0]!, journal: "same" },
      {
        id: "other",
        journal: "same",
        line_items: [{ description: "لا تعرض وصف طالب آخر" }],
      },
    ],
  };
  expect(wafeqStatementMovementDetail(["same"], "وصف القيد", docs)).toMatchObject({
    kind: "adjustment",
    description: "وصف القيد",
  });
});
it("uses exact allocated invoice descriptions for payments without inventing an official number", () => {
  const docs = {
    ...documents,
    invoices: [
      {
        ...documents.invoices[0]!,
        line_items: [{ description: "الرسوم الدراسية — الفصل الأول" }],
      },
    ],
    payments: [{ ...documents.payments[0]!, reference: "", journal: "jou_1" }],
  };
  expect(
    wafeqStatementMovementDetail(["jou_1"], "Invoice payment for invoice INV-1", docs),
  ).toEqual({
    kind: "payment",
    reference: "",
    description: "الرسوم الدراسية — الفصل الأول",
  });
  expect(wafeqStatementMovementDetail(["jou_unknown"], "jou_unknown", docs)).toEqual({
    kind: "adjustment",
    reference: "",
    description: "",
  });
});
it("retains a long real Wafeq invoice number without abbreviating or renumbering it", () => {
  const number = "RZ-TEST-f301821e-0dc4-46f1-be8b-700a2d9848fd";
  expect(
    wafeqStatementMovementDetail(["jou_1"], "", {
      ...documents,
      invoices: [{ id: "inv_1", invoice_number: number, journal: "jou_1" }],
    }).reference,
  ).toBe(number);
});
