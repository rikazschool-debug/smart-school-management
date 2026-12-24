import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  secret: vi.fn(),
  dispatch: vi.fn(),
  recover: vi.fn(),
  retrieve: vi.fn(),
  search: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: mocks,
}));
vi.mock("../lib/wafeq.server", () => ({ wafeqSecret: mocks.secret }));
vi.mock("../lib/wafeq/worker", () => ({
  dispatchFinancial: mocks.dispatch,
  recoverFinancial: mocks.recover,
}));
vi.mock("../lib/wafeq-transport.server", () => ({
  createWafeqHttpProvider: () => ({
    retrieve: mocks.retrieve,
    search: mocks.search,
    mode: "external",
  }),
}));
import { runApprovedWafeqTestOperation } from "../lib/wafeq-financial.server";
import {
  approvedPaymentOperation,
  approvedInvoiceId,
  approvedConnection,
  approvedOrganization,
} from "../lib/wafeq/approved-invoice";
let state: string, lastError: string | null;
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  Object.values(mocks).forEach((m) => m.mockReset());
  state = "blocked";
  lastError = null;
  mocks.secret.mockResolvedValue({
    auth_method: "oauth",
    access_token: "test-only",
  });
  const chain = {
    eq: () => chain,
    in: () => ({
      data: [
        {
          source_type: "sf_obligations",
          source_id: "obligation",
          state: "succeeded",
          wafeq_id: approvedInvoiceId,
        },
      ],
      error: null,
    }),
    single: async () => ({
      data: {
        id: approvedPaymentOperation,
        state,
        wafeq_id: null,
        last_error: lastError,
        attempts: 1,
        source_type: "sf_collections",
        source_id: "collection",
        dependency_ids: ["dependency"],
      },
      error: null,
    }),
  };
  mocks.from.mockReturnValue({ select: () => chain });
  mocks.rpc.mockImplementation(async (fn: string) => ({
    error: null,
    data:
      fn === "_wf_test_operation_allowed"
        ? true
        : fn === "_wf_source_projection"
          ? {
              source: {
                id: "collection",
                source_type: "sf_collections",
                school_id: "school",
                student_id: "student",
                date: "2026-12-14",
                amount: 250,
                status: "pending_accounting",
                method: "mada",
                allocations: [
                  {
                    obligation_id: "obligation",
                    amount: 250,
                    school_id: "school",
                  },
                ],
              },
              mapping_snapshot: {
                school_link: { approved: true },
                linked_student_customer: {
                  status: "linked",
                  student_id: "student",
                  contact_id: "contact",
                },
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
                    category: "payment",
                    key: "mada",
                    approved: true,
                    value: { account_id: "pos_clearing" },
                  },
                ],
              },
            }
          : ["_wf_fin_claim", "_wf_fin_recovery_claim"].includes(fn)
            ? {
                revision: 1,
                fence: 2,
                operation: "payment.create",
                idempotency_key: "same-saved-key",
                organization: approvedOrganization,
                attempts: 1,
                request: {
                  amount: 250,
                  currency: "SAR",
                  date: "2026-12-14",
                  paid_through_account: "pos_clearing",
                  external_id: "rikaz:sf_collections:collection",
                  invoice_payments: [
                    {
                      invoice: approvedInvoiceId,
                      amount: 250,
                      amount_to_pcy: 250,
                    },
                  ],
                },
              }
            : null,
  }));
  mocks.retrieve.mockResolvedValue({
    id: approvedInvoiceId,
    organization_id: approvedOrganization,
    contact: "contact",
    status: "FINALIZED",
    currency: "SAR",
    amount: 250,
    tax_amount: 32.61,
    balance: 250,
    journal: "jr_invoice",
  });
  mocks.search.mockResolvedValue({ complete: true, documents: [] });
  mocks.dispatch.mockResolvedValue({
    outcome: "succeeded",
    retrySeconds: 0,
    result: { documentId: "pay_existing", noExternalRequest: false },
  });
  mocks.recover.mockResolvedValue({
    outcome: "succeeded",
    retrySeconds: 0,
    result: { documentId: "pay_recovered", noExternalRequest: true },
  });
});
it("requires the finalized existing invoice before sending the one saved 250 payment", async () => {
  const result = await runApprovedWafeqTestOperation(
    "owner",
    "org",
    approvedConnection,
    approvedPaymentOperation,
  );
  expect(result.documentId).toBe("pay_existing");
  expect(mocks.dispatch).toHaveBeenCalledTimes(1);
  expect(mocks.dispatch).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      idempotencyKey: "same-saved-key",
      payload: expect.objectContaining({
        amount: 250,
        invoice_payments: [{ invoice: approvedInvoiceId, amount: 250, amount_to_pcy: 250 }],
      }),
    }),
    [],
    1,
  );
});
it("refuses a draft without sending a payment", async () => {
  mocks.retrieve.mockResolvedValue({ status: "DRAFT", amount: 250 });
  await expect(
    runApprovedWafeqTestOperation("owner", "org", approvedConnection, approvedPaymentOperation),
  ).rejects.toThrow("payment_issued_invoice_required");
  expect(mocks.dispatch).not.toHaveBeenCalled();
});
it("refuses a prior receipt of the same actual collection reference", async () => {
  mocks.search.mockResolvedValue({
    complete: true,
    documents: [
      {
        external_id: "rikaz:sf_collections:collection",
        invoice_payments: [{ invoice: approvedInvoiceId, amount: 250 }],
      },
    ],
  });
  await expect(
    runApprovedWafeqTestOperation("owner", "org", approvedConnection, approvedPaymentOperation),
  ).rejects.toThrow("existing_payment_requires_readonly_reconciliation");
  expect(mocks.dispatch).not.toHaveBeenCalled();
});
it("unknown results recover by read only rather than repeating a payment", async () => {
  state = "unknown";
  expect(
    (
      await runApprovedWafeqTestOperation(
        "owner",
        "org",
        approvedConnection,
        approvedPaymentOperation,
      )
    ).documentId,
  ).toBe("pay_recovered");
  expect(mocks.recover).toHaveBeenCalledTimes(1);
  expect(mocks.dispatch).not.toHaveBeenCalled();
});
it("accepts the actual SENT invoice with its journal without finalizing it again", async () => {
  mocks.retrieve.mockResolvedValue({
    id: approvedInvoiceId,
    organization_id: approvedOrganization,
    contact: "contact",
    status: "SENT",
    currency: "SAR",
    amount: 250,
    tax_amount: 32.61,
    balance: 250,
    journal: "jr_invoice",
  });
  expect(
    (
      await runApprovedWafeqTestOperation(
        "owner",
        "org",
        approvedConnection,
        approvedPaymentOperation,
      )
    ).documentId,
  ).toBe("pay_existing");
  expect(mocks.dispatch).toHaveBeenCalledTimes(1);
});

it("persists worker rejection diagnostics before finishing the saved operation", async () => {
  mocks.dispatch.mockResolvedValue({
    outcome: "dead_letter",
    retrySeconds: 0,
    result: { code: "provider_rejected", status: 403 },
  });
  expect(
    (
      await runApprovedWafeqTestOperation(
        "owner",
        "org",
        approvedConnection,
        approvedPaymentOperation,
      )
    ).outcome,
  ).toBe("dead_letter");
  expect(mocks.rpc).toHaveBeenCalledWith(
    "_wf_audit",
    expect.objectContaining({
      _action: "worker.diagnostic",
      _after: expect.objectContaining({
        operation_id: approvedPaymentOperation,
        code: "provider_rejected",
        status: 403,
      }),
    }),
  );
  expect(mocks.dispatch).toHaveBeenCalledTimes(1);
});

it("records terminal rejection before any claim, credential read or provider request", async () => {
  state = "failed";
  lastError = "dead_letter";
  await expect(
    runApprovedWafeqTestOperation("owner", "org", approvedConnection, approvedPaymentOperation),
  ).rejects.toThrow("operation_terminal_failure");
  expect(mocks.rpc).toHaveBeenCalledWith(
    "_wf_audit",
    expect.objectContaining({
      _action: "worker.pre_send_refused",
      _after: expect.objectContaining({
        operation_id: approvedPaymentOperation,
        code: "operation_terminal_failure",
        attempts: 1,
        provider_request_sent: false,
        http_status: null,
      }),
    }),
  );
  expect(mocks.rpc.mock.calls.some(([fn]) => fn === "_wf_fin_claim")).toBe(false);
  expect(mocks.secret).not.toHaveBeenCalled();
  expect(mocks.retrieve).not.toHaveBeenCalled();
  expect(mocks.search).not.toHaveBeenCalled();
  expect(mocks.dispatch).not.toHaveBeenCalled();
  expect(mocks.recover).not.toHaveBeenCalled();
});
it("preserves the terminal gate code if the database rejects a raced claim", async () => {
  state = "failed";
  mocks.rpc.mockImplementation(async (fn: string) => ({
    error: fn === "_wf_fin_claim" ? { message: "operation_terminal_failure" } : null,
    data: fn === "_wf_test_operation_allowed" ? true : null,
  }));
  await expect(
    runApprovedWafeqTestOperation("owner", "org", approvedConnection, approvedPaymentOperation),
  ).rejects.toThrow("operation_terminal_failure");
  expect(mocks.dispatch).not.toHaveBeenCalled();
  expect(mocks.retrieve).not.toHaveBeenCalled();
});
