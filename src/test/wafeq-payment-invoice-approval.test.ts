import { describe, expect, it, vi } from "vitest";
import { ensurePaymentInvoicesIssued } from "@/lib/wafeq/payment-invoice-approval";
import type { FinancialProvider } from "@/lib/wafeq/worker";
import type { JsonRow } from "@/lib/wafeq/financial";
const invoice = (id: string, status: string, extra: JsonRow = {}): JsonRow => ({
  id,
  organization_id: "org",
  contact: "student-contact",
  currency: "SAR",
  amount: "1000.00",
  tax_amount: "0.00",
  balance: "1000.00",
  status,
  journal: status === "DRAFT" ? null : `jou_${id}`,
  ...extra,
});
function setup(store: Record<string, JsonRow>) {
  const provider: FinancialProvider = {
    mode: "isolated",
    request: vi.fn(),
    search: vi.fn(),
    retrieve: vi.fn(async (_k, id) => store[id] ?? null),
  };
  const finalize = vi.fn(async (doc: JsonRow) => {
    store[String(doc["id"])] = {
      ...store[String(doc["id"])]!,
      status: "SENT",
      journal: "jou_new",
    };
  });
  return { provider, finalize };
}
const payload = (rows: [string, string][]): JsonRow => ({
  currency: "SAR",
  external_id: "rikaz:sf_collections:c1",
  invoice_payments: rows.map(([invoice, amount]) => ({
    invoice,
    amount,
    amount_to_pcy: amount,
  })),
});
describe("invoice approval before a recorded payment", () => {
  it("approves a draft once, then accepts the payment only after the approval is read back", async () => {
    const store = { a: invoice("a", "DRAFT") };
    const { provider, finalize } = setup(store);
    await ensurePaymentInvoicesIssued(
      provider,
      payload([["a", "500.00"]]),
      "org",
      "student-contact",
      finalize,
    );
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(store.a["status"]).toBe("SENT");
  });
  it("records the payment directly on an already approved invoice", async () => {
    const { provider, finalize } = setup({
      a: invoice("a", "PARTIALLY_PAID", { balance: "700.00" }),
    });
    await ensurePaymentInvoicesIssued(
      provider,
      payload([["a", "500.00"]]),
      "org",
      "student-contact",
      finalize,
    );
    expect(finalize).not.toHaveBeenCalled();
  });
  it("checks every invoice of a multi-invoice distribution and approves only the drafts", async () => {
    const store = { a: invoice("a", "SENT"), b: invoice("b", "DRAFT") };
    const { provider, finalize } = setup(store);
    await ensurePaymentInvoicesIssued(
      provider,
      payload([
        ["a", "100.00"],
        ["b", "200.00"],
      ]),
      "org",
      "student-contact",
      finalize,
    );
    expect(finalize.mock.calls.map((c) => c[0]["id"])).toEqual(["b"]);
  });
  it("changes nothing when any original is missing, belongs to another student or is overpaid", async () => {
    for (const store of [
      { a: invoice("a", "DRAFT") },
      {
        a: invoice("a", "DRAFT"),
        b: invoice("b", "SENT", { contact: "other" }),
      },
      {
        a: invoice("a", "DRAFT"),
        b: invoice("b", "SENT", { balance: "10.00" }),
      },
    ] as Record<string, JsonRow>[]) {
      const { provider, finalize } = setup(store);
      await expect(
        ensurePaymentInvoicesIssued(
          provider,
          payload([
            ["a", "100.00"],
            ["b", "200.00"],
          ]),
          "org",
          "student-contact",
          finalize,
        ),
      ).rejects.toThrow();
      expect(finalize).not.toHaveBeenCalled();
    }
  });
  it("stops without a payment when the approval cannot be proven afterwards", async () => {
    const { provider } = setup({ a: invoice("a", "DRAFT") });
    await expect(
      ensurePaymentInvoicesIssued(
        provider,
        payload([["a", "100.00"]]),
        "org",
        "student-contact",
        async () => {
          /* response lost */
        },
      ),
    ).rejects.toThrow("invoice_finalize_unknown");
  });
  it("refuses an allocation without an original invoice", async () => {
    const { provider, finalize } = setup({});
    await expect(
      ensurePaymentInvoicesIssued(
        provider,
        payload([["", "100.00"]]),
        "org",
        "student-contact",
        finalize,
      ),
    ).rejects.toThrow("payment_original_invoice_required");
  });
});
