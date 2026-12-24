import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
const dispatchFinancial = vi.hoisted(() => vi.fn());
const recoverFinancial = vi.hoisted(() => vi.fn());
const createWafeqHttpProvider = vi.hoisted(() => vi.fn(() => ({ mode: "external" })));
const wafeqSecret = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc, from },
}));
vi.mock("../lib/wafeq/worker", () => ({ dispatchFinancial, recoverFinancial }));
vi.mock("../lib/wafeq-transport.server", () => ({ createWafeqHttpProvider }));
vi.mock("../lib/wafeq.server", () => ({ wafeqSecret }));

import { runApprovedWafeqTestOperation } from "../lib/wafeq-financial.server";

const operationId = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e";
const org = "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074";
const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const actor = "d3e704be-32b4-4cce-9b8b-7e459d143783";
let operationState = "pending";
let allowed = true;

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  operationState = "pending";
  allowed = true;
  rpc.mockReset();
  from.mockReset();
  dispatchFinancial.mockReset();
  recoverFinancial.mockReset();
  createWafeqHttpProvider.mockClear();
  wafeqSecret.mockReset();
  wafeqSecret.mockResolvedValue({
    auth_method: "oauth",
    access_token: "not-logged",
  });
  from.mockImplementation((table: string) => ({
    select: () => ({
      eq: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { invoice_manual_required: false },
            error: null,
          }),
          single: async () =>
            table === "wf_operations"
              ? {
                  data: {
                    id: operationId,
                    state: operationState,
                    wafeq_id: operationState === "succeeded" ? "inv_saved" : null,
                  },
                  error: null,
                }
              : {
                  data: {
                    revision: 1,
                    status: "connected",
                    environment: "demo",
                    financial_posting_enabled: false,
                    wafeq_organization_id: "org_test",
                  },
                  error: null,
                },
        }),
      }),
    }),
  }));
  rpc.mockImplementation(async (fn: string) => ({
    data:
      fn === "_wf_test_operation_allowed"
        ? allowed
        : fn === "_wf_fin_claim"
          ? {
              revision: 1,
              fence: 2,
              operation: "invoice.create",
              idempotency_key: crypto.randomUUID(),
              organization: "org_test",
              attempts: 1,
              request: {
                _document_kind: "invoice",
                external_id: "rikaz:test",
                currency: "SAR",
                status: "DRAFT",
              },
            }
          : null,
    error: null,
  }));
  dispatchFinancial.mockResolvedValue({
    outcome: "succeeded",
    retrySeconds: 0,
    result: { documentId: "inv_official", noExternalRequest: false },
  });
});

describe("single scoped Wafeq test execution", () => {
  it("executes only the selected operation and finishes with the verified official ID", async () => {
    const result = await runApprovedWafeqTestOperation(actor, org, connection, operationId);
    expect(result).toMatchObject({
      operationId,
      outcome: "succeeded",
      documentId: "inv_official",
      replay: false,
      externalSend: true,
      generalPostingEnabled: false,
    });
    expect(dispatchFinancial).toHaveBeenCalledTimes(1);
    expect(recoverFinancial).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith(
      "_wf_fin_finish",
      expect.objectContaining({
        _id: operationId,
        _outcome: "succeeded",
        _document: "inv_official",
      }),
    );
    expect(rpc.mock.calls.filter(([fn]) => fn === "_wf_fin_claim")).toHaveLength(1);
  });

  it("resolves a blocked payment dependency before claiming that same operation", async () => {
    operationState = "blocked";
    await runApprovedWafeqTestOperation(actor, org, connection, operationId);
    expect(rpc).toHaveBeenCalledWith(
      "_wf_fin_resolve",
      expect.objectContaining({ _id: operationId }),
    );
    expect(rpc.mock.calls.findIndex(([fn]) => fn === "_wf_fin_resolve")).toBeLessThan(
      rpc.mock.calls.findIndex(([fn]) => fn === "_wf_fin_claim"),
    );
  });

  it("refreshes a never-attempted blocked student preview from the current source before resolving it", async () => {
    from.mockImplementation((table: string) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { invoice_manual_required: false },
              error: null,
            }),
            single: async () =>
              table === "wf_operations"
                ? {
                    data: {
                      id: operationId,
                      state: "blocked",
                      wafeq_id: null,
                      attempts: 0,
                      source_type: "sf_obligations",
                      source_id: "f301821e-0dc4-46f1-be8b-700a2d9848fd",
                    },
                    error: null,
                  }
                : {
                    data: {
                      revision: 1,
                      status: "connected",
                      environment: "demo",
                      financial_posting_enabled: false,
                      wafeq_organization_id: "org_test",
                    },
                    error: null,
                  },
          }),
        }),
      }),
    }));
    const base = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (fn: string, args: unknown) =>
      fn === "_wf_source_projection"
        ? {
            data: {
              source: {
                id: "f301821e-0dc4-46f1-be8b-700a2d9848fd",
                source_type: "sf_obligations",
                school_id: "school",
                amount: 1000,
              },
              source_hash: "hash",
              mapping_snapshot: { mappings: [] },
            },
            error: null,
          }
        : fn === "_wf_stage_journey"
          ? { data: { root: operationId }, error: null }
          : base(fn, args),
    );
    await runApprovedWafeqTestOperation(actor, org, connection, operationId);
    const order = (name: string) => rpc.mock.calls.findIndex(([fn]) => fn === name);
    expect(order("_wf_stage_journey")).toBeGreaterThan(-1);
    expect(order("_wf_stage_journey")).toBeLessThan(order("_wf_fin_resolve"));
    expect(order("_wf_fin_resolve")).toBeLessThan(order("_wf_fin_claim"));
  });

  it("refuses to execute when the refreshed preview is a different operation", async () => {
    from.mockImplementation((table: string) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { invoice_manual_required: false },
              error: null,
            }),
            single: async () =>
              table === "wf_operations"
                ? {
                    data: {
                      id: operationId,
                      state: "blocked",
                      wafeq_id: null,
                      attempts: 0,
                      source_type: "sf_obligations",
                      source_id: "f301821e-0dc4-46f1-be8b-700a2d9848fd",
                    },
                    error: null,
                  }
                : {
                    data: {
                      revision: 1,
                      status: "connected",
                      environment: "demo",
                      financial_posting_enabled: false,
                      wafeq_organization_id: "org_test",
                    },
                    error: null,
                  },
          }),
        }),
      }),
    }));
    const base = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (fn: string, args: unknown) =>
      fn === "_wf_source_projection"
        ? {
            data: {
              source: {
                id: "x",
                source_type: "sf_obligations",
                school_id: "school",
                amount: 1000,
              },
              source_hash: "hash",
              mapping_snapshot: { mappings: [] },
            },
            error: null,
          }
        : fn === "_wf_stage_journey"
          ? { data: { root: "another-operation" }, error: null }
          : base(fn, args),
    );
    await expect(
      runApprovedWafeqTestOperation(actor, org, connection, operationId),
    ).rejects.toThrow("operation_not_claimable");
    expect(rpc.mock.calls.some(([fn]) => fn === "_wf_fin_claim")).toBe(false);
    expect(dispatchFinancial).not.toHaveBeenCalled();
  });

  it("returns a saved success without another claim or external request", async () => {
    operationState = "succeeded";
    const result = await runApprovedWafeqTestOperation(actor, org, connection, operationId);
    expect(result).toMatchObject({
      outcome: "succeeded",
      documentId: "inv_saved",
      replay: true,
      externalSend: false,
    });
    expect(dispatchFinancial).not.toHaveBeenCalled();
    expect(recoverFinancial).not.toHaveBeenCalled();
    expect(
      rpc.mock.calls.filter(([fn]) => fn === "_wf_fin_claim" || fn === "_wf_fin_recovery_claim"),
    ).toHaveLength(0);
  });

  it("rejects an operation outside the owner MOCK scope before reading credentials or dispatching", async () => {
    allowed = false;
    await expect(
      runApprovedWafeqTestOperation(actor, org, connection, operationId),
    ).rejects.toThrow("scoped_test_operation_required");
    expect(wafeqSecret).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
    expect(dispatchFinancial).not.toHaveBeenCalled();
  });
});
