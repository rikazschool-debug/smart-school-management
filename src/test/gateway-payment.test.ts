import { describe, expect, it } from "vitest";
import {
  gatewayPayment,
  receiptIssuer,
  receiptReferences,
} from "@/lib/student-finance/gateway-payment";

describe("frozen gateway receipts", () => {
  const metadata = {
    name: "Gateway B",
    transaction: "txn-400",
    confirmed_at: "2026-12-05T21:00:00Z",
    currency: "SAR",
    obligation_id: "fee-1000",
  };
  it("retains the confirmed gateway and allocated obligation", () => {
    expect(gatewayPayment({ payment_gateway: metadata })).toEqual({
      name: "Gateway B",
      transaction: "txn-400",
      confirmedAt: "2026-12-05T21:00:00Z",
      currency: "SAR",
      obligationId: "fee-1000",
    });
  });
  it("automatic gateway receipts have no human issuer", () => {
    expect(
      receiptIssuer({
        method: "electronic",
        payment_gateway: metadata,
        actor: "System manager",
      }),
    ).toBeNull();
  });
  it("manual receipts retain the accountant", () => {
    expect(receiptIssuer({ method: "cash", actor: "Accountant A" })).toBe("Accountant A");
  });
  it("historical electronic receipts retain their original issuer", () => {
    expect(receiptIssuer({ method: "electronic", actor: "Historical accountant" })).toBe(
      "Historical accountant",
    );
  });
  it("shows the copied gateway reference exactly once", () => {
    expect(receiptReferences({ ref: "txn-400", payment_gateway: metadata })).toEqual([
      { source: "gateway", value: "txn-400" },
    ]);
  });
  it("retains separate collection and gateway reference values with their sources", () => {
    expect(receiptReferences({ ref: "collection-100", payment_gateway: metadata })).toEqual([
      { source: "collection", value: "collection-100" },
      { source: "gateway", value: "txn-400" },
    ]);
  });
  it("retains a manual receipt reference without inferring gateway metadata", () => {
    expect(receiptReferences({ method: "cash", ref: "cash-100" })).toEqual([
      { source: "collection", value: "cash-100" },
    ]);
  });
});
