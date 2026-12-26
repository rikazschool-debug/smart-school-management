import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: vi.fn() },
}));
import { handleWafeqOAuthCallback } from "../lib/wafeq-oauth-callback.server";
import { oauthToken } from "../lib/wafeq.server";

const connection = "22222222-2222-4222-8222-222222222222";
const state = "a".repeat(43),
  origin = "https://rikaz.test";
const approval = {
  id: "33333333-3333-4333-8333-333333333333",
  connection,
  revision: 2,
  organization: "",
  resources: ["oauth", "organizations"],
  expiresAt: "2099-01-01T00:00:00Z",
  origin,
};
const pending = {
  org_id: "tenant-a",
  connection_id: connection,
  revision: 2,
  actor: "owner",
  generation: 0,
  approval_id: approval.id,
  oauth_client_id: "client",
  client_secret: "private-client-secret",
  code_verifier: "v".repeat(43),
};
const tokens = {
  access_token: "private-access",
  refresh_token: "private-refresh",
  token_type: "Bearer",
  expires_in: 3600,
};
function fixture() {
  return {
    rpc: vi.fn().mockImplementation(async (fn: string) => ({
      data: fn === "_wf_oauth_consume" ? pending : null,
      error: null,
    })),
    secret: vi.fn().mockResolvedValue({
      org_id: "tenant-a",
      environment: "demo",
      status: "pending",
      revision: 2,
      read_approval: approval,
    }),
    token: vi.fn().mockResolvedValue(tokens),
    test: vi.fn().mockResolvedValue({
      ok: false,
      requiresOrganization: true,
      organizations: [{ id: "w1", name: "Demo" }],
    }),
  };
}
function request(query = `state=${state}&code=private-code`, host = origin) {
  return new Request(`${host}/api/public/wafeq/oauth/callback?${query}`);
}
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
describe("OAuth callback safety and completion", () => {
  it("rejects a foreign tenant and a replaced approval before an exchange", async () => {
    for (const delta of [{ org_id: "tenant-b" }, { approval_id: "replaced" }]) {
      const d = fixture();
      d.rpc.mockResolvedValueOnce({ data: { ...pending, ...delta }, error: null });
      const r = await handleWafeqOAuthCallback(request(), state, d);
      expect(r.status).toBe(400);
      expect(d.token).not.toHaveBeenCalled();
    }
  });
  it("rejects duplicate parameters without consuming the state", async () => {
    for (const suffix of ["&state=other", "&code=other", "&error=denied"]) {
      const d = fixture();
      const r = await handleWafeqOAuthCallback(
        request("state=" + state + "&code=first" + suffix),
        state,
        d,
      );
      expect(r.status).toBe(400);
      expect(d.rpc).not.toHaveBeenCalled();
    }
  });
  it("rejects a missing browser cookie before consuming state or exchanging code", async () => {
    const d = fixture(),
      r = await handleWafeqOAuthCallback(request(), "", d);
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("نافذة مستقلة");
    expect(d.rpc).not.toHaveBeenCalled();
    expect(d.token).not.toHaveBeenCalled();
  });
  it("rejects an expired or replayed state before token exchange", async () => {
    const d = fixture();
    d.rpc.mockResolvedValue({ data: null, error: null });
    expect((await handleWafeqOAuthCallback(request(), state, d)).status).toBe(400);
    expect(d.token).not.toHaveBeenCalled();
  });
  it("handles provider denial without code and without changing credentials", async () => {
    const d = fixture(),
      r = await handleWafeqOAuthCallback(request(`state=${state}&error=access_denied`), state, d);
    expect(await r.text()).toContain("أُلغي التفويض");
    expect(d.token).not.toHaveBeenCalled();
    expect(d.rpc).toHaveBeenCalledTimes(1);
  });
  it("refuses a callback on an origin different from the owner approval", async () => {
    const d = fixture(),
      r = await handleWafeqOAuthCallback(request(undefined, "https://other.test"), state, d);
    expect(await r.text()).toContain("عنوان العودة");
    expect(d.token).not.toHaveBeenCalled();
  });
  it("refuses a changed connection revision", async () => {
    const d = fixture();
    d.secret.mockResolvedValue({
      org_id: "tenant-a",
      environment: "demo",
      status: "pending",
      revision: 3,
      read_approval: { ...approval, revision: 3 },
    });
    expect((await handleWafeqOAuthCallback(request(), state, d)).status).toBe(400);
    expect(d.token).not.toHaveBeenCalled();
  });
  it("exchanges exact redirect URI and PKCE, stores through fenced RPC, then discovers", async () => {
    const d = fixture(),
      r = await handleWafeqOAuthCallback(request(), state, d);
    expect(d.token).toHaveBeenCalledWith(
      "/oauth/token/",
      "client",
      pending.client_secret,
      expect.objectContaining({
        redirect_uri: `${origin}/api/public/wafeq/oauth/callback`,
        code_verifier: pending.code_verifier,
      }),
    );
    expect(d.rpc).toHaveBeenCalledWith(
      "_wf_oauth_complete",
      expect.objectContaining({
        _connection: connection,
        _generation: 0,
        _approval_id: approval.id,
        _tokens: tokens,
      }),
    );
    expect(d.test).toHaveBeenCalledWith("owner", connection);
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toContain("oauth=select_organization");
    expect(r.headers.get("location")).toContain(`wf_connection=${connection}`);
    expect(d.rpc.mock.invocationCallOrder[1]!).toBeLessThan(d.test.mock.invocationCallOrder[0]!);
  });
  it("reports verified connection only when organization test passed", async () => {
    const d = fixture();
    d.test.mockResolvedValue({ ok: true, organization: { id: "w1" } });
    expect((await handleWafeqOAuthCallback(request(), state, d)).headers.get("location")).toContain(
      "oauth=connected",
    );
  });
  it("keeps saved authorization but does not claim discovery when Wafeq returns no organizations", async () => {
    const d = fixture();
    d.test.mockResolvedValue({
      ok: false,
      requiresOrganization: false,
      noOrganizations: true,
      organizations: [],
      error: "empty",
    });
    const r = await handleWafeqOAuthCallback(request(), state, d);
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toContain("oauth=no_organizations");
    expect(d.rpc.mock.calls.map(([fn]) => fn)).toEqual(["_wf_oauth_consume", "_wf_oauth_complete"]);
  });
  it("does not store incomplete tokens", async () => {
    const d = fixture();
    d.token.mockResolvedValue({ access_token: "private-access" });
    expect(await (await handleWafeqOAuthCallback(request(), state, d)).text()).toContain(
      "لم يُرجع وافق",
    );
    expect(d.rpc).toHaveBeenCalledTimes(1);
    expect(d.test).not.toHaveBeenCalled();
  });
  it("reports token rejection without secrets in response or logs", async () => {
    const d = fixture();
    d.token.mockRejectedValue(new Error("private-client-secret private-code private-access"));
    const r = await handleWafeqOAuthCallback(request(), state, d),
      body = await r.text();
    expect(body).toContain("رفض وافق");
    expect(body).not.toContain("private-");
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("private-");
    expect(d.rpc).toHaveBeenCalledTimes(1);
  });
  it("reports timeout and requires a fresh authorization code", async () => {
    const d = fixture();
    d.token.mockRejectedValue(new DOMException("private", "TimeoutError"));
    expect(await (await handleWafeqOAuthCallback(request(), state, d)).text()).toContain(
      "مهلة الاتصال",
    );
  });
  it("does not discover after secure persistence failed", async () => {
    const d = fixture();
    d.rpc.mockImplementation(async (fn: string) => ({
      data: fn === "_wf_oauth_consume" ? pending : null,
      error: fn === "_wf_oauth_complete" ? { message: "private" } : null,
    }));
    expect(await (await handleWafeqOAuthCallback(request(), state, d)).text()).toContain(
      "حفظ التفويض بأمان",
    );
    expect(d.test).not.toHaveBeenCalled();
  });
  it("preserves saved credentials when discovery fails", async () => {
    const d = fixture();
    d.test.mockResolvedValue({
      ok: false,
      requiresOrganization: false,
      error: "unavailable",
    });
    expect(await (await handleWafeqOAuthCallback(request(), state, d)).text()).toContain(
      "حُفظ التفويض",
    );
    expect(d.rpc.mock.calls.map(([fn]) => fn)).toEqual(["_wf_oauth_consume", "_wf_oauth_complete"]);
  });
  it("uses real token form encoding and Basic auth with no redirected exchange", async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify(tokens)));
    expect(
      await oauthToken(
        "/oauth/token/",
        "client",
        "secret",
        {
          grant_type: "authorization_code",
          code: "code",
          redirect_uri: `${origin}/api/public/wafeq/oauth/callback`,
        },
        f,
      ),
    ).toEqual(tokens);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://app.wafeq.com/oauth/token/");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from("client:secret").toString("base64")}`,
    );
    expect(init.body.get("redirect_uri")).toBe(`${origin}/api/public/wafeq/oauth/callback`);
  });
});
