import { describe, expect, it } from "vitest";
import { buildSourcePreview, type JsonRow } from "../lib/wafeq/financial";
import { makePolicyValue } from "../lib/wafeq-policy";
const snapshot = (
  creditMode = "apply",
): { school_link: JsonRow; mappings: (JsonRow & { value: JsonRow })[] } => ({
  school_link: { approved: true },
  mappings: [
    {
      category: "policy",
      key: "D04",
      approved: true,
      value: { currency: "SAR" },
    },
    {
      category: "policy",
      key: "D18",
      approved: true,
      value: { period_open: true },
    },
    {
      category: "policy",
      key: "D09",
      approved: true,
      value: {
        opening_mode: "approved_opening_journal",
        debit_account: "opening-debit",
        credit_account: "opening-credit",
        opening_date: "2026-12-13",
      },
    },
    {
      category: "policy",
      key: "D10",
      approved: true,
      value: { credit_mode: creditMode },
    },
    { category: "policy", key: "D11", approved: true, value: {} },
    {
      category: "revenue",
      key: "credit.original",
      approved: true,
      value: { credit_note_id: "original-credit" },
    },
    {
      category: "revenue",
      key: "obligation.target",
      approved: true,
      value: { invoice_id: "existing-target-invoice" },
    },
    {
      category: "payment",
      key: "cash",
      approved: true,
      value: { account_id: "cash-account" },
    },
  ],
});
describe("trusted existing-debt and credit sources", () => {
  it.each(["debit", "credit"])(
    "creates only a balanced approved opening journal for %s carry",
    (direction) => {
      const p = buildSourcePreview(
        {
          source_type: "sf_carries",
          id: "carry",
          school_id: "school",
          direction,
          amount: "10.25",
          no_new_revenue: true,
        },
        snapshot(),
      );
      expect(p.blockers).toEqual([]);
      expect(p.kind).toBe("journal");
      const lines = p.payload["line_items"] as JsonRow[];
      expect(lines.map((line) => line["amount_to_bcy"])).toEqual(
        direction === "credit" ? ["-10.25", "10.25"] : ["10.25", "-10.25"],
      );
      expect(p.payload).not.toHaveProperty("invoice_number");
    },
  );
  it("does not invent opening accounts or a date", () => {
    const s = snapshot();
    s.mappings[2]!.value = { opening_mode: "approved_opening_journal" };
    const p = buildSourcePreview(
      {
        source_type: "sf_carries",
        id: "carry",
        school_id: "school",
        direction: "debit",
        amount: "10",
      },
      s,
    );
    expect(p.blockers).toContain("explicit_journal_accounts_required");
    expect(p.blockers).toContain("opening_date_required");
  });
  it("applies a saved credit move to its explicitly mapped original credit and target invoice", () => {
    const p = buildSourcePreview(
      {
        source_type: "sf_credit_moves",
        id: "move",
        school_id: "school",
        source_obligation_id: "original",
        target_obligation_id: "target",
        kind: "apply",
        amount: "5.00",
      },
      snapshot(),
    );
    expect(p.blockers).toEqual([]);
    expect(p.kind).toBe("creditApply");
    expect(p.payload).toEqual({
      credit_note: "original-credit",
      invoice: "existing-target-invoice",
      amount: "5.00",
    });
  });
  it("refunds only the recorded saved credit through an approved payment mapping", () => {
    const p = buildSourcePreview(
      {
        source_type: "sf_credit_moves",
        id: "move",
        school_id: "school",
        source_obligation_id: "original",
        kind: "refund",
        method: "cash",
        date: "2026-12-13",
        amount: "5.00",
      },
      snapshot("refund"),
    );
    expect(p.blockers).toEqual([]);
    expect(p.payload["credit_note_payments"]).toEqual([
      { credit_note: "original-credit", amount: "5.00", amount_to_pcy: "5.00" },
    ]);
  });
  it("missing original-credit mapping cannot create or refund an invented credit", () => {
    const s = snapshot();
    s.mappings = s.mappings.filter((m) => m["key"] !== "credit.original");
    expect(
      buildSourcePreview(
        {
          source_type: "sf_credit_moves",
          id: "move",
          school_id: "school",
          source_obligation_id: "original",
          target_obligation_id: "target",
          kind: "apply",
          amount: "5",
        },
        s,
      ).blockers,
    ).toContain("original_corrective_document_mapping_required");
  });
  it("exposes explicit advance and opening choices without selecting or approving them", () => {
    expect(
      makePolicyValue(
        "D09",
        {
          opening_mode: "approved_opening_journal",
          debit_account: "a",
          credit_account: "b",
          opening_date: "2026-12-13",
        },
        "test",
      ),
    ).toMatchObject({ debit_account: "a", credit_account: "b" });
    expect(makePolicyValue("D10", { remainder_mode: "advance" }, "test")).toMatchObject({
      remainder_mode: "advance",
    });
    expect(makePolicyValue("D22", { unallocated_mode: "credit_note" }, "test")).toMatchObject({
      unallocated_mode: "credit_note",
    });
  });
});
