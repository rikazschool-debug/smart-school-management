// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
const admin = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: admin,
}));
import {
  authHeaders,
  createHosted,
  encryptCredentials,
  paymentEnvironment,
  paymentPublicOrigin,
  productionEnvironment,
  provider,
  testEnvironment,
} from "@/lib/payment-gateway.server";
import { defaultGateway } from "@/lib/payment-gateway";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  admin.from.mockReset();
});
describe("server production payment boundary", () => {
  it("does not trust a production-looking URL without the server deployment marker", () => {
    vi.stubEnv("SUPABASE_URL", "https://api.kalmalki.com");
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "");
    expect(productionEnvironment()).toBe(false);
    expect(() => paymentEnvironment()).toThrow();
  });
  it("binds the marker to the existing internal backend origin", () => {
    vi.stubEnv("SUPABASE_URL", "http://supabase-envoy:8000");
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
    vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN", "http://supabase-envoy:8000");
    expect(productionEnvironment()).toBe(true);
    expect(() => paymentEnvironment()).not.toThrow();
    vi.stubEnv("SUPABASE_URL", "http://another-backend:8000");
    expect(productionEnvironment()).toBe(false);
    expect(() => paymentEnvironment()).toThrow();
  });
  it("keeps the cloud test runtime and refuses turning it into production with a marker", () => {
    vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
    vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    expect(productionEnvironment()).toBe(false);
    expect(() => testEnvironment()).not.toThrow();
  });
  it("uses the fixed HTTPS public origin behind the internal HTTP proxy", () => {
    vi.stubEnv("SUPABASE_URL", "http://supabase-envoy:8000");
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
    vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN", "http://supabase-envoy:8000");
    vi.stubEnv("RIKAZ_PUBLIC_ORIGIN", "https://app.kalmalki.com");
    expect(paymentPublicOrigin("http://app.kalmalki.com/api/payment")).toBe(
      "https://app.kalmalki.com",
    );
    expect(paymentPublicOrigin("http://spoofed.invalid/api/payment")).toBe(
      "https://app.kalmalki.com",
    );
    vi.stubEnv("RIKAZ_PUBLIC_ORIGIN", "https://spoofed.invalid");
    expect(() => paymentPublicOrigin("http://app.kalmalki.com")).toThrow();
  });
  it("retains the preview request origin in the authorized cloud sandbox", () => {
    vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "");
    vi.stubEnv("RIKAZ_PUBLIC_ORIGIN", "https://app.kalmalki.com");
    expect(paymentPublicOrigin("https://preview.example.test/api/payment")).toBe(
      "https://preview.example.test",
    );
  });
  it("never exposes a credential rejected by the HTTP header parser", async () => {
    vi.stubEnv("SUPABASE_URL", "http://supabase-envoy:8000");
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
    vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN", "http://supabase-envoy:8000");
    const credential = "SYNTHETIC_PRIVATE_KEY\nDO_NOT_ECHO";
    try {
      await provider(
        {
          ...defaultGateway,
          environment: "production",
          simulated: false,
          baseUrl: "https://pay.example.org",
        },
        { key: credential },
        "/check",
        "GET",
      );
      throw new Error("expected_rejection");
    } catch (e) {
      expect((e as Error).message).toContain("بيانات المصادقة غير صالحة");
      expect((e as Error).message).not.toContain("SYNTHETIC_PRIVATE_KEY");
    }
  });
  it.each([
    { username: "synthetic-key", password: "" },
    { username: "", password: "synthetic-key" },
    { username: "مستخدم", password: "كلمة" },
  ])(
    "supports standard Basic credentials with an optional empty field and UTF-8: %j",
    (credentials) => {
      expect(
        authHeaders({ ...defaultGateway, auth: "basic" }, credentials).get("Authorization"),
      ).toBe(
        "Basic " +
          Buffer.from(credentials.username + ":" + credentials.password, "utf8").toString("base64"),
      );
    },
  );
  it("refuses wholly empty Basic credentials", () => {
    expect(() =>
      authHeaders({ ...defaultGateway, auth: "basic" }, { username: "", password: "" }),
    ).toThrow("بيانات المصادقة مطلوبة");
  });
  it.each([
    {
      revision: 2,
      last_test_ok: true,
      last_payment_test_at: "2026-12-06T00:00:00Z",
    },
    {
      revision: 1,
      last_test_ok: false,
      last_payment_test_at: "2026-12-06T00:00:00Z",
    },
    { revision: 1, last_test_ok: true, last_payment_test_at: null },
  ])(
    "refuses a changed or unverified gateway before a creation claim or network request: %j",
    async (state) => {
      vi.stubEnv("SUPABASE_URL", "http://supabase-envoy:8000");
      vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
      vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN", "http://supabase-envoy:8000");
      vi.stubEnv("PAYMENT_GATEWAY_CRED_KEY", "TEST_ONLY_ENCRYPTION_KEY_MORE_THAN_32_CHARACTERS");
      const org = "00000000-0000-4000-8000-000000000001",
        gid = "00000000-0000-4000-8000-000000000002",
        rid = "00000000-0000-4000-8000-000000000003";
      const request = {
        id: rid,
        gateway_id: gid,
        gateway_revision: 1,
        amount: 10,
        checkout_url: null,
        transaction_id: null,
      };
      const gateway = {
        id: gid,
        org_id: org,
        config: {
          ...defaultGateway,
          name: "Synthetic gateway",
          environment: "production",
          simulated: false,
          baseUrl: "https://pay.example.org",
        },
        credential_cipher: await encryptCredentials({ key: "synthetic-provider-key" }, org),
        ...state,
      };
      const claim = vi.fn();
      admin.from.mockImplementation((table) => {
        const builder = {
          select: vi.fn(),
          eq: vi.fn(),
          single: async () => ({
            error: null,
            data: table === "pg_requests" ? request : gateway,
          }),
          update: claim,
        };
        builder.select.mockReturnValue(builder);
        builder.eq.mockReturnValue(builder);
        claim.mockReturnValue(builder);
        return builder;
      });
      await expect(createHosted(rid, "https://app.kalmalki.com")).rejects.toThrow(
        "تغيّر اعتماد البوابة",
      );
      expect(claim).not.toHaveBeenCalled();
    },
  );
  it("passes the request-bound browser callback to the provider without making a real network request", async () => {
    vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "");
    vi.stubEnv("PAYMENT_GATEWAY_CRED_KEY", "SYNTHETIC_TEST_ONLY_ENCRYPTION_KEY");
    vi.stubEnv("PAYMENT_GATEWAY_HOSTS", "pay.example.org");
    const org = "00000000-0000-4000-8000-000000000001",
      gid = "00000000-0000-4000-8000-000000000002",
      rid = "00000000-0000-4000-8000-000000000003";
    const request = {
      id: rid,
      gateway_id: gid,
      gateway_revision: 1,
      request_key: "00000000-0000-4000-8000-000000000004",
      amount: 10,
      checkout_url: null,
      transaction_id: null,
    };
    const config = {
      ...defaultGateway,
      name: "Synthetic gateway",
      simulated: false,
      baseUrl: "https://pay.example.org",
      returnUrlField: "return_url",
    };
    const gateway = {
      id: gid,
      org_id: org,
      config,
      credential_cipher: await encryptCredentials({ key: "synthetic-provider-key" }, org),
    };
    admin.from.mockImplementation((table) => {
      const builder = {
        select: vi.fn(),
        eq: vi.fn(),
        is: vi.fn(),
        update: vi.fn(),
        single: async () => ({
          error: null,
          data: table === "pg_requests" ? request : gateway,
        }),
      };
      builder.select.mockReturnValue(builder);
      builder.eq.mockReturnValue(builder);
      builder.is.mockReturnValue(builder);
      builder.update.mockReturnValue(builder);
      return builder;
    });
    const fetchMock = vi.fn(
      async (_input: unknown, init?: RequestInit) =>
        new Response(
          JSON.stringify({
            transaction_id: "synthetic-transaction",
            checkout_url: `https://pay.example.org/checkout/${rid}`,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await createHosted(rid, "https://app.kalmalki.com");
    expect(result.url).toBe(`https://pay.example.org/checkout/${rid}`);
    const init = fetchMock.mock.calls[0]?.[1];
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body["return_url"]).toBe(
      `https://app.kalmalki.com/api/public/payments/callback?gateway=${gid}&request=${rid}&state=00000000-0000-4000-8000-000000000004`,
    );
    expect(body["reference"]).toBe(rid);
    expect(body["amount"]).toBe(10);
  });
});
