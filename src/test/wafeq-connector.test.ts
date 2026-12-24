import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash, createHmac } from "node:crypto";
import {
  API_BASE,
  OAUTH_BASE,
  DEFAULT_TIMEOUT_MS,
  REFERENCE_PATHS,
  apiUrl,
  authHeaders,
  createOAuthAuthorization,
  verifyOAuthState,
  tokenForm,
  refreshForm,
  revokeForm,
  retryAfter,
  createReferenceClient,
  verifyWebhook,
  assertAutomaticFinancialSend,
  readWebhookBody,
} from "../lib/wafeq";
const json = (value: unknown) => new Response(JSON.stringify(value));
const auth = { kind: "apiKey" as const, value: "secret-key" };
function client(fetch: ReturnType<typeof vi.fn>, extra = {}) {
  return createReferenceClient({
    fetch: fetch as typeof globalThis.fetch,
    auth,
    organization: "org",
    ...extra,
  });
}
afterEach(() => vi.useRealTimers());
describe("allowlisting and authentication", () => {
  it("exports official contracts", () => {
    expect(API_BASE).toBe("https://api.wafeq.com/v1");
    expect(OAUTH_BASE).toBe("https://app.wafeq.com");
    expect(DEFAULT_TIMEOUT_MS).toBe(15000);
    expect(Object.keys(REFERENCE_PATHS)).toHaveLength(20);
  });
  it.each([
    "https://api.wafeq.com.evil/v1/accounts/",
    "http://api.wafeq.com/v1/accounts/",
    "https://x@api.wafeq.com/v1/accounts/",
    "https://api.wafeq.com:444/v1/accounts/",
    "https://app.wafeq.com/v1/accounts/",
    "https://api.wafeq.com/v10/accounts/",
    `${API_BASE}/refunds/`,
    `${API_BASE}/accounts/../items/`,
    `${API_BASE}/%61ccounts/`,
    `${API_BASE}/accounts/#x`,
    "//evil.test/v1/accounts/",
    `${API_BASE}/accounts/1/`,
  ])("rejects %s", (url) => {
    expect(() => apiUrl(url)).toThrow("unsafe_url");
  });
  it.each(["apiKey", "bearer"] as const)("supports %s", (kind) => {
    expect(authHeaders({ kind, value: "token" }, "org").get("Authorization")).toBe(
      `${kind === "apiKey" ? "Api-Key" : "Bearer"} token`,
    );
  });
  it("rejects header injection", () => expect(() => authHeaders(auth, "org\r\nx: y")).toThrow());
  it("document retrieval is explicit and accepts only one safe ID segment", () => {
    expect(apiUrl(`${API_BASE}/contacts/document-1/`, true).pathname).toBe(
      "/v1/contacts/document-1/",
    );
    for (const path of [
      "/contacts/../items/",
      "/contacts/one/two/",
      "/contacts/%2e%2e/",
      "/unknown/one/",
    ])
      expect(() => apiUrl(`${API_BASE}${path}`, true)).toThrow("unsafe_url");
  });
});
describe("OAuth without network calls", () => {
  it("creates unpredictable state and PKCE S256", () => {
    const a = createOAuthAuthorization("id", "https://rikaz.test/callback", [
      "basic",
      "contacts.read",
    ]);
    const b = createOAuthAuthorization("id", "https://rikaz.test/callback", []);
    const url = new URL(a.url);
    expect(url.origin + url.pathname).toBe(`${OAUTH_BASE}/oauth/authorize/`);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(
      createHash("sha256").update(a.verifier).digest("base64url"),
    );
    expect(a.state).not.toBe(b.state);
    expect(verifyOAuthState(a.state, a.state)).toBe(true);
    expect(verifyOAuthState(a.state, b.state)).toBe(false);
    expect(verifyOAuthState("", "")).toBe(false);
  });
  it("builds exact form endpoints with encoded values and redirect refusal", () => {
    const forms = [
      tokenForm("id", "a&b", "https://rikaz.test/cb", "x".repeat(43), "secret"),
      refreshForm("id", "refresh", "secret"),
      revokeForm("id", "token", "secret", "refresh_token"),
    ];
    expect(forms.map((f) => f.url)).toEqual([
      `${OAUTH_BASE}/oauth/token/`,
      `${OAUTH_BASE}/oauth/token/`,
      `${OAUTH_BASE}/oauth/token/revoke/`,
    ]);
    for (const f of forms) {
      expect(f.init.method).toBe("POST");
      expect(f.init.redirect).toBe("manual");
    }
    expect(String(forms[0]?.init.body)).toContain("code=a%26b");
    expect(() => tokenForm("id", "code", "uri", "short", "secret")).toThrow("invalid_pkce");
    expect(() => createOAuthAuthorization("id", "http://evil.test", [])).toThrow(
      "invalid_redirect",
    );
  });
});
describe("bounded read-only transport", () => {
  it("reads with explicit organization and refuses redirects", async () => {
    const fetch = vi.fn().mockResolvedValue(json({ id: 1 }));
    expect(await client(fetch).get(`${API_BASE}/organization/`)).toEqual({
      id: 1,
    });
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("manual");
    expect(new Headers(init.headers).get("X-Wafeq-Organization")).toBe("org");
    fetch.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { Location: "https://evil.test" },
      }),
    );
    await expect(client(fetch).get(`${API_BASE}/accounts/`)).rejects.toThrow("redirect_refused");
  });
  it("retries 429 according to Retry-After and bounded 5xx", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "2" } }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValue(json({ ok: true }));
    await expect(client(fetch, { sleep }).get(`${API_BASE}/accounts/`)).resolves.toEqual({
      ok: true,
    });
    expect(sleep.mock.calls).toEqual([[2000], [500]]);
    fetch
      .mockReset()
      .mockImplementation(() => Promise.resolve(new Response(null, { status: 500 })));
    await expect(client(fetch, { sleep }).get(`${API_BASE}/accounts/`)).rejects.toMatchObject({
      status: 500,
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it.each([400, 401, 403, 404, 409])(
    "never retries %s or exposes response content",
    async (status) => {
      const fetch = vi
        .fn()
        .mockResolvedValue(new Response("Api-Key supersecret whsec_secret", { status }));
      await expect(client(fetch).get(`${API_BASE}/accounts/`)).rejects.toMatchObject({
        message: "Wafeq: http_error",
        status,
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
  it("returns long Retry-After without retrying early", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429, headers: { "Retry-After": "120" } }));
    await expect(client(fetch).get(`${API_BASE}/accounts/`)).rejects.toMatchObject({
      retryAfterMs: 120000,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(retryAfter("Thu, 01 Jan 1970 00:00:02 GMT", 0)).toBe(2000);
    expect(retryAfter("bad")).toBeUndefined();
  });
  it("times out even if fetch ignores cancellation", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => new Promise(() => {}));
    const result = expect(client(fetch).get(`${API_BASE}/accounts/`)).rejects.toThrow("timeout");
    await vi.advanceTimersByTimeAsync(15000);
    await result;
    expect((fetch.mock.calls[0] as unknown as [string, RequestInit])?.[1].signal?.aborted).toBe(
      true,
    );
  });
  it("sanitizes thrown network errors", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("Api-Key secret whsec_abcd"));
    await expect(client(fetch).get(`${API_BASE}/accounts/`)).rejects.toThrow(
      "Wafeq: network_error",
    );
  });
  it.each([false, true])("caps responses with declared length %s", async (declared) => {
    const fetch = vi.fn().mockResolvedValue(
      new Response("123456", {
        headers: declared ? { "Content-Length": "6" } : {},
      }),
    );
    await expect(client(fetch, { maxBytes: 5 }).get(`${API_BASE}/accounts/`)).rejects.toThrow(
      "response_too_large",
    );
  });
  it("rejects malformed JSON", async () => {
    await expect(
      client(vi.fn().mockResolvedValue(new Response("{secret"))).get(`${API_BASE}/accounts/`),
    ).rejects.toThrow("invalid_json");
  });
});
describe("reference sync", () => {
  it.each(Object.keys(REFERENCE_PATHS) as (keyof typeof REFERENCE_PATHS)[])(
    "maps %s using GET only",
    async (resource) => {
      const fetch = vi
        .fn()
        .mockResolvedValue(
          json(
            resource === "organization" || resource === "financial_settings"
              ? { id: "org", financial_settings: { currency: "SAR" } }
              : { results: [{ id: "one" }], next: null },
          ),
        );
      const rows = await client(fetch).sync(resource);
      expect(rows).toHaveLength(1);
      expect(fetch.mock.calls[0]?.[0]).toBe(`${API_BASE}${REFERENCE_PATHS[resource]}`);
      expect(fetch.mock.calls[0]?.[1].method).toBe("GET");
      if (resource === "financial_settings") expect(rows).toEqual([{ currency: "SAR" }]);
    },
  );
  it("follows same-resource next pages", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ results: [1], next: "?page=2" }))
      .mockResolvedValue(json({ results: [2], next: null }));
    expect(await client(fetch).sync("accounts")).toEqual([1, 2]);
  });
  it.each(["https://evil.test/v1/accounts/", `${API_BASE}/items/`, `${API_BASE}/%61ccounts/`])(
    "blocks unsafe pagination %s",
    async (next) => {
      const fetch = vi.fn().mockResolvedValue(json({ results: [], next }));
      await expect(client(fetch).sync("accounts")).rejects.toThrow();
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
  it("rejects cycles and filter loss", async () => {
    await expect(
      client(vi.fn().mockResolvedValue(json({ results: [], next: `${API_BASE}/accounts/` }))).sync(
        "accounts",
      ),
    ).rejects.toThrow("pagination_limit");
    await expect(
      client(vi.fn().mockResolvedValue(json({ results: [], next: "?page=2" }))).sync(
        "paymentAccounts",
      ),
    ).rejects.toThrow("invalid_pagination");
  });
});
describe("webhooks and permanent operation safety", () => {
  const secret = `whsec_${Buffer.from("test-key").toString("base64")}`;
  const input = {
    secret,
    id: "evt_1",
    timestamp: "1000",
    rawBody: '{"x":1}',
    nowMs: 1000000,
  };
  const signature = `v1,${createHmac("sha256", Buffer.from("test-key")).update('evt_1.1000.{"x":1}').digest("base64")}`;
  it("accepts multiple signatures, including a valid v1", () => {
    expect(verifyWebhook({ ...input, signature: `v2,ignored v1,AAAA ${signature}` })).toBe(true);
  });
  it.each([
    { rawBody: '{"x":2}' },
    { id: "evt_2" },
    { timestamp: "1001" },
    { secret: "whsec_!!!!" },
    { nowMs: 1300001 },
    { nowMs: 699999 },
    { timestamp: "NaN" },
    { signature: "v1,AAAA" },
  ])("rejects tampering/replay %j", (override) => {
    expect(verifyWebhook({ ...input, signature, ...override })).toBe(false);
  });
  it("accepts exact five minute boundary", () =>
    expect(verifyWebhook({ ...input, signature, nowMs: 1300000 })).toBe(true));
  it.each(["unknown", "confirmed", "rejected"] as const)(
    "blocks automatic resend of %s forever",
    (outcome) => {
      expect(() =>
        assertAutomaticFinancialSend({
          permanentOperationId: "op",
          outcome,
          firstAttemptAtMs: 0,
          nowMs: 7200000,
        }),
      ).toThrow("reconciliation_required");
    },
  );
  it("allows only never-attempted operations", () => {
    expect(() =>
      assertAutomaticFinancialSend({
        permanentOperationId: "op",
        outcome: "not_sent",
      }),
    ).not.toThrow();
    expect(() =>
      assertAutomaticFinancialSend({
        permanentOperationId: "op",
        outcome: "not_sent",
        firstAttemptAtMs: 0,
      }),
    ).toThrow();
  });
});

describe("incremental reads and raw byte boundaries", () => {
  it("follows every organization discovery page", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ results: [{ id: "o1" }], next: "?page=2" }))
      .mockResolvedValueOnce(json({ results: [{ id: "o2" }], next: null }));
    const client = createReferenceClient({
      fetch: f,
      auth: { kind: "apiKey", value: "synthetic" },
    });
    expect(await client.sync("organizations")).toEqual([{ id: "o1" }, { id: "o2" }]);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("uses documented before/after filters with overlap", async () => {
    const f = vi.fn().mockResolvedValue(json({ results: [], next: null }));
    await createReferenceClient({
      fetch: f,
      auth: { kind: "apiKey", value: "synthetic" },
    }).sync("invoices", 100, {
      since: "2026-12-13T10:00:00Z",
      until: "2026-12-13T11:00:00Z",
    });
    const url = new URL(f.mock.calls[0]![0] as string);
    expect(url.searchParams.get("modified_ts_after")).toBe("2026-12-13T09:55:00.000Z");
    expect(url.searchParams.get("modified_ts_before")).toBe("2026-12-13T11:00:00Z");
  });
  it("standalone OAuth forms include Basic and required revocation fields", () => {
    const r = revokeForm("id", "token", "secret", "refresh_token");
    const body = r.init.body as URLSearchParams;
    expect(new Headers(r.init.headers).get("Authorization")).toBe(
      `Basic ${Buffer.from("id:secret").toString("base64")}`,
    );
    expect(body.get("client_secret")).toBe("secret");
    expect(body.get("token_type_hint")).toBe("refresh_token");
  });
});

it("bounds actual UTF-8 webhook bytes even without Content-Length", async () => {
  await expect(
    readWebhookBody(
      new Request("https://rikaz.test/webhook", {
        method: "POST",
        body: "أ".repeat(11),
      }),
      20,
    ),
  ).rejects.toMatchObject({ code: "body_too_large" });
  expect(
    await readWebhookBody(
      new Request("https://rikaz.test/webhook", {
        method: "POST",
        body: '{"x":1}',
      }),
      20,
    ),
  ).toBe('{"x":1}');
});

it("streams reference pages without retaining the complete result", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(json({ results: [{ id: "1" }], next: "?page=2" }))
    .mockResolvedValueOnce(json({ results: [{ id: "2" }], next: null }));
  const pages: unknown[][] = [];
  const out = await createReferenceClient({
    fetch: f,
    auth: { kind: "apiKey", value: "synthetic" },
  }).sync("accounts", 100, undefined, async (rows) => {
    pages.push(rows);
  });
  expect(out).toEqual([]);
  expect(pages).toEqual([[{ id: "1" }], [{ id: "2" }]]);
});
