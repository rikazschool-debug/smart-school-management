import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: mocks,
}));
import { processRecordedCollection, prepareWafeqOutbox } from "@/lib/wafeq-financial.server";
const collection = "b76d5167-cc61-422e-b43c-36784d8a83c4";
let recorded: Record<string, unknown>,
  enabled: boolean,
  review: string,
  events: { id: string; action: string; subject_id: string }[];
const ranges = vi.fn();
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.clearAllMocks();
  recorded = {
    id: collection,
    method: "mada",
    status: "pending_accounting",
    wafeq_id: null,
    accounting_confirmed: false,
  };
  enabled = false;
  review = "pending";
  events = [];
  mocks.rpc.mockImplementation(async (name) => ({
    data:
      name === "_wf_source_projection"
        ? {
            source: {
              source_type: "sf_collections",
              id: collection,
              wafeq_id: "pay_DgB595ZWAUND7roCvKxSBB",
              accounting_confirmed: true,
            },
            mapping_snapshot: {},
            source_hash: "saved",
          }
        : null,
    error: null,
  }));
  mocks.from.mockImplementation((table: string) => {
    const q: Record<string, unknown> = {};
    for (const method of ["select", "eq", "in", "order", "or"]) q[method] = () => q;
    q["single"] = async () => ({
      data:
        table === "sf_collections"
          ? recorded
          : {
              id: "d286920e-72be-4245-b6cb-578a10c6b7a1",
              wafeq_id: "pay_DgB595ZWAUND7roCvKxSBB",
            },
      error: null,
    });
    q["maybeSingle"] = async () => ({
      data:
        table === "sf_pending_transfers"
          ? { status: review }
          : table === "sf_events"
            ? { id: "current-event" }
            : { event_id: "existing" },
      error: null,
    });
    q["range"] = async (start: number, end: number) => {
      ranges(start, end);
      return { data: events.slice(start, end + 1), error: null };
    };
    q["limit"] = () => q;
    q["then"] = (resolve: (value: unknown) => unknown) =>
      resolve({
        data:
          table === "wf_connections"
            ? [
                {
                  financial_posting_enabled: enabled,
                  status: "connected",
                  environment: "demo",
                  id: "connection",
                },
              ]
            : [],
        error: null,
      });
    return q;
  });
});
it("ordinary recorded payments stay queued while posting is disabled, with zero worker claim or provider call", async () => {
  expect(await processRecordedCollection("owner", "org", collection)).toMatchObject({
    queued: true,
    postingEnabled: false,
  });
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("the existing250 receipt returns its saved identity without restaging or sending", async () => {
  recorded = {
    ...recorded,
    wafeq_id: "pay_DgB595ZWAUND7roCvKxSBB",
    accounting_confirmed: true,
  };
  expect(await processRecordedCollection("owner", "org", collection)).toMatchObject({
    alreadyAccounted: true,
    documentId: recorded["wafeq_id"],
  });
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(ranges).not.toHaveBeenCalled();
});
it("a bank transfer cannot run the worker before accountant approval, even with a posting flag", async () => {
  recorded["method"] = "bank";
  enabled = true;
  expect(await processRecordedCollection("owner", "org", collection)).toMatchObject({
    bankReviewRequired: true,
    postingEnabled: false,
  });
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("an enabled authorized ordinary collection reaches the existing worker without a special test button", async () => {
  enabled = true;
  expect(await processRecordedCollection("owner", "org", collection)).toMatchObject({
    postingEnabled: true,
    processed: 0,
  });
  expect(mocks.rpc).toHaveBeenCalledWith("_wf_fin_recover_expired", expect.anything());
});
it("outbox events beyond the old50 window are visited and completed payments are reused without staging", async () => {
  events = Array.from({ length: 51 }, (_, i) => ({
    id: `event-${i}`,
    action: "collection_record",
    subject_id: collection,
  }));
  const r = await prepareWafeqOutbox("owner", "org", "connection");
  expect(r.prepared).toBe(51);
  expect(r.complete).toBe(true);
  expect(ranges.mock.calls).toEqual([
    [0, 49],
    [50, 99],
  ]);
  expect(mocks.rpc.mock.calls.some(([name]) => name === "_wf_stage_journey")).toBe(false);
});
it("outbox source failures remain visible rather than being silently lost", async () => {
  events = [{ id: "event", action: "collection_record", subject_id: collection }];
  mocks.rpc.mockImplementation(async (name) =>
    name === "_wf_source_projection"
      ? { data: null, error: { message: "payment_source_mismatch" } }
      : { data: true, error: null },
  );
  const r = await prepareWafeqOutbox("owner", "org", "connection");
  expect(r.needsReview).toBe(1);
  expect(r.issues).toEqual([{ eventId: "event", code: "payment_source_mismatch" }]);
});
