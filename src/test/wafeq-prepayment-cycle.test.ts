import { expect, it } from "vitest";
import { money, moneyText, validateContract, type JsonRow } from "@/lib/wafeq/financial";
import { createIsolatedProvider } from "@/lib/wafeq/isolated-provider";
import { preflightStudentPayment } from "@/lib/wafeq/payment-proof";
import { dispatchFinancial, recoverFinancial, type DispatchRequest } from "@/lib/wafeq/worker";

const organization = "synthetic-prepayment-cycle";
const key = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const tax = (net: bigint) => (net * 15n) / 100n;

it("acceptance 12 proves the official prepaid cycle with partial and full deductions and no duplicate receipt", async () => {
  const provider = createIsolatedProvider();
  const originalRequest = provider.request.bind(provider);
  let prepaymentId = "",
    writes = 0;
  provider.request = async (input) => {
    writes++;
    const original = input.documentId
      ? await provider.retrieve("invoice", input.documentId, organization)
      : null;
    const response = await originalRequest(input);
    const document = response.document;
    if (!document) return response;
    Object.assign(document, { ...original, ...document });
    if (input.kind === "invoice") {
      const lines = Array.isArray(document["line_items"])
        ? (document["line_items"] as JsonRow[])
        : [];
      const net = lines.reduce((sum, line) => sum + money(line["unit_amount"]), 0n);
      const deductions = Array.isArray(document["prepayments"])
        ? (document["prepayments"] as JsonRow[])
        : [];
      const deductedNet = deductions.reduce(
        (sum, deduction) => sum + money(deduction["amount"]),
        0n,
      );
      document["amount"] = moneyText(net + tax(net));
      document["tax_amount"] = moneyText(tax(net));
      document["balance"] = moneyText(net + tax(net) - deductedNet - tax(deductedNet));
      document["journal"] = `journal-${String(document["id"])}`;
      document["prepayments_editable"] = document["type"] !== "PREPAYMENT";
      document["prepayments"] = deductions.map((deduction) => ({
        ...deduction,
        tax_amount: moneyText(tax(money(deduction["amount"]))),
        total: moneyText(money(deduction["amount"]) + tax(money(deduction["amount"]))),
      }));
    }
    if (input.kind === "payment") {
      document["journal"] = `journal-${String(document["id"])}`;
      const allocations = Array.isArray(document["invoice_payments"])
        ? (document["invoice_payments"] as JsonRow[])
        : [];
      for (const allocation of allocations) {
        const invoice = await provider.retrieve(
          "invoice",
          String(allocation["invoice"]),
          organization,
        );
        if (!invoice) throw new Error("missing_synthetic_invoice");
        invoice["balance"] = moneyText(money(invoice["balance"]) - money(allocation["amount"]));
        invoice["status"] = money(invoice["balance"]) === 0n ? "PAID" : "PARTIALLY_PAID";
      }
    }
    return response;
  };
  provider.availablePrepayments = async (input) => {
    const prepayment = prepaymentId
      ? await provider.retrieve("invoice", prepaymentId, organization)
      : null;
    if (!prepayment) return { complete: true, documents: [] };
    const target = input.invoice
      ? await provider.retrieve("invoice", input.invoice, organization)
      : null;
    const contact = input.contact ?? target?.["contact"];
    const paid = money(prepayment["balance"]) === 0n;
    return {
      complete: true,
      documents: [
        {
          id: prepaymentId,
          invoice_number: "SYN-ADVANCE",
          invoice_date: "2027-01-10",
          amount: 115,
          ineligibility_reasons:
            paid || contact !== prepayment["contact"] ? [] : ["not_fully_paid"],
          buckets: [
            {
              tax_rate: "tax15",
              tax_percent: 15,
              net: 100,
              tax: 15,
              remaining_net: 100,
              remaining_tax: 15,
              remaining_total: 115,
              deducted_amount: 0,
              deducted_tax_amount: 0,
              deductible: paid && contact === prepayment["contact"],
            },
          ],
        },
      ],
    };
  };
  const prepayment: DispatchRequest = {
    kind: "invoice",
    method: "POST",
    organization,
    idempotencyKey: key("901"),
    payload: {
      contact: "student-contact",
      branch: "branch-DHB",
      currency: "SAR",
      invoice_date: "2027-01-10",
      invoice_due_date: "2027-01-10",
      invoice_number: "SYN-ADVANCE",
      status: "FINALIZED",
      tax_amount_type: "TAX_EXCLUSIVE",
      type: "PREPAYMENT",
      line_items: [
        {
          description: "دفعة مقدمة اصطناعية",
          quantity: 1,
          unit_amount: "100.00",
          tax_rate: "tax15",
        },
      ],
    },
  };
  const advance = await dispatchFinancial(provider, prepayment);
  expect(advance.outcome).toBe("succeeded");
  prepaymentId = String(advance.result["documentId"]);
  const finalPayload = (amount: string): JsonRow => ({
    contact: "student-contact",
    branch: "branch-DHB",
    currency: "SAR",
    invoice_date: "2027-03-01",
    invoice_due_date: "2027-03-31",
    invoice_number: "SYN-FINAL",
    status: "FINALIZED",
    tax_amount_type: "TAX_EXCLUSIVE",
    line_items: [
      {
        description: "الفاتورة النهائية الاصطناعية",
        account: "revenue",
        quantity: 1,
        unit_amount: "200.00",
        tax_rate: "tax15",
      },
    ],
    prepayments: [{ prepayment_invoice: prepaymentId, tax_rate: "tax15", amount }],
  });
  const premature: DispatchRequest = {
    kind: "invoice",
    method: "POST",
    organization,
    idempotencyKey: key("902"),
    payload: finalPayload("40.00"),
  };
  expect((await dispatchFinancial(provider, premature)).result["code"]).toBe(
    "prepayment_not_deductible",
  );
  expect(writes).toBe(1);
  const payment: DispatchRequest = {
    kind: "payment",
    method: "POST",
    organization,
    idempotencyKey: key("903"),
    payload: {
      amount: "115.00",
      currency: "SAR",
      date: "2027-01-11",
      paid_through_account: "cash",
      contact: "student-contact",
      external_id: "synthetic:prepayment:only-receipt",
      invoice_payments: [{ invoice: prepaymentId, amount: "115.00", amount_to_pcy: "115.00" }],
    },
  };
  await preflightStudentPayment(provider, payment.payload, organization, "student-contact");
  const receipt = await dispatchFinancial(provider, payment);
  expect(receipt.outcome).toBe("succeeded");
  expect(await provider.retrieve("invoice", prepaymentId, organization)).toMatchObject({
    status: "PAID",
    balance: "0.00",
  });
  const partial = await dispatchFinancial(provider, premature);
  expect(partial.outcome).toBe("succeeded");
  const finalId = String(partial.result["documentId"]);
  expect(await provider.retrieve("invoice", finalId, organization)).toMatchObject({
    amount: "230.00",
    balance: "184.00",
    prepayments: [
      expect.objectContaining({
        amount: "40.00",
        tax_amount: "6.00",
        total: "46.00",
      }),
    ],
  });
  const completed = await dispatchFinancial(provider, {
    kind: "invoice",
    method: "PATCH",
    documentId: finalId,
    organization,
    idempotencyKey: key("904"),
    payload: {
      prepayments: [
        {
          prepayment_invoice: prepaymentId,
          tax_rate: "tax15",
          amount: "100.00",
        },
      ],
    },
  });
  expect(completed.outcome).toBe("succeeded");
  expect(await provider.retrieve("invoice", finalId, organization)).toMatchObject({
    amount: "230.00",
    balance: "115.00",
    prepayments: [
      expect.objectContaining({
        amount: "100.00",
        tax_amount: "15.00",
        total: "115.00",
      }),
    ],
  });
  const beforeRecovery = writes;
  expect((await recoverFinancial(provider, payment)).result["documentId"]).toBe(
    receipt.result["documentId"],
  );
  expect(writes).toBe(beforeRecovery);
  expect(
    (await provider.search("payment", String(payment.payload["external_id"]), organization))
      .documents,
  ).toHaveLength(1);
  expect(writes).toBe(4);
});

it("the prepayment exception cannot open discounts, nested advances or unrelated finalized invoices", () => {
  const prepayment: JsonRow = {
    contact: "c",
    currency: "SAR",
    invoice_date: "2027-01-10",
    invoice_due_date: "2027-01-10",
    invoice_number: "ADV",
    status: "FINALIZED",
    type: "PREPAYMENT",
    line_items: [{ description: "advance", quantity: 1, unit_amount: "100" }],
  };
  expect(validateContract("invoice", prepayment)["status"]).toBe("FINALIZED");
  expect(() => validateContract("invoice", { ...prepayment, discount_amount: "1" })).toThrow(
    "prepayment_discount_or_recognition_forbidden",
  );
  expect(() => validateContract("invoice", { ...prepayment, prepayments: [] })).toThrow(
    "prepayment_cannot_deduct_prepayment",
  );
  expect(() => validateContract("invoice", { ...prepayment, type: "CREDIT_INVOICE" })).toThrow(
    "posting_disabled",
  );
});
