import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  tables: {} as Record<string, unknown>,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from },
}));
import { collectionWafeqProgress } from "@/lib/wafeq-collection-progress.server";
beforeEach(() => {
  mocks.tables = {
    sf_collections: {
      status: "pending_accounting",
      method: "cash",
      wafeq_id: null,
      accounting_confirmed: false,
    },
    sf_allocations: [{ obligation_id: "old" }],
    sf_obligations: [{ id: "old", wafeq_id: null }],
    wf_operations: [],
    sf_pending_transfers: null,
  };
  mocks.from.mockImplementation((table: string) => {
    let payment = false;
    const result = () => ({
      data: payment ? null : mocks.tables[table],
      error: null,
    });
    const q = {
      select: () => q,
      eq: (key: string, value: unknown) => {
        if (key === "source_type" && value === "sf_collections") payment = true;
        return q;
      },
      in: () => q,
      single: async () => result(),
      maybeSingle: async () => result(),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return q;
  });
});
it.each([
  "school without Wafeq",
  "pre-integration collection",
  "connected school with untracked historical dues",
])("does not invent blocked invoices for %s", async () => {
  expect(await collectionWafeqProgress("org", "collection")).toBeNull();
});
it("retains genuine blocked tracked invoice attempts", async () => {
  mocks.tables["wf_operations"] = [
    {
      source_id: "old",
      operation: "invoice.create",
      state: "blocked",
      wafeq_id: null,
    },
  ];
  expect(await collectionWafeqProgress("org", "collection")).toMatchObject({
    invoice: "blocked",
    payment: "blocked",
    missingObligations: ["old"],
  });
});
it("retains official historical confirmation even if its connection no longer operates", async () => {
  mocks.tables["sf_collections"] = {
    status: "posted",
    method: "cash",
    wafeq_id: "pay",
    accounting_confirmed: true,
  };
  expect(await collectionWafeqProgress("org", "collection")).toMatchObject({
    payment: "done",
    documentId: "pay",
  });
});
