import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  secret: vi.fn(),
  search: vi.fn(),
  retrieve: vi.fn(),
  dispatch: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: mocks,
}));
vi.mock("../lib/wafeq.server", () => ({ wafeqSecret: mocks.secret }));
vi.mock("../lib/wafeq-transport.server", () => ({
  createWafeqHttpProvider: () => ({
    mode: "external",
    search: mocks.search,
    retrieve: mocks.retrieve,
    request: mocks.dispatch,
  }),
}));
import { inspectExistingWafeqPayment } from "../lib/wafeq-financial.server";
const snapshot = {
  school_link: { approved: true },
  linked_student_customer: {
    status: "linked",
    student_id: "student",
    contact_id: "customer",
  },
  mappings: [
    {
      category: "payment",
      key: "mada",
      approved: true,
      value: { account_id: "actual-account" },
    },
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
  ],
};
let linked: boolean, unchanged: boolean;
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  Object.values(mocks).forEach((m) => m.mockReset());
  linked = true;
  unchanged = true;
  mocks.secret.mockResolvedValue({
    auth_method: "oauth",
    access_token: "test",
  });
  mocks.search.mockResolvedValue({ complete: true, documents: [] });
  mocks.retrieve.mockResolvedValue({
    id: "invoice",
    organization_id: "org_jCBmR86vFM3esU",
    status: "SENT",
    journal: "journal",
    currency: "SAR",
    contact: "customer",
    balance: 250,
  });
  mocks.from.mockImplementation((table: string) => {
    const chain = {
      eq: () => chain,
      in: async () => ({
        data: linked
          ? [
              {
                source_type: "sf_obligations",
                source_id: "obligation",
                state: "succeeded",
                wafeq_id: "invoice",
              },
            ]
          : [],
        error: null,
      }),
      single: async () => ({
        data:
          table === "wf_connections"
            ? {
                environment: "demo",
                status: "connected",
                financial_posting_enabled: false,
                wafeq_organization_id: "org_jCBmR86vFM3esU",
              }
            : {
                source_type: "sf_collections",
                source_id: "collection",
                operation: "payment.create",
                state: "failed",
                last_error: "dead_letter",
                wafeq_id: null,
                dependency_ids: ["dep"],
                source_hash: "trusted",
                mapping_snapshot: unchanged ? snapshot : {},
              },
        error: null,
      }),
    };
    return { select: () => chain };
  });
  mocks.rpc.mockImplementation(async (fn: string) => ({
    error: null,
    data:
      fn === "_wf_test_operation_allowed"
        ? true
        : {
            source: {
              id: "collection",
              source_type: "sf_collections",
              student_id: "student",
              school_id: "school",
              date: "2026-12-14",
              method: "mada",
              status: "pending_accounting",
              amount: 250,
              allocations: [
                {
                  obligation_id: "obligation",
                  school_id: "school",
                  amount: 250,
                },
              ],
            },
            source_hash: "trusted",
            mapping_snapshot: snapshot,
          },
  }));
});
it("previews the existing failed payment with current invoice/absence proof but never resets it", async () => {
  expect(
    await inspectExistingWafeqPayment("owner", "org", "connection", "operation"),
  ).toMatchObject({
    amount: "250",
    accountId: "actual-account",
    contactId: "customer",
    noExistingReceipt: true,
    blockers: ["operation_terminal_failure"],
    providerWrites: 0,
    financialPostingEnabled: false,
  });
  expect(mocks.rpc.mock.calls.map(([fn]) => fn)).not.toEqual(
    expect.arrayContaining(["_wf_fin_claim", "_wf_fin_resolve", "_wf_fin_finish"]),
  );
  expect(mocks.dispatch).not.toHaveBeenCalled();
});
it("missing invoice is not silently replaced with an advance or newly created invoice", async () => {
  linked = false;
  const r = await inspectExistingWafeqPayment("owner", "org", "connection", "operation");
  expect(r.blockers).toContain("invoice_dependency_unresolved");
  expect(r.advance).toEqual([]);
  expect(r.noExistingReceipt).toBe(false);
  expect(mocks.dispatch).not.toHaveBeenCalled();
});
it("flags a changed saved mapping without modifying the operation or granting a retry", async () => {
  unchanged = false;
  expect(
    (await inspectExistingWafeqPayment("owner", "org", "connection", "operation")).blockers,
  ).toContain("source_or_mapping_changed");
  expect(mocks.dispatch).not.toHaveBeenCalled();
});
