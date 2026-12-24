import { describe, it, expect } from "vitest";
import { prepareCorrectivePlan, type CorrectivePlan } from "../lib/wafeq/corrective";
const base = (): CorrectivePlan => ({
  action: "creditApply",
  organization: "org",
  original: { id: "invoice-original", kind: "invoice", organization: "org" },
  policies: {
    D10: { approved: true, value: {} },
    D18: { approved: true, value: { period_open: true } },
  },
  payload: { credit_note: "credit-original", amount: "10" },
});
describe("explicit corrective gates", () => {
  it("applies the credit to the original invoice only", () =>
    expect(prepareCorrectivePlan(base())).toEqual({
      kind: "creditApply",
      payload: {
        credit_note: "credit-original",
        invoice: "invoice-original",
        amount: "10",
      },
      blockers: [],
    }));
  it("missing policy blocks the affected corrective action", () => {
    const p = base();
    p.policies["D10"]!.approved = false;
    expect(prepareCorrectivePlan(p).blockers).toContain("policy:D10");
  });
  it("closed period blocks correction", () => {
    const p = base();
    p.policies["D18"]!.value["period_open"] = false;
    expect(prepareCorrectivePlan(p).blockers).toContain("financial_period_unapproved_or_closed");
  });
  it("no original ID is ever invented", () => {
    const p = base();
    delete p.original;
    expect(prepareCorrectivePlan(p).blockers).toContain("original_document_required");
  });
  it("another organization cannot supply an original document", () => {
    const p = base();
    p.original!.organization = "other";
    expect(prepareCorrectivePlan(p).blockers).toContain("original_document_required");
  });
  it("supplier debit is not a customer invoice correction", () => {
    const p = base();
    p.original!.kind = "bill";
    expect(prepareCorrectivePlan(p).blockers).toContain("original_document_kind");
  });
  it("customer refund requires a credit-note payment allocation", () => {
    const p = base();
    p.action = "customerRefund";
    p.policies["D11"] = { approved: true, value: {} };
    p.original = { id: "cn", kind: "credit", organization: "org" };
    p.payload = {
      amount: "10",
      date: "2026-12-13",
      currency: "SAR",
      paid_through_account: "a",
      credit_note_payments: [{ credit_note: "cn", amount: "10", amount_to_pcy: "10" }],
    };
    expect(prepareCorrectivePlan(p).blockers).toEqual([]);
  });
  it("supplier refund requires its own debit note", () => {
    const p = base();
    p.action = "supplierRefund";
    p.policies["D11"] = { approved: true, value: {} };
    p.policies["D13"] = { approved: true, value: {} };
    p.original = { id: "dn", kind: "debit", organization: "org" };
    p.payload = {
      amount: "10",
      date: "2026-12-13",
      currency: "SAR",
      paid_through_account: "a",
      debit_note_payments: [{ debit_note: "dn", amount: "10", amount_to_pcy: "10" }],
    };
    expect(prepareCorrectivePlan(p).blockers).toEqual([]);
    p.original.id = "other";
    expect(prepareCorrectivePlan(p).blockers).toContain("original_refund_allocation_required");
  });
  it("opening requires a separately approved journal policy", () => {
    const p = base();
    p.action = "opening";
    p.policies["D09"] = {
      approved: true,
      value: { opening_mode: "linked_existing" },
    };
    expect(prepareCorrectivePlan(p).blockers).toContain("existing_debt_not_new_revenue");
  });
  it("intercompany settlement is never inferred from a transfer", () => {
    const p = base();
    p.action = "intercompany";
    p.policies["D01"] = {
      approved: true,
      value: { organization_model: "single" },
    };
    expect(prepareCorrectivePlan(p).blockers).toContain("intercompany_policy_required");
  });
});
