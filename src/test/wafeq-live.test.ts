import { afterEach, beforeEach, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
import {
  approvedRead,
  connectionRead,
  testConnection,
  syncReferences,
  saveConnection,
  beginOAuth,
  WAFEQ_TEST_WRITE_SCOPES,
} from "../lib/wafeq.server";
import { approveConnectionRead } from "../lib/wafeq-webhook.server";
const origin = "https://app.kalmalki.com";
const url = "https://api.kalmalki.com";
const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const approval = {
  id: "approval",
  duration: "fixed",
  expiresAt: new Date(Date.now() + 600000).toISOString(),
  connection,
  organization: "institution",
  origin,
  revision: 5,
  resources: ["accounts", "organizations", "oauth"],
};
const secret = {
  org_id: "org",
  status: "connected",
  revision: 5,
  environment: "live",
  auth_method: "api_key",
  api_key: "fixture",
  wafeq_organization_id: "institution",
  read_approval: approval,
};
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", url);
  vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN", url);
  vi.stubEnv("RIKAZ_PUBLIC_ORIGIN", origin);
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
  rpc.mockReset().mockImplementation(async (name: string) => ({
    data: name === "_wf_secret" ? secret : {},
    error: null,
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("external call");
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("keeps the original demo authority unavailable to live financial callers", () => {
  expect(connectionRead(secret, connection, "accounts").id).toBe("approval");
  expect(() => approvedRead(secret, connection, "accounts")).toThrow();
  expect(() => connectionRead(secret, "another", "accounts")).toThrow();
  expect(() => connectionRead(secret, connection, "webhooks")).toThrow();
  expect(() =>
    connectionRead({ ...secret, environment: "demo" }, connection, "accounts"),
  ).toThrow();
  expect(() => connectionRead({ ...secret, status: "disabled" }, connection, "accounts")).toThrow();
  vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN", "https://other.invalid");
  expect(() => connectionRead(secret, connection, "accounts")).toThrow();
});
it.each([
  { duration: "until_revoked", expiresAt: null },
  { revision: 6 },
  { organization: "different" },
  { origin: "https://other.invalid" },
  { expiresAt: "2020-01-01T00:00:00Z" },
  { resources: ["oauth"] },
])("rejects an unbound read grant %j", (bad) => {
  expect(() =>
    connectionRead({ ...secret, read_approval: { ...approval, ...bad } }, connection, "accounts"),
  ).toThrow();
});
it("limits approval and prevents environment changes and synthetic credentials", async () => {
  await expect(
    approveConnectionRead(
      "actor",
      "org",
      connection,
      5,
      "institution",
      ["oauth"],
      origin,
      "until_revoked",
    ),
  ).rejects.toThrow();
  await expect(saveConnection("actor", "org", null, { environment: "demo" })).rejects.toThrow();
  await expect(
    saveConnection("actor", "org", null, { environment: "live", apiKey: "synthetic_one" }),
  ).rejects.toThrow();
  expect(rpc).not.toHaveBeenCalled();
  await approveConnectionRead(
    "actor",
    "org",
    connection,
    5,
    "institution",
    ["organizations"],
    origin,
  );
  expect(rpc).toHaveBeenCalledWith(
    "_wf_read_approve",
    expect.objectContaining({ _connection: connection, _origin: origin, _actor: "actor" }),
  );
  expect(fetch).not.toHaveBeenCalled();
});
it("never inherits a demo OAuth write scope, even with the same identifier", async () => {
  rpc.mockImplementation(async (name: string) => ({
    data: name === "_wf_secret" ? { ...secret, auth_method: "oauth", oauth_client_id: "id" } : {},
    error: null,
  }));
  const auth = await beginOAuth("actor", connection, origin);
  const scopes = new URL(auth.url).searchParams.get("scope") ?? "";
  expect(scopes).toContain("invoices.read");
  for (const s of WAFEQ_TEST_WRITE_SCOPES) expect(scopes).not.toContain(s);
  expect(fetch).not.toHaveBeenCalled();
});
it("performs only authorized provider reads and persists through the existing fenced page RPC", async () => {
  const read = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input));
    expect(u.origin).toBe("https://api.wafeq.com");
    expect(init?.method ?? "GET").toBe("GET");
    const org = { id: "institution", name: "Fixture" };
    return Response.json(
      u.pathname.endsWith("/organization/")
        ? org
        : {
            count: 1,
            next: null,
            results: [
              u.pathname.endsWith("/organizations/") ? org : { id: "account", name: "Fixture" },
            ],
          },
    );
  });
  const test = await testConnection("actor", connection, "institution", read);
  expect(test.ok).toBe(true);
  const sync = await syncReferences("actor", connection, ["accounts"], read);
  expect(sync.ok).toBe(true);
  expect(rpc.mock.calls.some(([fn]) => fn === "_wf_reference_page")).toBe(true);
  expect(rpc.mock.calls.some(([fn]) => fn === "_wf_fin_claim")).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});
it("refuses stale authority before transport and background requests", async () => {
  const read = vi.fn();
  rpc.mockImplementation(async (name: string) => ({
    data: name === "_wf_secret" ? secret : {},
    error: name === "_wf_read_check" ? { message: "changed" } : null,
  }));
  expect((await testConnection("actor", connection, "institution", read)).ok).toBe(false);
  await expect(
    syncReferences("actor", connection, ["accounts"], read, "schedule"),
  ).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
});
