import { describe, it, expect } from "vitest";
import { buildSourcePreview, type JsonRow } from "../lib/wafeq/financial";
const snap = (kind = "bill") => ({
  school_link: { approved: true },
  mappings: [
    ...Object.entries({
      D04: { currency: "SAR" },
      D05: { tax_amount_type: "TAX_EXCLUSIVE" },
      D11: {},
      D12: {
        debit_account: "advance",
        credit_account: "cash",
        settlement_debit_account: "supplier",
        settlement_credit_account: "advance",
      },
      D13: { document_type: kind },
      D16: {},
      D17: {
        bill_prefix: "B",
        debit_note_prefix: "DN",
        purchase_order_prefix: "PO",
      },
      D18: { period_open: true },
      D21: {},
      D23: { reimbursement_policy: "liability_pending_payment" },
    }).map(([key, value]) => ({
      category: "policy",
      key,
      value,
      approved: true,
    })),
    {
      category: "expense",
      key: "default",
      approved: true,
      value: {
        account_id: "expense",
        contact_id: "supplier",
        bill_id: "bill",
        tax_rate_id: "vat",
      },
    },
    {
      category: "expense",
      key: "refund.original",
      approved: true,
      value: { account_id: "expense", contact_id: "supplier", bill_id: "bill" },
    },
    {
      category: "payment",
      key: "expense",
      approved: true,
      value: { account_id: "cash" },
    },
  ],
});
const expense: JsonRow = {
  id: "e",
  source_type: "pc_expenses",
  school_id: "s",
  status: "approved",
  date: "2026-12-13",
  amount: "165",
  vat: "15",
  lines: [
    { description: "Taxable", net: "100", total: "115", vat: "15" },
    { description: "Exempt", net: "50", total: "50", vat: "0" },
  ],
};
describe("actual procurement source rules", () => {
  it("keeps taxable and exempt lines separate without changing approved net amounts", () => {
    const p = buildSourcePreview(expense, snap());
    expect(p.blockers).toEqual([]);
    expect(p.payload["line_items"]).toEqual([
      {
        description: "Taxable",
        quantity: 1,
        unit_amount: "100",
        account: "expense",
        tax_rate: "vat",
      },
      {
        description: "Exempt",
        quantity: 1,
        unit_amount: "50",
        account: "expense",
      },
    ]);
  });
  it("completed purchase requires the actual recorded approval", () => {
    const s = {
      id: "r",
      source_type: "pc_requests",
      school_id: "s",
      kind: "purchase",
      status: "done",
      date: "2026-12-13",
      amount: "165",
    };
    expect(buildSourcePreview(s, snap()).blockers).toContain(
      "purchase_order_requires_approved_purchase",
    );
    expect(buildSourcePreview({ ...s, approved_by: "approver" }, snap()).blockers).toEqual([]);
  });
  it.each(["pending", "rejected", "approved"])(
    "does not invent collection from refund status %s",
    (status) =>
      expect(
        buildSourcePreview(
          {
            source_type: "pc_refunds",
            id: "r",
            school_id: "s",
            expense_id: "original",
            amount: "20",
            date: "2026-12-13",
            status,
          },
          snap(),
        ).blockers,
      ).toContain("supplier_refund_not_collected"),
  );
  it("collected refund can prepare an original supplier debit note", () =>
    expect(
      buildSourcePreview(
        {
          source_type: "pc_refunds",
          id: "r",
          school_id: "s",
          expense_id: "original",
          amount: "20",
          date: "2026-12-13",
          status: "collected",
        },
        snap(),
      ).blockers,
    ).toEqual([]));
  it("negative linked correction is a debit note, never an ordinary expense", () => {
    const p = buildSourcePreview(
      {
        ...expense,
        corrects_id: "original",
        amount: "-15",
        vat: "0",
        lines: [{ description: "Discount", net: "-15", vat: "0", total: "-15" }],
      },
      snap(),
    );
    expect(p.kind).toBe("debit");
    expect(p.payload["line_items"]).toEqual([
      {
        description: "Discount",
        quantity: 1,
        unit_amount: "15.00",
        account: "expense",
      },
    ]);
  });
  it.each([
    ["TAX_EXCLUSIVE", "100.00"],
    ["TAX_INCLUSIVE", "115.00"],
  ])("taxed correction preserves %s and its recorded VAT rate", (taxMode, unitAmount) => {
    const mapping = snap();
    mapping.mappings.find((m) => m.key === "D05")!.value = {
      tax_amount_type: taxMode,
    };
    const p = buildSourcePreview(
      {
        ...expense,
        corrects_id: "original",
        amount: "-115",
        vat: "-15",
        lines: [
          {
            description: "Taxed correction",
            net: "-100",
            vat: "-15",
            total: "-115",
          },
        ],
      },
      mapping,
    );
    expect(p.blockers).toEqual([]);
    expect(p.kind).toBe("debit");
    expect(p.payload["tax_amount_type"]).toBe(taxMode);
    expect(p.payload["line_items"]).toEqual([
      {
        description: "Taxed correction",
        quantity: 1,
        unit_amount: unitAmount,
        account: "expense",
        tax_rate: "vat",
      },
    ]);
  });
  it("own-funds direct expense cannot pretend that the employee was reimbursed", () =>
    expect(buildSourcePreview({ ...expense, own_funds: true }, snap("expense")).blockers).toContain(
      "employee_reimbursement_policy_path",
    ));
  it("explicit own-funds liability keeps the approved bill unpaid", () => {
    const p = buildSourcePreview({ ...expense, own_funds: true }, snap());
    expect(p.blockers).toEqual([]);
    expect(p.kind).toBe("bill");
    expect(p.payload).not.toHaveProperty("paid_through_account");
  });
  it.each([
    ["disburse", "800.00"],
    ["topup", "200.00"],
    ["return", "-870.00"],
    ["carry_in", "300.00"],
    ["carry_out", "-300.00"],
  ])("movement %s retains its signed source amount", (kind, amount) => {
    const p = buildSourcePreview(
      {
        source_type: "pc_moves",
        id: "m",
        school_id: "s",
        kind,
        amount,
        date: "2026-12-13",
      },
      snap(),
    );
    expect(p.blockers).toEqual([]);
    expect((p.payload["line_items"] as JsonRow[])[0]?.["amount"]).toBe(amount);
  });
  it("expense/refund movements cannot also create funding journals", () =>
    expect(
      buildSourcePreview(
        {
          source_type: "pc_moves",
          id: "m",
          school_id: "s",
          kind: "expense",
          amount: "-10",
          date: "2026-12-13",
        },
        snap(),
      ).blockers,
    ).toContain("movement_has_own_document"));
});
