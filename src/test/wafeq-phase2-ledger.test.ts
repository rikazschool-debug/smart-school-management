import { expect, it } from "vitest";
import { phase2SettlementPreview, phase2Statement } from "@/lib/wafeq-phase2-ledger";
import { money, type JsonRow } from "@/lib/wafeq/financial";
import { createIsolatedProvider } from "@/lib/wafeq/isolated-provider";
import { dispatchFinancial, recoverFinancial, type DispatchRequest } from "@/lib/wafeq/worker";

it("acceptance 14: 1000 paid − 20 commission − 3 VAT settles 977 without charging the student twice", () => {
  expect(phase2SettlementPreview("1000.00", "20.00", "3.00", "977.00")).toEqual({
    customerPayment: "1000.00",
    customerBalanceDecrease: "1000.00",
    commission: "20.00",
    commissionVat: "3.00",
    providerCost: "23.00",
    bankSettlement: "977.00",
    additionalStudentCharge: "0.00",
    duplicatePayment: false,
  });
  expect(() => phase2SettlementPreview("1000.00", "20.00", "3.00", "978.00")).toThrow(
    "settlement_amount_mismatch",
  );
});

it("acceptance 16: a complete statement matches its provider closing and an incomplete read never reports zero", () => {
  const input = {
    opening: "100.00",
    providerClosing: "850.00",
    complete: true,
    movements: [
      {
        id: "invoice",
        date: "2027-08-01",
        kind: "invoice" as const,
        amount: "1000.00",
      },
      {
        id: "payment",
        date: "2027-08-02",
        kind: "payment" as const,
        amount: "200.00",
      },
      {
        id: "credit",
        date: "2027-08-03",
        kind: "credit" as const,
        amount: "50.00",
      },
      {
        id: "advance",
        date: "2027-08-04",
        kind: "advance" as const,
        amount: "100.00",
      },
    ],
  };
  expect(phase2Statement(input)).toMatchObject({
    status: "matched",
    opening: "100.00",
    closing: "850.00",
    unallocated: "100.00",
    reasons: [],
  });
  expect(phase2Statement({ ...input, providerClosing: "849.00" })).toMatchObject({
    status: "mismatch",
    closing: "850.00",
    reasons: ["provider_closing_differs"],
  });
  expect(
    phase2Statement({
      ...input,
      complete: false,
      missing: ["opening_journals", "provider_settlements"],
    }),
  ).toMatchObject({
    status: "incomplete",
    opening: null,
    closing: null,
    lines: [],
    reasons: ["opening_journals", "provider_settlements"],
  });
});

it("acceptance 13: only a failed sibling part is corrected; the completed part is recovered without another POST", async () => {
  const provider = createIsolatedProvider();
  const posted: string[] = [];
  const request = provider.request.bind(provider);
  provider.request = async (r) => {
    posted.push(String(r.payload["external_id"]));
    return request(r);
  };
  const payment = (part: string): DispatchRequest => ({
    kind: "payment",
    method: "POST",
    organization: "isolated-phase2",
    idempotencyKey:
      part === "a"
        ? "00000000-0000-4000-8000-0000000000a1"
        : "00000000-0000-4000-8000-0000000000b1",
    payload: {
      amount: "5.00",
      currency: "SAR",
      date: "2027-08-01",
      paid_through_account: "cash",
      external_id: `synthetic:sibling:${part}`,
      invoice_payments: [{ invoice: `invoice-${part}`, amount: "5.00", amount_to_pcy: "5.00" }],
    },
  });
  const first = payment("a"),
    second = payment("b");
  const allocated = [first, second]
    .flatMap((item) => item.payload["invoice_payments"] as JsonRow[])
    .reduce((sum, allocation) => sum + money(allocation["amount"]), 0n);
  expect(allocated).toBe(money("10.00"));
  expect((await dispatchFinancial(provider, first)).outcome).toBe("succeeded");
  expect((await dispatchFinancial(provider, second, ["provider_part_failed"])).outcome).toBe(
    "needs_review",
  );
  expect(posted).toEqual(["synthetic:sibling:a"]);
  expect((await dispatchFinancial(provider, second)).outcome).toBe("succeeded");
  expect((await recoverFinancial(provider, first)).outcome).toBe("succeeded");
  expect(posted).toEqual(["synthetic:sibling:a", "synthetic:sibling:b"]);
});
