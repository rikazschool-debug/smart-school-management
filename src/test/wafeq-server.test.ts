import { beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc },
}));
import { beginOAuth, revokeConnection, syncReferences, testConnection } from "../lib/wafeq.server";
const actor = "11111111-1111-1111-1111-111111111111",
  connection = "22222222-2222-2222-2222-222222222222";
const secret = {
  org_id: "org",
  environment: "demo",
  auth_method: "api_key",
  revision: 1,
  status: "pending",
  api_key: "key",
  wafeq_organization_id: null,
  scopes: [],
  read_approval: null as unknown,
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
function okRpc(value: unknown) {
  return { data: value, error: null };
}
function approval(organization = "w1") {
  secret.read_approval = {
    id: "33333333-3333-4333-8333-333333333333",
    connection,
    revision: 1,
    organization,
    resources: ["organizations", "accounts", "branches", "invoices", "oauth"],
    expiresAt: "2099-01-01T00:00:00Z",
    origin: "https://rikaz.test",
  };
}
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  approval();
  rpc.mockReset();
  rpc.mockImplementation((fn) =>
    Promise.resolve(okRpc(fn === "_wf_secret" ? secret : fn === "_wf_reference_page" ? 1 : null)),
  );
});
describe("organization verification", () => {
  it("connects only after official organization identity matches", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ results: [{ id: "w1", name: { en: "One" } }], next: null }))
      .mockResolvedValueOnce(json({ id: "w1", name: { en: "One" } }));
    const result = await testConnection(actor, connection, undefined, fetchMock);
    expect(result).toMatchObject({
      ok: true,
      organization: { id: "w1", name: "One" },
    });
    expect(rpc).toHaveBeenCalledWith(
      "_wf_record_test_checked",
      expect.objectContaining({ _ok: true, _state: "connected" }),
    );
    expect(
      fetchMock.mock.calls.every(
        ([, init]) =>
          (init as RequestInit).method === "GET" && (init as RequestInit).redirect === "manual",
      ),
    ).toBe(true);
  });
  it("requires explicit selection for multiple organizations", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(json({ results: [{ id: "w1" }, { id: "w2" }], next: null }));
    const result = await testConnection(actor, connection, undefined, fetchMock);
    expect(result).toMatchObject({
      ok: false,
      requiresOrganization: true,
      organizations: [{ id: "w1" }, { id: "w2" }],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("reports an actually empty provider discovery instead of claiming organizations were found", async () => {
    approval("");
    const fetchMock = vi.fn().mockResolvedValue(json({ count: 0, results: [], next: null }));
    const result = await testConnection(actor, connection, undefined, fetchMock);
    expect(result).toMatchObject({
      ok: false,
      requiresOrganization: false,
      noOrganizations: true,
      organizations: [],
    });
    if (!result.ok) expect(result.error).toContain("مالك أو مدير");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      "_wf_record_test_checked",
      expect.objectContaining({
        _ok: false,
        _error: expect.stringContaining("باقتها تشمل API"),
      }),
    );
  });
  it("rejects a selected organization outside the credential", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ results: [{ id: "w1" }], next: null }));
    const result = await testConnection(actor, connection, "other", fetchMock);
    expect(result).toMatchObject({ ok: false, status: "pending" });
    expect(rpc).toHaveBeenCalledWith("_wf_record_test", expect.objectContaining({ _ok: false }));
  });
  it("maps invalid credentials without exposing response secrets", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("Api-Key should-not-leak", { status: 401 }));
    const result = await testConnection(actor, connection, undefined, fetchMock);
    expect(result).toMatchObject({ ok: false, status: "invalid" });
    expect(JSON.stringify(result)).not.toContain("should-not-leak");
  });
});
describe("read-only synchronization", () => {
  it("counts incremental document references without marking absent history removed", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        okRpc(
          fn === "_wf_secret"
            ? { ...secret, status: "connected", wafeq_organization_id: "w1" }
            : fn === "_wf_reference_snapshot"
              ? {
                  existing: {
                    m: null,
                    r: false,
                    p: { id: "existing", name: "Before" },
                  },
                }
              : fn === "_wf_reference_page"
                ? 2
                : null,
        ),
      ),
    );
    const fetchMock = vi.fn().mockResolvedValue(
      json({
        results: [
          { id: "new", name: "New" },
          { id: "existing", name: "After" },
        ],
        next: null,
      }),
    );
    const result = await syncReferences(actor, connection, ["invoices"], fetchMock);
    expect(result).toMatchObject({
      ok: true,
      stats: {
        invoices: { new: 1, updated: 1, unchanged: 0, removed: 0, failed: 0 },
      },
    });
    expect(rpc.mock.calls.some(([fn]) => fn === "_wf_reference_mark_removed")).toBe(false);
  });
  it("refuses sync before a verified connection", async () => {
    await expect(syncReferences(actor, connection, ["accounts"])).rejects.toThrow("اختبار الاتصال");
  });
  it("persists official localized labels while retaining the provider payload and ID", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        okRpc(
          fn === "_wf_secret"
            ? { ...secret, status: "connected", wafeq_organization_id: "w1" }
            : fn === "_wf_reference_page"
              ? 1
              : null,
        ),
      ),
    );
    const branch = {
      id: "br_1",
      name: { ar: "مدارس الضاحية الاهلية", en: "Al Dhaiya Schools" },
    };
    const fetchMock = vi.fn().mockResolvedValue(json({ results: [branch], next: null }));
    const result = await syncReferences(actor, connection, ["branches"], fetchMock);
    expect(result).toMatchObject({ ok: true, results: { branches: 1 } });
    expect(rpc).toHaveBeenCalledWith(
      "_wf_reference_page",
      expect.objectContaining({
        _rows: [
          {
            ...branch,
            name_ar: "مدارس الضاحية الاهلية",
            name_en: "Al Dhaiya Schools",
            display_name: "مدارس الضاحية الاهلية",
          },
        ],
      }),
    );
  });
  it("continues independent resources after one list fails and reports both outcomes", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        okRpc(
          fn === "_wf_secret"
            ? { ...secret, status: "connected", wafeq_organization_id: "w1" }
            : fn === "_wf_reference_page"
              ? 1
              : null,
        ),
      ),
    );
    const fetchMock = vi
      .fn()
      .mockImplementation(async (input) =>
        String(input).includes("/accounts/")
          ? json({}, 403)
          : json({ results: [{ id: "br-new", name: "Branch" }], next: null }),
      );
    const result = await syncReferences(actor, connection, ["accounts", "branches"], fetchMock);
    expect(result).toMatchObject({
      ok: false,
      stats: { accounts: { failed: 1 }, branches: { failed: 0, new: 1 } },
    });
    expect(rpc).toHaveBeenCalledWith(
      "_wf_sync_run_finish",
      expect.objectContaining({
        _ok: false,
        _stats: expect.objectContaining({
          branches: expect.objectContaining({ new: 1 }),
        }),
      }),
    );
  });
  it("imports only reference IDs with GET and records checkpoints", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        okRpc(
          fn === "_wf_secret"
            ? { ...secret, status: "connected", wafeq_organization_id: "w1" }
            : fn === "_wf_reference_page"
              ? 2
              : null,
        ),
      ),
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValue(json({ results: [{ id: "a1" }, { id: "a2" }], next: null }));
    const result = await syncReferences(actor, connection, ["accounts"], fetchMock);
    expect(result).toMatchObject({ ok: true, results: { accounts: 2 } });
    expect(rpc).toHaveBeenCalledWith(
      "_wf_reference_page",
      expect.objectContaining({
        _resource: "accounts",
        _rows: [
          { id: "a1", name_ar: "", name_en: "", display_name: "" },
          { id: "a2", name_ar: "", name_en: "", display_name: "" },
        ],
      }),
    );
    expect(fetchMock.mock.calls.every(([, init]) => (init as RequestInit).method === "GET")).toBe(
      true,
    );
  });
});
describe("OAuth lifecycle", () => {
  it("stores only a state hash and generates PKCE", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        okRpc(
          fn === "_wf_secret"
            ? { ...secret, auth_method: "oauth", oauth_client_id: "client" }
            : null,
        ),
      ),
    );
    const url = await beginOAuth(actor, connection, "https://rikaz.test");
    expect(new URL(url.url).searchParams.get("redirect_uri")).toBe(
      "https://rikaz.test/api/public/wafeq/oauth/callback",
    );
    expect(new URL(url.url).searchParams.get("code_challenge_method")).toBe("S256");
    const args = rpc.mock.calls.find(([fn]) => fn === "_wf_oauth_begin")?.[1] as Record<
      string,
      unknown
    >;
    expect(String(args["_state_hash"])).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(args)).not.toContain(
      new URL(url.url).searchParams.get("state") ?? "missing",
    );
  });
  it("clears local credentials even when provider revocation is unavailable", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        okRpc(
          fn === "_wf_secret"
            ? {
                ...secret,
                auth_method: "oauth",
                access_token: "access",
                refresh_token: "refresh",
                oauth_client_id: "id",
                client_secret: "secret",
              }
            : null,
        ),
      ),
    );
    const result = await revokeConnection(
      actor,
      connection,
      vi.fn().mockRejectedValue(new Error("offline")),
    );
    expect(result).toEqual({ ok: true, providerRevoked: false });
    expect(rpc).toHaveBeenCalledWith("_wf_clear_credentials", {
      _actor: actor,
      _connection: connection,
    });
  });
});

describe("incremental checkpoint durability", () => {
  it("persists pages without advancing a failed multi-page window", async () => {
    approval("org1");
    const connected = {
      ...secret,
      status: "connected",
      wafeq_organization_id: "org1",
    };
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        okRpc(
          fn === "_wf_secret"
            ? connected
            : fn === "_wf_sync_window"
              ? { invoices: "2026-12-12T00:00:00Z" }
              : fn === "_wf_reference_page"
                ? 1
                : null,
        ),
      ),
    );
    const f = vi.fn().mockResolvedValueOnce(
      json({
        results: [{ id: "invoice1" }],
        next: "https://evil.test/v1/invoices/",
      }),
    );
    const r = await syncReferences(actor, connection, ["invoices"], f);
    expect(r.ok).toBe(false);
    const calls = rpc.mock.calls.filter(([fn]) => fn === "_wf_reference_page");
    expect(calls).toHaveLength(1);
    expect(calls[0]![1]._checkpoint).toBe("2026-12-12T00:00:00Z");
  });
});

describe("outbound and connection-change safeguards", () => {
  it("does not make any network request without independent approval", async () => {
    secret.read_approval = null;
    const f = vi.fn();
    const result = await testConnection(actor, connection, undefined, f);
    expect(result).toMatchObject({
      ok: false,
      error: "wafeq_read_approval_required",
    });
    expect(f).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith(
      "_wf_record_test",
      expect.objectContaining({
        _connection: connection,
        _error: "wafeq_read_approval_required",
        _ok: false,
      }),
    );
  });
  it("rejects production-labelled credentials before network access", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(okRpc(fn === "_wf_secret" ? { ...secret, environment: "live" } : null)),
    );
    const f = vi.fn();
    expect((await testConnection(actor, connection, undefined, f)).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it("rejects a connection changed before a page can be cached", async () => {
    const connected = {
      ...secret,
      status: "connected",
      wafeq_organization_id: "w1",
    };
    let changed = false;
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        okRpc(fn === "_wf_secret" ? { ...connected, revision: changed ? 2 : 1 } : null),
      ),
    );
    const f = vi.fn().mockImplementation(async () => {
      changed = true;
      return json({ results: [{ id: "stale" }], next: null });
    });
    expect((await syncReferences(actor, connection, ["accounts"], f)).ok).toBe(false);
    expect(rpc.mock.calls.filter(([fn]) => fn === "_wf_reference_page")).toHaveLength(0);
  });
  it("cannot use an unapproved OAuth callback origin", async () => {
    await expect(beginOAuth(actor, connection, "https://attacker.test")).rejects.toThrow(
      "wafeq_oauth_origin_unapproved",
    );
    expect(rpc.mock.calls.filter(([fn]) => fn === "_wf_oauth_begin")).toHaveLength(0);
  });
});
