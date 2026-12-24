import { expect, it } from "vitest";
import {
  recoverFinancial,
  sameDocument,
  type DispatchRequest,
  type FinancialProvider,
} from "@/lib/wafeq/worker";
import type { JsonRow } from "@/lib/wafeq/financial";

const request: DispatchRequest = {
  kind: "invoice",
  method: "POST",
  organization: "org_jCBmR86vFM3esU",
  idempotencyKey: "708bbd99-e414-4e42-b7ef-eee7a84c8113",
  payload: {
    contact: "co_F44A7EhQa9eFEaipMbq9bd",
    branch: "br_PXkHQUgRqcUirChVrviAuL",
    currency: "SAR",
    invoice_date: "2026-12-16",
    invoice_due_date: "2026-12-16",
    invoice_number: "RZ-PREPAY-ACCEPT-20261216-01",
    external_id: "rikaz:acceptance:prepayment:20261216:01",
    status: "FINALIZED",
    tax_amount_type: "TAX_EXCLUSIVE",
    type: "PREPAYMENT",
    line_items: [
      {
        description: "دفعة مقدمة تجريبية لقبول التكامل",
        quantity: 1,
        unit_amount: "100.00",
        tax_rate: "tax_Ykun2b5GEeMZFZTMpvBQ32",
      },
    ],
  },
};

const actual = (overrides: JsonRow = {}): JsonRow => ({
  id: "inv_Mzb6p2k3DjTmpvapHUboVs",
  organization_id: request.organization,
  _kind: "invoice",
  ...request.payload,
  status: "SENT",
  amount: 115,
  tax_amount: 15,
  balance: 115,
  journal: "jou_fa6vB3PacodSA4UBcj4y2X",
  ...overrides,
});

it("accepts the provider SENT representation of a requested FINALIZED prepayment only with its official journal", () => {
  expect(sameDocument(request, actual())).toBe(true);
  expect(sameDocument(request, actual({ journal: null }))).toBe(false);
  expect(sameDocument(request, actual({ status: "DRAFT" }))).toBe(false);
});

const finalRequest: DispatchRequest = {
  ...request,
  idempotencyKey: "612a65dc-4d6d-45c4-ac57-f316e6bc9888",
  payload: {
    ...request.payload,
    type: undefined,
    invoice_number: "RZ-FINAL-ACCEPT-20261216-01",
    external_id: "rikaz:acceptance:final:20261216:01",
    line_items: [
      {
        description: "فاتورة نهائية تجريبية لقبول التكامل",
        account: "acc_4jk9zHBwUHGyipVVqo6jDm",
        quantity: 1,
        unit_amount: "200.00",
        tax_rate: "tax_Ykun2b5GEeMZFZTMpvBQ32",
      },
    ],
    prepayments: [
      {
        prepayment_invoice: "inv_Mzb6p2k3DjTmpvapHUboVs",
        tax_rate: "tax_Ykun2b5GEeMZFZTMpvBQ32",
        amount: "40.00",
      },
    ],
  },
};
const finalActual = (overrides: JsonRow = {}): JsonRow => ({
  id: "inv_9csopWYpX3GZmt3bW73UYo",
  organization_id: finalRequest.organization,
  _kind: "invoice",
  ...Object.fromEntries(
    Object.entries(finalRequest.payload).filter(([, value]) => value !== undefined),
  ),
  status: "PARTIALLY_PAID",
  amount: 230,
  tax_amount: 30,
  balance: 184,
  journal: "jou_fPqbNW5mEDTAgiFTobdBQf",
  prepayments: [
    {
      prepayment_invoice: "inv_Mzb6p2k3DjTmpvapHUboVs",
      tax_rate: "tax_Ykun2b5GEeMZFZTMpvBQ32",
      amount: 40,
      tax_amount: 6,
      rounding_amount: 0,
      total: 46,
    },
  ],
  ...overrides,
});

it("accepts PARTIALLY_PAID only for an exact issued partial-prepayment deduction and balance", () => {
  expect(sameDocument(finalRequest, finalActual())).toBe(true);
  expect(sameDocument(finalRequest, finalActual({ balance: 230 }))).toBe(false);
  expect(sameDocument(finalRequest, finalActual({ journal: null }))).toBe(false);
  expect(
    sameDocument(
      finalRequest,
      finalActual({
        prepayments: [
          {
            prepayment_invoice: "inv_Mzb6p2k3DjTmpvapHUboVs",
            tax_rate: "tax_Ykun2b5GEeMZFZTMpvBQ32",
            amount: 100,
            tax_amount: 15,
            rounding_amount: 0,
            total: 115,
          },
        ],
      }),
    ),
  ).toBe(false);
  expect(sameDocument(finalRequest, finalActual({ status: "DRAFT" }))).toBe(false);
});

it("recovers the existing prepayment by read without another write and still rejects changed accounting", async () => {
  let writes = 0;
  const provider: FinancialProvider = {
    mode: "external",
    authorize: async () => true,
    request: async () => {
      writes++;
      throw new Error("write_forbidden");
    },
    retrieve: async () => actual(),
    search: async () => ({ complete: true, documents: [actual()] }),
  };
  await expect(recoverFinancial(provider, request)).resolves.toMatchObject({
    outcome: "succeeded",
    result: { documentId: "inv_Mzb6p2k3DjTmpvapHUboVs", recovered: true },
  });
  expect(writes).toBe(0);
  expect(sameDocument(request, actual({ invoice_number: "DIFFERENT" }))).toBe(false);
});
