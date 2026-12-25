// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cpaySign } from "@/lib/cpay-test.server";
import { approvedCpayOrigin, manageCpayMerchant } from "@/lib/cpay-merchant.server";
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
  productId: 123,
  merchantEmail: "qa@example.invalid",
  merchantPhone: "+966500000000",
  merchantName: "QA",
  revision: 0,
  secretKey: "synthetic-secret",
  productKey: "synthetic-product",
  tokenKey: "synthetic-token",
};
let records: unknown[] = [];
beforeEach(() => {
  vi.resetAllMocks();
  records = [];
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
  vi.stubEnv("SUPABASE_URL", "https://api.kalmalki.com");
  vi.stubEnv("RIKAZ_PUBLIC_ORIGIN", url);
  vi.stubEnv("PAYMENT_GATEWAY_CRED_KEY", "x".repeat(40));
  vi.stubEnv("CPAY_PRODUCTION_API_ORIGIN", "");
  f.rpc.mockImplementation(async (k: string) => ({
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
  }));
  f.from.mockImplementation(() => {
    const r = { select: () => r, eq: () => r, data: records };
    return r;
  });
});
afterEach(() => vi.unstubAllEnvs());
it("keeps production secrets and merchant contact encrypted, authenticates the scope and never passes keys to the browser", async () => {
  const saved = await manageCpayMerchant("owner", item, url);
  expect(saved.outcome).toBe("saved");
  const call = f.rpc.mock.calls.at(-1)!;
  expect(call[0]).toBe("_cpay_merchant_setup");
  for (const k of [item.productKey, item.secretKey, item.tokenKey, item.merchantEmail])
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
  for (const k of [item.productKey, item.secretKey, item.tokenKey, "credential_cipher"])
    expect(JSON.stringify(list)).not.toContain(k);
  await expect(
    manageCpayMerchant("owner", { ...item, revision: 1, productId: 321, secretKey: "" }, url),
  ).rejects.toThrow();
  await expect(manageCpayMerchant("owner", { ...item, revision: 2 }, url)).rejects.toThrow();
  await expect(
    manageCpayMerchant(
      "owner",
      { orgId: org, schoolId: school, action: "probe", revision: 1 },
      url,
    ),
  ).rejects.toThrow();
  const edited = await manageCpayMerchant(
    "owner",
    { ...item, revision: 1, secretKey: "", tokenKey: "", productKey: "" },
    url,
  );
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
    expect(headers.get("Signature")).toBe(cpaySign(String(options?.body), item.productKey));
    return new Response(raw, {
      headers: {
        GUID: headers.get("GUID")!,
        ErrorCode: "1",
        MessageTypeId: "2",
        Signature: cpaySign(raw, item.productKey),
      },
    });
  });
  const settings = { productKey: item.productKey, token: item.tokenKey };
  await signedCpayAuthentication(
    item.productId,
    item.secretKey,
    settings,
    mock,
    "https://test.invalid",
  );
  expect(mock).toHaveBeenCalledOnce();
  expect(mock.mock.calls[0]?.[0]).toBe("https://test.invalid/api/GenerateToken");
});
