import { describe, it, expect, vi, afterEach } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc },
}));
import { createDurableWafeqAlternateFetch } from "../lib/wafeq-durable-alternate.server";
const secret = {
  id: "connection",
  org_id: "org",
  auth_method: "api_key",
  api_key: "synthetic_four",
  wafeq_organization_id: "synthetic-org",
};
const headers = {
  Authorization: "Api-Key synthetic_four",
  "X-Wafeq-Organization": "synthetic-org",
  "X-Wafeq-Idempotency-Key": "permanent-key",
};
afterEach(() => {
  vi.unstubAllEnvs();
  rpc.mockReset();
});
describe("durable synthetic transport boundary", () => {
  it("does not select the alternate for ordinary credentials", () =>
    expect(
      createDurableWafeqAlternateFetch({ ...secret, api_key: "ordinary" }, "actor"),
    ).toBeNull());
  it("synthetic credentials fail closed outside the approved test backend", () => {
    vi.stubEnv("SUPABASE_URL", "https://example.com");
    expect(() => createDurableWafeqAlternateFetch(secret, "actor")).toThrow(
      "synthetic_provider_unavailable",
    );
  });
  it("persists through the actor-authorized provider RPC rather than external fetch", async () => {
    vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    rpc.mockResolvedValue({
      data: { status: 201, body: { id: "synthetic-doc" } },
      error: null,
    });
    const transport = createDurableWafeqAlternateFetch(secret, "actor")!;
    expect(
      (
        await transport("https://api.wafeq.com/v1/contacts/", {
          method: "POST",
          headers,
          body: JSON.stringify({ name: "Supplier" }),
        })
      ).status,
    ).toBe(201);
    expect(rpc).toHaveBeenCalledWith(
      "_wf_alt_request",
      expect.objectContaining({
        _actor: "actor",
        _org: "org",
        _connection: "connection",
        _token: "permanent-key",
      }),
    );
  });
  it("a lost response happens only after the durable RPC committed", async () => {
    vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    rpc.mockResolvedValue({
      data: { status: 201, body: { id: "synthetic-doc" }, lost: true },
      error: null,
    });
    await expect(
      createDurableWafeqAlternateFetch(secret, "actor")!("https://api.wafeq.com/v1/contacts/", {
        method: "POST",
        headers,
        body: JSON.stringify({ name: "Supplier" }),
      }),
    ).rejects.toThrow("after durable commit");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("provider failure never falls back to memory or an external provider", async () => {
    vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    rpc.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    await expect(
      createDurableWafeqAlternateFetch(secret, "actor")!("https://api.wafeq.com/v1/contacts/", {
        method: "POST",
        headers,
        body: "{}",
      }),
    ).rejects.toThrow("durable_synthetic_request_failed");
  });
  it("a different organization cannot make a provider request", async () => {
    vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    await expect(
      createDurableWafeqAlternateFetch(secret, "actor")!("https://api.wafeq.com/v1/contacts/", {
        method: "POST",
        headers: { ...headers, "X-Wafeq-Organization": "other" },
        body: "{}",
      }),
    ).rejects.toThrow("synthetic_scope_required");
    expect(rpc).not.toHaveBeenCalled();
  });
});
