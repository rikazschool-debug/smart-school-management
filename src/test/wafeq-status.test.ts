import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc, from },
}));
import { runWafeqSyncWorker, syncAccountingEvents } from "../lib/wafeq-status.server";
const connection = "22222222-2222-4222-8222-222222222222";
const approval = {
  id: "approval",
  connection,
  revision: 1,
  organization: "demo",
  resources: ["organization", "customers"],
  expiresAt: "2099-01-01T00:00:00Z",
  origin: "https://rikaz.test",
};
const secret = {
  org_id: "org",
  environment: "demo",
  status: "connected",
  revision: 1,
  wafeq_organization_id: "demo",
  read_approval: approval,
  auth_method: "api_key",
  api_key: "synthetic",
};
const originalEvent = {
  event_id: "event",
  attempt: 1,
  event_type: "contact.updated",
  organization_id: "demo",
  payload: { payload: { id: "doc", name: "old-event" } },
};
function query(data: unknown) {
  const q = {
    select: () => q,
    eq: () => q,
    in: () => q,
    order: () => q,
    limit: async () => ({ data, error: null }),
  };
  return q;
}
function mockEvent(
  event: unknown,
  operations: unknown[] = [
    {
      request_payload: { name: "current", external_id: "fact" },
      operation: "contact.create",
    },
  ],
) {
  let claims = 0;
  rpc.mockImplementation((fn) =>
    Promise.resolve({
      data:
        fn === "_wf_secret"
          ? secret
          : fn === "_wf_event_claim"
            ? claims++ === 0
              ? event
              : null
            : null,
      error: null,
    }),
  );
  from.mockImplementation(() => query(operations));
}
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  rpc.mockReset();
  from.mockReset();
  mockEvent(originalEvent);
});
describe("current external event state reader", () => {
  it("uses current retrieved state rather than old signed event contents", async () => {
    const network = vi.fn(
      async (_input: RequestInfo | URL) =>
        new Response('{"id":"doc","name":"current","external_id":"fact"}'),
    );
    expect(await syncAccountingEvents("actor", "org", connection, network)).toEqual({
      processed: 1,
      needsReview: 0,
      noBalanceChanges: true,
    });
    expect(String(network.mock.calls[0]?.[0])).toContain("/contacts/doc/");
    expect(rpc).toHaveBeenCalledWith(
      "_wf_event_read_finish_fenced",
      expect.objectContaining({ _matched: true, _approval_id: "approval" }),
    );
  });
  it("unlinked events stay review-only even after successful read", async () => {
    mockEvent(originalEvent, []);
    expect(
      (
        await syncAccountingEvents(
          "actor",
          "org",
          connection,
          vi.fn(async () => new Response('{"id":"doc"}')),
        )
      ).needsReview,
    ).toBe(1);
  });
  it("wrong event organization never makes an external read", async () => {
    mockEvent({ ...originalEvent, organization_id: "other" });
    const network = vi.fn();
    await expect(syncAccountingEvents("actor", "org", connection, network)).rejects.toThrow(
      "event_organization_changed",
    );
    expect(network).not.toHaveBeenCalled();
  });
  it("finishes malformed or unsupported events as review without requesting a document", async () => {
    mockEvent({
      ...originalEvent,
      event_type: "unsupported.created",
      payload: { payload: { id: "../unsafe" } },
    });
    const network = vi.fn();
    expect(await syncAccountingEvents("actor", "org", connection, network)).toEqual({
      processed: 0,
      needsReview: 1,
      noBalanceChanges: true,
    });
    expect(network).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith(
      "_wf_event_read_finish_fenced",
      expect.objectContaining({
        _event_id: "event",
        _resource: "organization",
        _matched: false,
      }),
    );
  });
});

describe("scheduled sync fencing", () => {
  it("a stale finish is deferred without crashing the whole scheduler", async () => {
    let claims = 0;
    rpc.mockImplementation((name: string) => {
      if (name === "_wf_sync_claim")
        return Promise.resolve({
          data:
            claims++ === 0
              ? {
                  connection,
                  org: "org",
                  actor: "actor",
                  resources: [],
                  lease: "old-lease",
                }
              : null,
          error: null,
        });
      if (name === "_wf_connection_authorize")
        return Promise.resolve({
          data: null,
          error: { message: "approval_changed" },
        });
      if (name === "_wf_sync_finish")
        return Promise.resolve({
          data: null,
          error: { message: "sync_fence_changed" },
        });
      return Promise.resolve({ data: null, error: null });
    });
    await expect(runWafeqSyncWorker(1)).resolves.toEqual({
      completed: 0,
      deferred: 1,
      noBalanceChanges: true,
      financialPostingEnabled: false,
    });
  });
});
