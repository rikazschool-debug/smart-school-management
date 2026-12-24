import { beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc },
}));
import { requireDatabaseReadApproval } from "../lib/wafeq/read-approval";
import { refreshOAuth, syncReferences } from "../lib/wafeq.server";
import { manageWebhook } from "../lib/wafeq-webhook.server";
const connection = "22222222-2222-4222-8222-222222222222";
const approval = () => ({
  id: "approval-one",
  connection,
  revision: 1,
  organization: "official-demo",
  resources: ["organizations", "oauth", "accounts", "webhooks"],
  expiresAt: "2099-01-01T00:00:00Z",
  origin: "https://rikaz.test",
});
const secret = () => ({
  connection_id: connection,
  org_id: "org",
  revision: 1,
  token_generation: 0,
  environment: "demo",
  status: "connected",
  wafeq_organization_id: "official-demo",
  auth_method: "api_key",
  api_key: "synthetic-key",
  read_approval: approval(),
});
const ok = (data: unknown) => ({ data, error: null });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  rpc.mockReset();
  rpc.mockImplementation((fn) =>
    Promise.resolve(
      ok(
        fn === "_wf_secret"
          ? secret()
          : fn === "_wf_webhook_claim"
            ? "lease-one"
            : fn === "_wf_connection_security"
              ? { webhook: {} }
              : null,
      ),
    ),
  );
});
describe("database-bound approval", () => {
  const context = {
    connection,
    revision: 1,
    organization: "official-demo",
    environment: "demo",
    status: "connected",
  };
  it("rejects an expired approval before network access", () =>
    expect(() =>
      requireDatabaseReadApproval(context, "accounts", "https://czoaudsfbinpkwqsmhrd.supabase.co", {
        ...approval(),
        expiresAt: "2000-01-01",
      }),
    ).toThrow());
  it("accepts only an explicit until-revoked approval without an expiry", () => {
    const continuous = {
      ...approval(),
      duration: "until_revoked",
      expiresAt: null,
      origin: "http://localhost:8080",
    };
    expect(
      requireDatabaseReadApproval(
        context,
        "accounts",
        "https://czoaudsfbinpkwqsmhrd.supabase.co",
        continuous,
      ).expiresAt,
    ).toBeNull();
    expect(() =>
      requireDatabaseReadApproval(context, "accounts", "https://czoaudsfbinpkwqsmhrd.supabase.co", {
        ...continuous,
        expiresAt: approval().expiresAt,
      }),
    ).toThrow();
    expect(() =>
      requireDatabaseReadApproval(context, "accounts", "https://czoaudsfbinpkwqsmhrd.supabase.co", {
        ...approval(),
        expiresAt: null,
      }),
    ).toThrow();
  });
  it("discovery permission cannot import scoped references", () =>
    expect(() =>
      requireDatabaseReadApproval(
        { ...context, organization: "" },
        "accounts",
        "https://czoaudsfbinpkwqsmhrd.supabase.co",
        { ...approval(), organization: null },
      ),
    ).toThrow());
  it("changed approval ID prevents an in-flight page commit", async () => {
    let changed = false;
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        ok(
          fn === "_wf_secret"
            ? {
                ...secret(),
                read_approval: {
                  ...approval(),
                  id: changed ? "replacement" : "approval-one",
                },
              }
            : null,
        ),
      ),
    );
    const fetchMock = vi.fn(async () => {
      changed = true;
      return json({ results: [{ id: "a" }], next: null });
    });
    expect((await syncReferences("actor", connection, ["accounts"], fetchMock)).ok).toBe(false);
    expect(rpc.mock.calls.some(([fn]) => fn === "_wf_reference_page")).toBe(false);
  });
  it("database refusal stops reference persistence even after HTTP success", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        fn === "_wf_reference_page"
          ? { data: null, error: { message: "stale" } }
          : ok(fn === "_wf_secret" ? secret() : null),
      ),
    );
    const result = await syncReferences(
      "actor",
      connection,
      ["accounts"],
      vi.fn(async () => json({ results: [{ id: "a" }], next: null })),
    );
    expect(result.ok).toBe(false);
  });
});
describe("serialized OAuth refresh", () => {
  const oauthSecret = () => ({
    ...secret(),
    auth_method: "oauth",
    refresh_token: "synthetic-refresh",
    oauth_client_id: "synthetic-client",
    client_secret: "synthetic-secret",
  });
  it("a refused lease never sends a refresh request", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "busy" } });
    const network = vi.fn();
    await expect(refreshOAuth(oauthSecret(), network, "actor")).rejects.toThrow();
    expect(network).not.toHaveBeenCalled();
  });
  it("completion carries the exact generation and lease", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        ok(
          fn === "_wf_refresh_claim"
            ? { lease: "lease", generation: 0 }
            : fn === "_wf_secret"
              ? { ...oauthSecret(), token_generation: 1 }
              : null,
        ),
      ),
    );
    expect(
      await refreshOAuth(
        oauthSecret(),
        vi.fn(async () => json({ access_token: "new-access", refresh_token: "new-refresh" })),
        "actor",
      ),
    ).toBe("new-access");
    expect(rpc).toHaveBeenCalledWith(
      "_wf_refresh_finish",
      expect.objectContaining({ _generation: 0, _lease: "lease" }),
    );
  });
  it("response loss does not clear the uncertain refresh lease", async () => {
    rpc.mockResolvedValue(ok({ lease: "lease" }));
    await expect(
      refreshOAuth(
        oauthSecret(),
        vi.fn(async () => {
          throw new Error("lost");
        }),
        "actor",
      ),
    ).rejects.toThrow();
    expect(rpc.mock.calls.some(([fn]) => fn === "_wf_refresh_finish")).toBe(false);
  });
});
describe("optional official Webhook management", () => {
  it("registration subscribes only to officially available approved resource topics", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        ok(
          fn === "_wf_secret"
            ? {
                ...secret(),
                read_approval: {
                  ...approval(),
                  resources: ["webhooks", "invoices"],
                },
              }
            : fn === "_wf_webhook_claim"
              ? "lease-one"
              : fn === "_wf_connection_security"
                ? { webhook: {} }
                : null,
        ),
      ),
    );
    const network = vi
      .fn()
      .mockResolvedValueOnce(json([]))
      .mockResolvedValueOnce(json([{ topic: "invoice.updated" }, { topic: "payment.created" }]))
      .mockResolvedValueOnce(
        json(
          {
            id: "new-endpoint",
            topics: ["invoice.updated"],
            signing_secret: "whsec_c3ludGhldGlj",
          },
          201,
        ),
      );
    expect((await manageWebhook("actor", connection, "setup", network)).ok).toBe(true);
    expect(JSON.parse(String(network.mock.calls[2]?.[1]?.body)).topics).toEqual([
      "invoice.updated",
    ]);
  });
  it("reuses an existing endpoint and reveals its official secret without creating another", async () => {
    const network = vi
      .fn()
      .mockResolvedValueOnce(
        json([
          {
            id: "endpoint",
            url: `https://rikaz.test/api/public/wafeq/webhook?connection=${connection}`,
            topics: ["invoice.updated"],
          },
        ]),
      )
      .mockResolvedValueOnce(json({ signing_secret: "whsec_c3ludGhldGlj" }));
    expect((await manageWebhook("actor", connection, "setup", network)).ok).toBe(true);
    expect(network).toHaveBeenCalledTimes(2);
    expect(String(network.mock.calls[1]?.[0])).toContain("/reveal-secret/");
    expect(rpc).toHaveBeenCalledWith(
      "_wf_webhook_finish",
      expect.objectContaining({
        _secret: "whsec_c3ludGhldGlj",
        _metadata: expect.not.objectContaining({
          signing_secret: expect.anything(),
        }),
      }),
    );
  });
  it("restricted key receives manual fallback without privilege escalation", async () => {
    const network = vi.fn(async () => json({ secret: "never-show" }, 403));
    const result = await manageWebhook("actor", connection, "setup", network);
    expect(result).toMatchObject({ ok: false, manual: true });
    expect(JSON.stringify(result)).not.toContain("never-show");
    expect(network).toHaveBeenCalledTimes(1);
  });
  it("OAuth uses manual portal setup without unsupported API calls", async () => {
    rpc.mockResolvedValue(ok({ ...secret(), auth_method: "oauth" }));
    const network = vi.fn();
    expect((await manageWebhook("actor", connection, "setup", network)).manual).toBe(true);
    expect(network).not.toHaveBeenCalled();
  });
  it("an uncertain setup lease refuses another external registration", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        fn === "_wf_webhook_claim" ? { data: null, error: { message: "unknown" } } : ok(secret()),
      ),
    );
    const network = vi.fn();
    await expect(manageWebhook("actor", connection, "setup", network)).rejects.toThrow();
    expect(network).not.toHaveBeenCalled();
  });
});
