import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  secret: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: mocks,
}));
vi.mock("../lib/wafeq.server", () => ({ wafeqSecret: mocks.secret }));
import { finalizeApprovedWafeqInvoice } from "../lib/wafeq-invoice-finalize.server";
import {
  approvedInvoiceId,
  approvedInvoiceOperation,
  approvedConnection,
  approvedOrganization,
  requireNoInvoicePayment,
} from "../lib/wafeq/approved-invoice";
const request = {
  external_id: "rikaz:one",
  currency: "SAR",
  status: "DRAFT",
  contact: "student",
  branch: "girls",
  invoice_number: "RZ-one",
  tax_amount_type: "TAX_INCLUSIVE",
  line_items: [{ account: "revenue", quantity: 1, unit_amount: 250, tax_rate: "vat15" }],
  custom_fields: {
    "اسم ولي الأمر": "Test guardian",
    "رقم هوية ولي الأمر": "1999999990",
  },
};
let document: Record<string, unknown>,
  payments: Record<string, unknown>[],
  complete: boolean,
  balanced: boolean,
  writes: { method: string; body: unknown; url: string }[],
  authorized: boolean;
const transport: typeof fetch = async (input, init) => {
  const url = String(input),
    method = init?.method ?? "GET";
  if (method !== "GET") {
    writes.push({ method, body: JSON.parse(String(init?.body)), url });
    if (method !== "PATCH" || !url.endsWith(`/invoices/${approvedInvoiceId}/`))
      throw Error("unexpected_write");
    document = { ...document, status: "FINALIZED", journal: "jr_one" };
    return Response.json(document);
  }
  if (url.includes("/invoices/?")) return Response.json({ results: [document], next: null });
  if (url.endsWith(`/invoices/${approvedInvoiceId}/`)) return Response.json(document);
  if (url.includes("/payments/?"))
    return complete
      ? Response.json({ results: payments, next: null })
      : Response.json({}, { status: 403 });
  if (url.includes("/journal-line-items/?"))
    return Response.json({
      results: [
        { journal: "jr_one", amount_to_bcy: 250 },
        { journal: "jr_one", amount_to_bcy: -217.39 },
        { journal: "jr_one", amount_to_bcy: balanced ? -32.61 : -32 },
      ],
      next: null,
    });
  throw Error("unexpected_read");
};
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  mocks.rpc.mockReset();
  mocks.from.mockReset();
  mocks.secret.mockReset();
  document = {
    ...request,
    id: approvedInvoiceId,
    amount: 250,
    tax_amount: 32.61,
    balance: 250,
    journal: null,
    custom_fields: {
      cf_JzfDwRUn9wjTa2cAs9UciC: "Test guardian",
      cf_VkJGwfCJY666E95F87Rg2s: "1999999990",
    },
  };
  payments = [];
  complete = true;
  balanced = true;
  writes = [];
  authorized = true;
  mocks.rpc.mockImplementation(async (name: string) => ({
    error: null,
    data:
      name === "_wf_invoice_finalize_claim"
        ? {
            request,
            document_id: approvedInvoiceId,
            organization: approvedOrganization,
            revision: 1,
            fence: 2,
          }
        : name === "_wf_invoice_finalize_authorize"
          ? authorized
          : null,
  }));
  mocks.secret.mockResolvedValue({
    auth_method: "oauth",
    access_token: "test-only",
  });
  const chain = {
    eq: () => chain,
    single: async () => ({
      data: { request_payload: { external_id: "rikaz:payment:one" } },
      error: null,
    }),
  };
  mocks.from.mockReturnValue({ select: () => chain });
});
it("patches only the existing invoice status and verifies its unchanged amounts and balanced journal without paying", async () => {
  const result = await finalizeApprovedWafeqInvoice(
    "owner",
    "org",
    approvedConnection,
    approvedInvoiceOperation,
    transport,
  );
  expect(result).toMatchObject({
    status: "FINALIZED",
    amount: 250,
    tax: 32.61,
    balance: 250,
    journalBalanced: true,
    paymentSent: false,
    generalPostingEnabled: false,
    printingFinallyAccepted: false,
  });
  expect(writes).toEqual([
    {
      method: "PATCH",
      body: { status: "FINALIZED" },
      url: `https://api.wafeq.com/v1/invoices/${approvedInvoiceId}/`,
    },
  ]);
  expect(mocks.rpc).toHaveBeenCalledWith(
    "_wf_invoice_finalize_finish",
    expect.objectContaining({
      _id: approvedInvoiceOperation,
      _document: expect.objectContaining({ journal: "jr_one" }),
    }),
  );
});
it("recovers an already finalized invoice by read only without repeating a write", async () => {
  document["status"] = "FINALIZED";
  document["journal"] = "jr_one";
  expect(
    (
      await finalizeApprovedWafeqInvoice(
        "owner",
        "org",
        approvedConnection,
        approvedInvoiceOperation,
        transport,
      )
    ).changed,
  ).toBe(false);
  expect(writes).toEqual([]);
});
it("refuses another operation or production backend before any claim or secret", async () => {
  await expect(
    finalizeApprovedWafeqInvoice("owner", "org", approvedConnection, "other", transport),
  ).rejects.toThrow("approved_invoice_scope_required");
  vi.stubEnv("SUPABASE_URL", "https://api.kalmalki.com");
  await expect(
    finalizeApprovedWafeqInvoice(
      "owner",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow("approved_invoice_scope_required");
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.secret).not.toHaveBeenCalled();
});
it("refuses a denied owner claim before credentials or provider writes", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
  await expect(
    finalizeApprovedWafeqInvoice(
      "accountant",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow();
  expect(mocks.secret).not.toHaveBeenCalled();
  expect(writes).toEqual([]);
});
it("blocks finalization when an existing invoice payment has another reference", async () => {
  payments = [
    {
      external_id: "other",
      invoice_payments: [{ invoice: approvedInvoiceId, amount: 250 }],
    },
  ];
  await expect(
    finalizeApprovedWafeqInvoice(
      "owner",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow("existing_payment_requires_readonly_reconciliation");
  expect(writes).toEqual([]);
});
it("refuses incomplete payment enumeration, never assuming no previous payment", async () => {
  complete = false;
  await expect(
    finalizeApprovedWafeqInvoice(
      "owner",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow("complete_payment_search_required");
  expect(writes).toEqual([]);
});
it("refuses changed tax or missing guardian values before finalizing", async () => {
  document["tax_amount"] = 0;
  await expect(
    finalizeApprovedWafeqInvoice(
      "owner",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow("approved_invoice_changed");
  document["tax_amount"] = 32.61;
  document["custom_fields"] = {};
  await expect(
    finalizeApprovedWafeqInvoice(
      "owner",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow("approved_invoice_changed");
  expect(writes).toEqual([]);
});
it("does not record verification when the journal is unbalanced", async () => {
  balanced = false;
  await expect(
    finalizeApprovedWafeqInvoice(
      "owner",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow("balanced_journal_required");
  expect(mocks.rpc.mock.calls.some(([name]) => name === "_wf_invoice_finalize_finish")).toBe(false);
});
it("does not write when the authorization is revoked before a provider request", async () => {
  authorized = false;
  await expect(
    finalizeApprovedWafeqInvoice(
      "owner",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow("external_posting_disabled");
  expect(writes).toEqual([]);
});
it("duplicate detection rejects both exact references and expanded linked invoices but permits unrelated payments", () => {
  expect(() => requireNoInvoicePayment(true, [{ external_id: "same" }], "same")).toThrow(
    "existing_payment_requires_readonly_reconciliation",
  );
  expect(() =>
    requireNoInvoicePayment(
      true,
      [{ invoice_payments: [{ invoice: { id: approvedInvoiceId } }] }],
      "same",
    ),
  ).toThrow("existing_payment_requires_readonly_reconciliation");
  expect(() =>
    requireNoInvoicePayment(
      true,
      [
        {
          external_id: "other",
          invoice_payments: [{ invoice: "another_invoice" }],
        },
      ],
      "same",
    ),
  ).not.toThrow();
});
it("recovers Wafeq SENT with its journal by reads only and preserves the actual provider status", async () => {
  document["status"] = "SENT";
  document["journal"] = "jr_one";
  const result = await finalizeApprovedWafeqInvoice(
    "owner",
    "org",
    approvedConnection,
    approvedInvoiceOperation,
    transport,
  );
  expect(result).toMatchObject({
    changed: false,
    status: "SENT",
    journalBalanced: true,
    paymentSent: false,
  });
  expect(writes).toEqual([]);
  expect(mocks.rpc).toHaveBeenCalledWith(
    "_wf_invoice_finalize_finish",
    expect.objectContaining({
      _document: expect.objectContaining({ status: "SENT" }),
    }),
  );
});
it("refuses SENT without an accounting journal and never repeats finalization", async () => {
  document["status"] = "SENT";
  await expect(
    finalizeApprovedWafeqInvoice(
      "owner",
      "org",
      approvedConnection,
      approvedInvoiceOperation,
      transport,
    ),
  ).rejects.toThrow("finalized_journal_required");
  expect(writes).toEqual([]);
});
