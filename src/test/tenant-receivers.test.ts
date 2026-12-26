// @vitest-environment node
import { it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  cpaySandboxLinks,
  cpayGroupLinks,
  cpaySandboxGroup,
  cpayReceiverGroup,
} from "../lib/cpay-management";
import {
  sandboxTarget,
  cpayReceiverSettings,
  sandboxReceiver,
  probeCpayTestPaths,
} from "../lib/cpay-management.server";
import { cpaySign, cpayCallbackCanonical } from "../lib/cpay-test.server";
import { encrypt, storedCreds, orgCreds, LEGACY_ORG } from "../lib/maqsam-creds.server";
import {
  wafeqReceiverConnection,
  wafeqReceiverUrl,
  integrationOrigins,
} from "../lib/integration-origins";
import { snbNotificationUrl } from "../lib/banking/snb-profile";
import { receiveBankNotification } from "../lib/banking/notification-handler.server";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), rows: vi.fn(), gateway: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mock.rpc, from: mock.from },
}));
vi.mock("@/lib/payment-gateway.server", () => ({ gateway: mock.gateway }));
const tenants = [1, 2, 3].map((i) => "00000000-0000-4000-8000-00000000000" + i);
const a = tenants[0]!,
  b = tenants[1]!;
const row = (org: string) => ({ org_id: org, id: "gateway-" + org, revision: 2 });
const record = (org: string) => ({
  row: { ...row(org), config: { provider: "cpay", sandboxProductId: 75 } },
  config: { environment: "test" },
  credentials: { productKey: "test-" + org, tokenKey: "auth-" + org, secretKey: "test-secret" },
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "test");
  vi.stubEnv("MQ_CRED_KEY", "isolated-mock-key-only");
  vi.stubEnv("CPAY_TEST_TENANT_ALIASES", undefined);
  vi.stubEnv("CPAY_TEST_GATEWAY_ID", "gateway-" + a);
  vi.stubEnv("CPAY_TEST_PRODUCT_HMAC", "legacy-only");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("real transport prohibited")));
  mock.from.mockImplementation((table: string) => {
    expect(table).toBe("pg_gateways");
    const filters = new Map<string, string>();
    const chain = {
      select: () => chain,
      eq: (key: string, v: string) => {
        filters.set(key, v);
        return chain;
      },
      limit: (n: number) => {
        expect(n).toBe(2);
        expect(filters.get("config->>provider")).toBe("cpay");
        expect(filters.get("config->>environment")).toBe("test");
        return mock.rows(filters.get("org_id"));
      },
    };
    return chain;
  });
  mock.rows.mockImplementation((id: string) => ({ data: [row(id)], error: null }));
  mock.gateway.mockImplementation((id: string) => record(id.slice(8)));
  mock.rpc.mockResolvedValue({ data: { ok: true }, error: null });
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("two groups and a standalone tenant get separate stable production, test and bank routes without keys", () => {
  const all = new Set<string>();
  for (const org of tenants) {
    const test = cpaySandboxLinks(org),
      live = cpayGroupLinks(org);
    for (const url of Object.values(test)) {
      all.add(url);
      expect(cpaySandboxGroup(new URL(url).searchParams)).toBe(org);
      expect(() => cpayReceiverGroup(new URL(url).searchParams)).toThrow();
    }
    for (const url of Object.values(live)) {
      all.add(url);
      expect(cpayReceiverGroup(new URL(url).searchParams)).toBe(org);
      expect(() => cpaySandboxGroup(new URL(url).searchParams)).toThrow();
    }
    all.add(snbNotificationUrl(integrationOrigins.bank, org));
    expect(cpaySandboxLinks(org)).toEqual(test);
    expect(cpayGroupLinks(org)).toEqual(live);
  }
  expect(all.size).toBe(15);
  expect(mock.gateway).not.toHaveBeenCalled();
});
it("never falls back to the legacy gateway for a scoped or ambiguous request", async () => {
  for (const query of [
    "cpay=invalid",
    "cpay=group." + a,
    "cpay=",
    "CPAY=sandbox." + a,
    "cpay=sandbox." + a + "&cpay=sandbox." + b,
  ]) {
    await expect(
      cpayReceiverSettings(new Request("https://review.invalid/?" + query)),
    ).rejects.toThrow("cpay_group_scope");
  }
  expect(mock.gateway).not.toHaveBeenCalled();
  const request = new Request(cpaySandboxLinks(b).CallbackUrl);
  for (const data of [[], [row(a)], [row(b), row(b)]]) {
    mock.rows.mockReturnValueOnce({ data, error: null });
    await expect(cpayReceiverSettings(request)).rejects.toThrow();
  }
  expect(mock.gateway).not.toHaveBeenCalled();
  mock.gateway.mockResolvedValueOnce(record(a));
  await expect(cpayReceiverSettings(request)).rejects.toThrow();
  mock.gateway.mockResolvedValueOnce({ ...record(b), credentials: { secretKey: "one" } });
  await expect(cpayReceiverSettings(request)).rejects.toThrow("cpay_unpaired");
  expect((await cpayReceiverSettings(request)).productKey).toBe("test-" + b);
  expect((await cpayReceiverSettings(new Request("https://review.invalid/"))).gatewayId).toBe(
    row(a).id,
  );
});
it("never treats a signed return for A as a payment for B, including after key rotation", async () => {
  const u = new URL(cpaySandboxLinks(b).CallbackUrl);
  for (const [k, v] of Object.entries({
    ErrorCode: "1",
    ErrorDesc: "Success",
    OrderId: "901",
    PaidAmount: "25.000",
    PaymentStatusId: "10",
  }))
    u.searchParams.set(k, v);
  const msg = cpayCallbackCanonical(u.searchParams);
  const send = (key: string) => {
    u.searchParams.set("Signature", cpaySign(msg, key));
    return sandboxReceiver(new Request(u));
  };
  expect((await send("test-" + a)).status).toBe(401);
  expect(mock.rpc).not.toHaveBeenCalled();
  expect((await send("test-" + b)).status).toBe(200);
  expect(mock.rpc).toHaveBeenCalledWith("_cpay_test_order_get", {
    _gateway: row(b).id,
    _order: 901,
  });
  const rotated = record(b);
  rotated.credentials.productKey = "new-synthetic-key";
  rotated.row.revision++;
  mock.gateway.mockReturnValue(rotated);
  mock.rows.mockReturnValue({ data: [rotated.row], error: null });
  expect((await send("test-" + b)).status).toBe(401);
  expect((await send(rotated.credentials.productKey)).status).toBe(200);
  expect(mock.rpc).toHaveBeenCalledTimes(2);
  expect(u.href.startsWith(cpaySandboxLinks(b).CallbackUrl + "&")).toBe(true);
});
it("does not resolve a tenant or contact a provider for an unsigned health check", async () => {
  const run = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    sandboxReceiver(new Request(input, init)),
  );
  const result = await probeCpayTestPaths(run, a);
  expect(result.webhook.confirmed && result.callback.confirmed).toBe(true);
  expect(run.mock.calls.map((x) => x[0])).toEqual([
    cpaySandboxLinks(a).CallbackUrl,
    cpaySandboxLinks(a).WebhookUrl,
  ]);
  expect(mock.from).not.toHaveBeenCalled();
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
  await expect(sandboxReceiver(new Request(cpaySandboxLinks(b).CallbackUrl))).rejects.toThrow();
});
it("refuses a webhook signed by another organization before any order lookup", async () => {
  const raw = '{"EventTypeId":1}';
  const request = new Request(cpaySandboxLinks(b).WebhookUrl, {
    method: "POST",
    body: raw,
    headers: {
      GUID: a,
      TimeStamp: "2026-12-26 07:10:00",
      Signature: cpaySign(raw, "test-" + a),
      TokenKey: "auth-" + b,
      MessageTypeId: "17",
    },
  });
  expect((await sandboxReceiver(request)).status).toBe(401);
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("Wafeq receiver refuses ambiguous connection identities", () => {
  const url = new URL(wafeqReceiverUrl(integrationOrigins.app, a));
  expect(wafeqReceiverConnection(url.searchParams)).toBe(a);
  expect(url.href).not.toBe(wafeqReceiverUrl(integrationOrigins.app, b));
  url.searchParams.append("connection", b);
  expect(wafeqReceiverConnection(url.searchParams)).toBeUndefined();
});
it("a bank lookup with runtime from a different connection fails before adapter use", async () => {
  const adapter = vi.fn();
  const lookup = vi.fn().mockResolvedValue({
    connection_id: a,
    environment: "test",
    key: "fixture",
    bank_code: "MOCK",
    runtime: { connectionId: b, bankCode: "MOCK", environment: "test", notifyToken: b },
  });
  const response = await receiveBankNotification(
    new Request(snbNotificationUrl(integrationOrigins.bankTest, a), { method: "POST" }),
    a,
    null,
    "test",
    lookup,
    adapter,
  );
  expect(response.status).toBe(401);
  expect(adapter).not.toHaveBeenCalled();
  expect(lookup).toHaveBeenCalledTimes(1);
});
it("binds Maqsam ciphertext to both its owner and purpose, including on fallback failure", async () => {
  const key = await encrypt("key-a", a, "key"),
    secret = await encrypt("secret-a", a, "secret");
  const data = { base_url: "mq.maqsam.com", key_enc: key, secret_enc: secret };
  mock.rpc.mockResolvedValue({ data, error: null });
  expect((await storedCreds(a))?.base).toBe(data.base_url);
  await expect(storedCreds(b)).rejects.toThrow();
  mock.rpc.mockResolvedValue({ data: { ...data, key_enc: secret, secret_enc: key }, error: null });
  await expect(storedCreds(a)).rejects.toThrow();
  mock.rpc.mockResolvedValue({ data: null, error: { message: "unavailable" } });
  await expect(orgCreds(LEGACY_ORG)).rejects.toThrow("mq_credentials_unavailable");
});

it("pairs isolated ids only by a validated one-to-one operator mapping, never over a local tenant", async () => {
  const c = tenants[2]!;
  const map = JSON.stringify([[a, b]]);
  expect(sandboxTarget(c, map)).toBe(c);
  expect(sandboxTarget(a, map)).toBe(b);
  for (const pairs of [
    [
      [a, b],
      [a, c],
    ],
    [
      [a, b],
      [c, b],
    ],
    [
      [a, b],
      [b, c],
    ],
    [[a, a]],
    [[a, "bad"]],
  ]) {
    expect(() => sandboxTarget(a, JSON.stringify(pairs))).toThrow();
  }
  vi.stubEnv("CPAY_TEST_TENANT_ALIASES", map);
  const request = new Request(cpaySandboxLinks(a).WebhookUrl, { method: "POST" });
  const exists = (data: object[]) => {
    mock.from.mockImplementationOnce((table: string) => {
      expect(table).toBe("organizations");
      return {
        select: () => ({
          eq: (key: string, id: string) => {
            expect([key, id]).toEqual(["id", a]);
            return { limit: () => ({ data, error: null }) };
          },
        }),
      };
    });
  };
  exists([{ id: a }]);
  await expect(cpayReceiverSettings(request)).rejects.toThrow("cpay_scope_conflict");
  expect(mock.gateway).not.toHaveBeenCalled();
  exists([]);
  expect(await cpayReceiverSettings(request)).toMatchObject({
    orgId: b,
    receiverOrg: a,
    gatewayId: row(b).id,
    productKey: "test-" + b,
  });
});
it("distinguishes a proxy listener from a paired sandbox receiver", async () => {
  const probe = await probeCpayTestPaths(
    async () =>
      new Response(null, {
        status: 400,
        headers: { "X-Rikaz-Cpay-Mode": "unpaired-test-transport" },
      }),
    a,
  );
  expect(probe.callback.transportOnly && probe.webhook.transportOnly).toBe(true);
  expect(mock.from).not.toHaveBeenCalled();
});
