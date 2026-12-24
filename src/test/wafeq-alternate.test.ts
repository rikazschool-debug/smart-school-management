// @vitest-environment node
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import {
  createWafeqAlternateFetch,
  getWafeqAlternateLedger,
  resetWafeqAlternateForTests,
} from "@/lib/wafeq-alternate.server";
const backend = "https://czoaudsfbinpkwqsmhrd.supabase.co";
const secret = {
  auth_method: "api_key",
  api_key: "synthetic_fixture",
  connection_id: "connection-a",
  org_id: "tenant-a",
};
function client(overrides = {}) {
  const row = { ...secret, ...overrides },
    fetcher = createWafeqAlternateFetch(row)!;
  return (path: string, method = "GET", body?: unknown, token?: string) =>
    fetcher(`https://api.wafeq.com/v1/${path}`, {
      method,
      headers: {
        Authorization: `Api-Key ${row.api_key}`,
        "X-Wafeq-Organization": "synthetic-organization",
        ...(token ? { "X-Wafeq-Idempotency-Key": token } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", backend);
  resetWafeqAlternateForTests();
});
afterEach(() => vi.unstubAllEnvs());
it("requires both gates and rechecks the backend without any network fallback", async () => {
  expect(createWafeqAlternateFetch({ ...secret, api_key: "real" })).toBeNull();
  expect(createWafeqAlternateFetch({ ...secret, auth_method: "oauth" })).toBeNull();
  const fetcher = createWafeqAlternateFetch(secret)!;
  await expect(fetcher("https://evil.example/v1/contacts/")).rejects.toThrow("unsafe");
  const denied = await fetcher("https://api.wafeq.com/v1/contacts/?api_key=synthetic_fixture");
  expect(denied.status).toBe(401);
  vi.stubEnv("SUPABASE_URL", "https://production.supabase.co");
  expect(createWafeqAlternateFetch(secret)).toBeNull();
  await expect(fetcher("https://api.wafeq.com/v1/contacts/")).rejects.toThrow("backend");
});
it("returns identity and bounded complete pagination", async () => {
  const call = client();
  expect((await (await call("organization/")).json()).currency).toBe("SAR");
  expect((await (await call("organizations/")).json()).count).toBe(1);
  const first = await (await call("accounts/?limit=2")).json();
  expect(first.results).toHaveLength(2);
  expect(first.next).toContain("offset=2");
  expect((await (await call("accounts/?offset=2&limit=2")).json()).next).toBeNull();
  expect((await call("accounts/?limit=101")).status).toBe(400);
});
it("isolates connections and tenants, supports CRUD and conflicts on changed idempotent retries", async () => {
  const call = client(),
    payload = { name: "Fixture", external_id: "test-reference" };
  const created = await (await call("contacts/", "POST", payload, "request-secret")).json();
  expect((await (await call("contacts/", "POST", payload, "request-secret")).json()).id).toBe(
    created.id,
  );
  expect((await call("contacts/", "POST", { name: "Changed" }, "request-secret")).status).toBe(409);
  for (const other of [client({ connection_id: "other" }), client({ org_id: "other" })])
    expect((await (await other("contacts/")).json()).count).toBe(0);
  expect(
    (await (await call(`contacts/${created.id}/`, "PATCH", { name: "Updated" })).json()).name,
  ).toBe("Updated");
  expect((await (await call(`contacts/${created.id}/`)).json()).external_id).toBe("test-reference");
  expect((await call(`contacts/${created.id}/`, "DELETE")).status).toBe(204);
  expect((await call(`contacts/${created.id}/`)).status).toBe(404);
});
it("supports webhook lifecycle without delivery and redacts the ledger", async () => {
  const call = client(),
    topic = (await (await call("webhook-endpoints/topics/")).json()).results[0];
  const payload = {
    url: "https://receiver.invalid/?secret=payload-secret",
    topics: [topic],
  };
  const row = await (await call("webhook-endpoints/", "POST", payload)).json();
  expect((await call("webhook-endpoints/", "POST", payload)).status).toBe(409);
  const signing = (await (await call(`webhook-endpoints/${row.id}/reveal-secret/`, "POST")).json())
    .signing_secret;
  expect(signing).toMatch(/^whsec_synthetic_/);
  expect((await call(`webhook-endpoints/${row.id}/test/`, "POST")).status).toBe(202);
  const log = JSON.stringify(getWafeqAlternateLedger());
  for (const value of [signing, secret.api_key, "payload-secret", "receiver.invalid"])
    expect(log).not.toContain(value);
  expect(
    (await client({ api_key: "synthetic_fixture__restricted_webhook" })("webhook-endpoints/"))
      .status,
  ).toBe(403);
});
it("injects deterministic throttling, expiry, and committed-write lost responses", async () => {
  const rate = client({ api_key: "synthetic_fixture__rate_limit" });
  const response = await rate("invoices/");
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("2");
  expect((await rate("invoices/")).status).toBe(200);
  expect((await client({ api_key: "synthetic_fixture__oauth_expired" })("invoices/")).status).toBe(
    401,
  );
  const call = client({ api_key: "synthetic_fixture__lost_response" }),
    payload = { external_id: "lost-write", currency: "SAR" };
  await expect(call("invoices/", "POST", payload, "once")).rejects.toThrow("after commit");
  expect((await (await call("invoices/?external_id=lost-write")).json()).count).toBe(1);
  expect((await call("invoices/", "POST", payload, "once")).status).toBe(201);
  expect((await (await call("invoices/")).json()).count).toBe(1);
});
