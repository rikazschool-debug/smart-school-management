import { describe, expect, it } from "vitest";
import { collectionProgress } from "@/lib/wafeq/collection-progress";
const base = {
  collection: {
    status: "pending_accounting",
    method: "cash",
    wafeq_id: null,
    accounting_confirmed: false,
  },
  transferApproved: null,
  invoices: [{ obligationId: "o1", invoiceId: "inv_1", finalizeState: null }],
  paymentState: null,
};
describe("recorded in Rikaz vs confirmed in Wafeq", () => {
  it("a recorded payment is not a Wafeq confirmation", () => {
    expect(collectionProgress(base)).toMatchObject({
      recorded: true,
      invoice: "waiting",
      payment: "waiting",
      documentId: null,
    });
  });
  it("an approved invoice alone does not confirm the payment", () => {
    expect(
      collectionProgress({
        ...base,
        invoices: [{ ...base.invoices[0]!, finalizeState: "succeeded" }],
      }),
    ).toMatchObject({ invoice: "done", payment: "waiting" });
  });
  it("confirms only with the saved Wafeq receipt", () => {
    expect(
      collectionProgress({
        ...base,
        collection: {
          ...base.collection,
          wafeq_id: "pay_1",
          accounting_confirmed: true,
        },
      }),
    ).toMatchObject({ invoice: "done", payment: "done", documentId: "pay_1" });
  });
  it("a bank transfer waits for the accountant, then follows the normal path", () => {
    const bank = {
      ...base,
      collection: { ...base.collection, method: "bank" },
    };
    expect(collectionProgress({ ...bank, transferApproved: false })).toMatchObject({
      payment: "blocked",
      paymentNote: "الحوالة تنتظر اعتماد المحاسب",
    });
    expect(collectionProgress({ ...bank, transferApproved: true })).toMatchObject({
      payment: "waiting",
    });
  });
  it("shows the stop reason and the required reference when the original invoice is missing", () => {
    expect(
      collectionProgress({
        ...base,
        invoices: [{ obligationId: "o1", invoiceId: null, finalizeState: null }],
      }),
    ).toMatchObject({
      invoice: "blocked",
      payment: "blocked",
      missingObligations: ["o1"],
    });
  });
  it("an interrupted reply stays undecided, never a resend", () => {
    expect(
      collectionProgress({
        ...base,
        invoices: [{ ...base.invoices[0]!, finalizeState: "unknown" }],
      }),
    ).toMatchObject({ invoice: "unknown" });
    expect(collectionProgress({ ...base, paymentState: "unknown" })).toMatchObject({
      payment: "unknown",
    });
  });
});
