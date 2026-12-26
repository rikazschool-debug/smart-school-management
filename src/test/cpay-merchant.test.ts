// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cpaySign } from "@/lib/cpay-test.server";
import { approvedCpayOrigin, manageCpayMerchant, liveCpayGroup } from "@/lib/cpay-merchant.server";
import * as cpayTransport from "@/lib/cpay-management.server";
import { signedCpayAuthentication } from "@/lib/cpay-management.server";
const f = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: f }));
const school = "00000000-0000-4000-8000-000000000001",
  org = "00000000-0000-4000-8000-000000000002";
const url = "https://app.kalmalki.com";
const item = {
  action: "save" as const,
  orgId: org,
  schoolId: school,
  merchantId: 341,
  connectionRevision: 1,
  merchantEmail: "qa@example.invalid",
  merchantPhone: "+966500000000",
  merchantName: "QA",
  revision: 0,
};
const group = {
  action: "connect" as const,
  orgId: org,
  revision: 0,
  productId: 123,
  secretKey: "synthetic-secret",
  productKey: "synthetic-product",
  tokenKey: "synthetic-token",
};
let records: unknown[] = [];
let current: {
  productId: number;
  cipher: string;
  revision: number;
  testedAt: null;
  ok: boolean;
} | null = null;
beforeEach(() => {
  vi.resetAllMocks();
  records = [];
  current = null;
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
  vi.stubEnv("SUPABASE_URL", "https://api.kalmalki.com");
  vi.stubEnv("RIKAZ_PUBLIC_ORIGIN", url);
  vi.stubEnv("PAYMENT_GATEWAY_CRED_KEY", "x".repeat(40));
  vi.stubEnv("CPAY_PRODUCTION_API_ORIGIN", "");
  f.rpc.mockImplementation(async (k: string, args) => {
    if (k === "_cpay_group_admin") {
      if (args._action === "read") return { data: { connection: current, events: [] } };
      if (args._action === "save")
        current = {
          productId: args._product,
          cipher: args._cipher,
          revision: args._revision + 1,
          ok: false,
          testedAt: null,
        };
      return { data: { revision: 1 } };
    }
    return {
      data:
        k === "_cpay_workspace"
          ? {
              schools: [{ id: school }],
              gateways: [],
              operations: [],
              events: [],
              notifications: [],
              counts: {},
            }
          : { id: school, revision: 1 },
    };
  });
  f.from.mockImplementation(() => {
    const r = { select: () => r, eq: () => r, data: records };
    return r;
  });
});
afterEach(() => vi.unstubAllEnvs());
it("reads only the encrypted group connection through a verified production profile for that organization", async () => {
  await expect(liveCpayGroup(org)).rejects.toThrow("cpay_receiver_closed");
  vi.stubEnv("CPAY_PRODUCTION_API_ORIGIN", "https://cpay.classera.com");
  vi.stubEnv("CPAY_LIVE_RECEIVER_READY", "1");
  await manageCpayMerchant("owner", group, url);
  const profile = {
    org_id: org,
    id: crypto.randomUUID(),
    revision: 2,
    live_verified_revision: 2,
    last_payment_test_at: "2026-12-25T03:01:00Z",
    config: {
      provider: "cpay",
      profile: "setup-v1",
      environment: "production",
      verification: "unsupported",
      schoolId: school,
      merchantId: 341,
      productId: 123,
    },
  };
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    data: [profile],
  };
  f.from.mockReturnValue(query);
  f.rpc.mockResolvedValue({ data: { ...current!, ok: true } });
  await expect(liveCpayGroup(org)).resolves.toMatchObject({
    productId: 123,
    productKey: group.productKey,
    tokenKey: group.tokenKey,
  });
  expect(query.eq).toHaveBeenCalledWith("org_id", org);
  expect(f.rpc).toHaveBeenLastCalledWith("_cpay_group_runtime", {
    _org: org,
    _gateway: profile.id,
    _revision: 2,
  });
  for (const patch of [
    { org_id: crypto.randomUUID() },
    { revision: 3 },
    { config: { ...profile.config, environment: "test" } },
    { config: { ...profile.config, productId: 222 } },
  ]) {
    query.data = [{ ...profile, ...patch }];
    await expect(liveCpayGroup(org)).rejects.toThrow();
  }
  query.data = [profile];
  f.rpc.mockResolvedValue({ data: null, error: { message: "blocked" } });
  await expect(liveCpayGroup(org)).rejects.toThrow("cpay_unverified");
});
it("keeps production secrets and merchant contact encrypted, authenticates the scope and never passes keys to the browser", async () => {
  await expect(manageCpayMerchant("owner", item, url)).rejects.toThrow();
  await manageCpayMerchant("owner", group, url);
  expect(JSON.stringify(f.rpc.mock.calls)).not.toContain(group.secretKey);
  const saved = await manageCpayMerchant("owner", item, url);
  expect(saved.outcome).toBe("saved");
  const call = f.rpc.mock.calls.at(-1)!;
  expect(call[0]).toBe("_cpay_group_admin");
  expect(call[1]._action).toBe("bind");
  const { decryptCredentials } = await import("@/lib/payment-gateway.server");
  const decoded = await decryptCredentials(
    call[1]._cipher,
    ["cpay", "production", "setup-v1", org, school, 341, 123].join(":"),
  );
  expect(Object.keys(decoded).sort()).toEqual(["merchantEmail", "merchantName", "merchantPhone"]);
  for (const k of [group.productKey, group.secretKey, group.tokenKey, item.merchantEmail])
    expect(JSON.stringify(call)).not.toContain(k);
  const config = {
    provider: "cpay",
    verification: "unsupported",
    profile: "setup-v1",
    environment: "production",
    schoolId: school,
    merchantId: 341,
    productId: 123,
  };
  records = [
    {
      id: school,
      config,
      revision: 1,
      last_test_at: null,
      last_test_ok: false,
      credential_cipher: call[1]._cipher,
    },
  ];
  const list = await manageCpayMerchant("owner", { action: "list", orgId: org }, url);
  expect(list.profiles[0]?.merchantName).toBe(item.merchantName);
  for (const k of [group.productKey, group.secretKey, group.tokenKey, "credential_cipher"])
    expect(JSON.stringify(list)).not.toContain(k);
  await expect(
    manageCpayMerchant("owner", { ...group, revision: 1, productId: 321, secretKey: "" }, url),
  ).rejects.toThrow();
  await expect(manageCpayMerchant("owner", { ...item, revision: 2 }, url)).rejects.toThrow();
  await expect(
    manageCpayMerchant("owner", { orgId: org, action: "probe", revision: 1 }, url),
  ).rejects.toThrow();
  const edited = await manageCpayMerchant("owner", { ...item, revision: 1 }, url);
  expect(edited.outcome).toBe("saved");
  config.merchantId = 999;
  await expect(manageCpayMerchant("owner", { action: "list", orgId: org }, url)).rejects.toThrow();
});
it("denies a foreign school, denied workspace and cloud before persistence", async () => {
  await expect(manageCpayMerchant("owner", { ...item, schoolId: org }, url)).rejects.toThrow();
  f.rpc.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
  await expect(manageCpayMerchant("other", item, url)).rejects.toThrow();
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "test");
  await expect(manageCpayMerchant("owner", item, url)).rejects.toThrow();
  expect(f.from).not.toHaveBeenCalled();
});
it("has no live fallback, refuses test origins, URL paths and foreign hosts", () => {
  for (const v of [
    "",
    "https://cpay-stg.classera.com",
    "https://cpay.classera.com.example.invalid",
    "https://cpay.classera.com/path",
    "http://cpay.classera.com",
    "https://cpay-test.classera.com",
  ]) {
    vi.stubEnv("CPAY_PRODUCTION_API_ORIGIN", v);
    expect(approvedCpayOrigin()).toBeNull();
  }
});
it("checks signed authentication with synthetic transport and never requests payment", async () => {
  const raw = JSON.stringify({ AccessToken: "synthetic-access-token" });
  const mock = vi.fn<typeof fetch>(async (_url, options) => {
    const headers = new Headers(options?.headers);
    expect(headers.get("MessageTypeId")).toBe("1");
    expect(headers.get("Signature")).toBe(cpaySign(String(options?.body), group.productKey));
    return new Response(raw, {
      headers: {
        GUID: headers.get("GUID")!,
        ErrorCode: "1",
        MessageTypeId: "2",
        Signature: cpaySign(raw, group.productKey),
      },
    });
  });
  const settings = { productKey: group.productKey, token: group.tokenKey };
  await signedCpayAuthentication(
    group.productId,
    group.secretKey,
    settings,
    mock,
    "https://test.invalid",
  );
  expect(mock).toHaveBeenCalledOnce();
  expect(mock.mock.calls[0]?.[0]).toBe("https://test.invalid/api/GenerateToken");
});
it("rotates one product key, retains untouched keys, rejects stale writes and cross-organization ciphertext", async () => {
  await manageCpayMerchant("owner", group, url);
  const old = current!.cipher;
  await manageCpayMerchant(
    "owner",
    { ...group, revision: 1, productKey: "new-synthetic", tokenKey: "", secretKey: "" },
    url,
  );
  const { decryptCredentials } = await import("@/lib/payment-gateway.server");
  expect(current!.cipher).not.toBe(old);
  expect(
    await decryptCredentials(current!.cipher, "cpay:production:central-v1:" + org + ":123:2"),
  ).toEqual({ productKey: "new-synthetic", secretKey: group.secretKey, tokenKey: group.tokenKey });
  await expect(
    decryptCredentials(current!.cipher, "cpay:production:central-v1:" + school + ":123:2"),
  ).rejects.toThrow();
  await expect(
    decryptCredentials(current!.cipher, "cpay:test:central-v1:" + org + ":123:2"),
  ).rejects.toThrow();
  await expect(manageCpayMerchant("owner", item, url)).rejects.toThrow();
  await expect(manageCpayMerchant("owner", group, url)).rejects.toThrow();
  const list = await manageCpayMerchant("owner", { action: "list", orgId: org }, url);
  expect(list.connection).toEqual({ productId: 123, revision: 2, ok: false, testedAt: null });
  expect(JSON.stringify(list)).not.toContain(current!.cipher);
});
it("authenticates the group before any merchant exists and never invokes checkout or school activation", async () => {
  await manageCpayMerchant("owner", group, url);
  vi.stubEnv("CPAY_PRODUCTION_API_ORIGIN", "https://cpay.classera.com");
  const auth = vi.spyOn(cpayTransport, "signedCpayAuthentication").mockResolvedValue({
    accessToken: "synthetic-authorized",
    settings: { productKey: group.productKey, token: group.tokenKey },
  });
  const original = f.rpc.getMockImplementation()!;
  f.rpc.mockImplementation(async (name, params) =>
    params?._action === "start" ? { data: { probe: school } } : original(name, params),
  );
  try {
    const result = await manageCpayMerchant(
      "owner",
      { action: "probe", orgId: org, revision: 1 },
      url,
    );
    expect(result.outcome).toBe("verified");
    expect(auth).toHaveBeenCalledOnce();
    expect(auth.mock.calls[0]?.slice(0, 3)).toEqual([
      123,
      group.secretKey,
      { productKey: group.productKey, token: group.tokenKey },
    ]);
    expect(
      f.rpc.mock.calls.filter((c) => c[0] === "_cpay_group_admin").map((c) => c[1]._action),
    ).toEqual(["read", "save", "read", "start", "success"]);
    expect(
      f.rpc.mock.calls.some((c) => c[0] === "_cpay_live_manage" || c[0] === "_cpay_live_checkout"),
    ).toBe(false);
    auth.mockRejectedValueOnce(new Error("synthetic failure"));
    const failed = await manageCpayMerchant(
      "owner",
      { action: "probe", orgId: org, revision: 1 },
      url,
    );
    expect(failed.outcome).toBe("failed");
    expect(f.rpc.mock.calls.at(-1)?.[1]._action).toBe("failure");
    expect(JSON.stringify(result)).not.toContain("synthetic");
  } finally {
    auth.mockRestore();
  }
});
