import { beforeEach, describe, it, expect, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc, from },
}));
import {
  simulateFinancialOperation,
  stageWafeqSourceJourney,
  runExternalWafeqWorker,
} from "../lib/wafeq-financial.server";
const claim = () => ({
  fence: 1,
  operation: "contact.create",
  idempotency_key: crypto.randomUUID(),
  organization_id: "synthetic:connection",
  attempts: 1,
  request: {
    name: "Synthetic contact",
    external_id: "fact",
    _document_kind: "contact",
    _simulation_blockers: [],
  },
  source: { school_id: "school" },
});
beforeEach(() => {
  from.mockReset();
  from.mockImplementation(() => {
    const q = {
      select: () => q,
      eq: () => q,
      in: async () => ({ data: [], error: null }),
    };
    return q;
  });
  rpc.mockReset();
  rpc.mockImplementation((fn) =>
    Promise.resolve({
      data: fn === "_wf_sim_claim" ? claim() : null,
      error: null,
    }),
  );
});
describe("fenced server worker dispatch", () => {
  it("dispatches the contract and completes through the saved fence", async () => {
    expect(await simulateFinancialOperation("actor", "org", "connection", "operation")).toEqual({
      simulationOnly: true,
      outcome: "succeeded",
      realPostingEnabled: false,
    });
    expect(rpc).toHaveBeenCalledWith(
      "_wf_sim_finish",
      expect.objectContaining({
        _fence: 1,
        _outcome: "succeeded",
        _result: expect.objectContaining({
          synthetic: true,
          providerAcceptance: false,
          noExternalRequest: true,
        }),
      }),
    );
  });
  it("missing policy completes as needs review, not official success", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve({
        data:
          fn === "_wf_sim_claim"
            ? {
                ...claim(),
                request: { ...claim().request, _simulation_blockers: ["D02"] },
              }
            : null,
        error: null,
      }),
    );
    expect(
      (await simulateFinancialOperation("actor", "org", "connection", "operation")).outcome,
    ).toBe("needs_review");
  });
  it("failed claim never reaches completion or transport", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
    await expect(
      simulateFinancialOperation("actor", "org", "connection", "operation"),
    ).rejects.toThrow();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("stale completion remains failed", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        fn === "_wf_sim_finish"
          ? { data: null, error: { message: "expired" } }
          : { data: claim(), error: null },
      ),
    );
    await expect(
      simulateFinancialOperation("actor", "org", "connection", "operation"),
    ).rejects.toThrow();
  });
});
describe("trusted source dependency staging", () => {
  it("real worker refuses a non-test backend before any database request", async () => {
    vi.stubEnv("SUPABASE_URL", "https://api.kalmalki.com");
    await expect(runExternalWafeqWorker("actor", "org")).rejects.toThrow(
      "wafeq_test_backend_required",
    );
    expect(rpc).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
  it("a payment never creates its invoice: an allocation without an original invoice stops with the reason", async () => {
    rpc.mockImplementation((fn, args) =>
      Promise.resolve({
        data:
          fn === "_wf_source_projection"
            ? {
                source: {
                  id: args._id,
                  source_type: args._type,
                  school_id: "school",
                  amount: "10",
                  date: "2026-12-13",
                  method: "cash",
                  status: "pending_accounting",
                  allocations: [
                    {
                      obligation_id: "obligation",
                      school_id: "school",
                      amount: "10",
                    },
                  ],
                },
                mapping_snapshot: {},
                source_hash: "trusted-database-hash",
              }
            : true,
        error: null,
      }),
    );
    await expect(
      stageWafeqSourceJourney(
        "actor",
        "org",
        "connection",
        "sf_collections",
        "collection",
        "event",
      ),
    ).rejects.toThrow("payment_original_invoice_required");
    expect(rpc.mock.calls.some(([fn]) => fn === "_wf_stage_journey")).toBe(false);
  });
  it("failed source projection never stages a dependency or parent", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        fn === "_wf_source_projection"
          ? { data: null, error: { message: "denied" } }
          : { data: null, error: null },
      ),
    );
    await expect(
      stageWafeqSourceJourney("actor", "org", "connection", "sf_collections", "collection"),
    ).rejects.toThrow();
    expect(rpc.mock.calls.some(([fn]) => fn === "_wf_stage_preview")).toBe(false);
  });
});
it("ordinary collection reuses a saved successful invoice rather than staging it again", async () => {
  from.mockImplementation(() => {
    const q = {
      select: () => q,
      eq: () => q,
      in: async () => ({
        data: [{ source_id: "obligation", wafeq_id: "saved-invoice" }],
        error: null,
      }),
    };
    return q;
  });
  rpc.mockImplementation((fn, args) =>
    Promise.resolve({
      data:
        fn === "_wf_source_projection"
          ? {
              source: {
                id: args._id,
                source_type: args._type,
                school_id: "school",
                student_id: "student",
                amount: "10",
                date: "2026-12-13",
                method: "cash",
                status: "pending_accounting",
                allocations: [
                  {
                    obligation_id: "obligation",
                    school_id: "school",
                    amount: "10",
                  },
                ],
              },
              mapping_snapshot: {},
              source_hash: "trusted-database-hash",
            }
          : fn === "_wf_stage_journey"
            ? { root: "payment-operation" }
            : null,
      error: null,
    }),
  );
  const result = await stageWafeqSourceJourney(
    "actor",
    "org",
    "connection",
    "sf_collections",
    "collection",
    "event",
  );
  expect(result.dependencies).toEqual([]);
  const nodes = rpc.mock.calls.find(([fn]) => fn === "_wf_stage_journey")?.[1]._nodes;
  expect(nodes).toHaveLength(1);
  expect(nodes[0].request.invoice_payments).toEqual([
    { invoice: "saved-invoice", amount: "10", amount_to_pcy: "10" },
  ]);
  expect(rpc.mock.calls.filter(([fn]) => fn === "_wf_source_projection")).toHaveLength(1);
});
