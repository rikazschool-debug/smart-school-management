// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { gatewaySchema } from "@/lib/payment-gateway";
import {
  CPAY_CALLBACK_URL,
  CPAY_WEBHOOK_URL,
  cpayCredentialsReady,
  cpayGatewayConfig,
  cpayOperationState,
  type CpayGateway,
  type CpayOperation,
} from "@/lib/cpay-management";
import { cpaySign, cpayVerify } from "@/lib/cpay-test.server";

const state = vi.hoisted(() => ({
  gateway: vi.fn(),
  encrypt: vi.fn(),
  request: vi.fn(),
  rpc: vi.fn(),
  merchants: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/payment-gateway.server", async (original) => ({
  productionEnvironment: (await original<typeof import("@/lib/payment-gateway.server")>())
    .productionEnvironment,
  gateway: state.gateway,
  encryptCredentials: state.encrypt,
  paymentRequest: state.request,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: state.rpc,
    from: (table: string) =>
      table === "cpay_test_merchants"
        ? {
            select: () => ({
              eq: () => {
                const q = { eq: () => q, limit: state.merchants };
                return q;
              },
            }),
          }
        : {
            update: (patch: unknown) => ({
              eq: () => ({ eq: () => ({ select: () => state.update(patch) }) }),
            }),
          },
  },
}));
import {
  cpayCheckReceivers,
  probeCpayTestPaths,
  cpayGenerateToken,
  cpayRunConnectionTest,
  cpaySaveConfiguration,
  saveSandboxGroup,
  cpayWorkspaceRead,
} from "@/lib/cpay-management.server";

const local = "http://localhost:8080/_serverFn/x";
const keys = {
  secretKey: "synthetic-secret-key",
  productKey: "synthetic-product-hmac",
  tokenKey: "synthetic-token-key",
};
const saved = (
  over: Record<string, unknown> = {},
  credentials: Record<string, unknown> = keys,
) => ({
  row: {
    org_id: "org-1",
    revision: 3,
    credential_cipher: "existing-cipher-0123456789",
    config: {
      provider: "cpay",
      signatureProfile: "confirmed-php-hex",
      ...over,
    },
  },
  config: { environment: "test" },
  credentials,
});
const tokenResponse = (
  init: RequestInit | undefined,
  change: Record<string, string> = {},
  body = JSON.stringify({ AccessToken: "3|synthetic-access-token" }),
) =>
  new Response(body, {
    headers: {
      GUID: new Headers(init?.headers).get("GUID") ?? "",
      MessageTypeId: "2",
      ErrorCode: "1",
      Signature: cpaySign(body, keys.productKey),
      ...change,
    },
  });

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "test");
  vi.stubEnv("PAYMENT_GATEWAY_CRED_KEY", "synthetic-encryption-key");
  vi.stubEnv("CPAY_TEST_GATEWAY_ID", "");
  for (const f of Object.values(state)) f.mockReset();
  state.gateway.mockResolvedValue(saved());
  state.encrypt.mockResolvedValue("fresh-cipher-0123456789abcdef");
  state.merchants.mockResolvedValue({ data: [{ product_id: 7 }], error: null });
  state.update.mockResolvedValue({ data: [{ id: "gw-1" }], error: null });
  state.rpc.mockResolvedValue({ data: "gw-1", error: null });
});

describe("Sandbox group credentials", () => {
  const fresh = { orgId: "org-1", gatewayId: null, revision: 0, productId: 7, secrets: keys };
  it("encrypts once for the group without a merchant and never calls production", async () => {
    state.rpc.mockResolvedValueOnce({ data: { gateways: [] }, error: null });
    await expect(saveSandboxGroup("owner", fresh, local)).resolves.toEqual({ id: "gw-1" });
    expect(state.encrypt).toHaveBeenCalledExactlyOnceWith(keys, "org-1");
    expect(state.rpc).toHaveBeenLastCalledWith("_pg_save", {
      _actor: "owner",
      _org: "org-1",
      _id: null,
      _cipher: "fresh-cipher-0123456789abcdef",
      _config: { ...cpayGatewayConfig(), sandboxProductId: 7 },
    });
    expect(JSON.stringify(state.rpc.mock.calls)).not.toContain(keys.secretKey);
  });
  it("blocks production, duplicate setup, stale revisions and different products", async () => {
    await expect(saveSandboxGroup("owner", fresh, "https://app.kalmalki.com")).rejects.toThrow();
    expect(state.rpc).not.toHaveBeenCalled();
    const current = {
      id: "gw-1",
      revision: 3,
      config: { environment: "test" },
      merchants: [{ product_id: 7 }],
    };
    state.rpc.mockResolvedValue({ data: { gateways: [current] }, error: null });
    for (const x of [
      fresh,
      { ...fresh, gatewayId: "gw-1", revision: 2 },
      { ...fresh, gatewayId: "gw-1", revision: 3, productId: 8 },
    ])
      await expect(saveSandboxGroup("owner", x, local)).rejects.toThrow();
    expect(state.encrypt).not.toHaveBeenCalled();
  });
  it("retains blank keys on rotation and limits credential changes to the selected group", async () => {
    const update = {
      ...fresh,
      gatewayId: "gw-1",
      revision: 3,
      secrets: { secretKey: "rotated", productKey: "", tokenKey: "" },
    };
    const current = { id: "gw-1", revision: 3, config: { environment: "test" }, merchants: [] };
    state.rpc.mockImplementation(async (name: string) => {
      if (name === "_cpay_workspace") return { data: { gateways: [current] }, error: null };
      if (name === "_pg_save") return { data: current.id, error: null };
      throw new Error("Unexpected RPC");
    });
    state.gateway.mockResolvedValue(saved({ sandboxProductId: 7 }));
    await expect(
      saveSandboxGroup("owner", { ...update, orgId: "foreign" }, local),
    ).rejects.toThrow();
    await expect(saveSandboxGroup("owner", update, local)).resolves.toEqual({ id: current.id });
    expect(state.encrypt).toHaveBeenCalledExactlyOnceWith(
      { ...keys, secretKey: "rotated" },
      "org-1",
    );
  });
  it("authenticates without a merchant only for a saved central product and preserves school checks", async () => {
    state.gateway.mockResolvedValue(saved({ sandboxProductId: 7 }));
    state.merchants.mockResolvedValue({ data: [], error: null });
    const transport = vi.fn<typeof fetch>(async (_url, init) => tokenResponse(init!));
    await cpayGenerateToken("gw-1", undefined, transport);
    expect(JSON.parse(String(transport.mock.calls[0]![1]?.body)).ProductId).toBe(7);
    await expect(cpayGenerateToken("gw-1", "missing", transport)).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("saves a merchant through its scoped RPC without re-encrypting or overwriting the central connection", async () => {
    state.gateway.mockResolvedValue(saved({ sandboxProductId: 7 }));
    const data = {
      orgId: "org-1",
      gatewayId: "gw-1",
      schoolId: "s1",
      merchantId: 9,
      productId: 7,
      merchantName: "",
      merchantEmail: "",
      merchantPhone: "",
      secrets: { secretKey: "", productKey: "", tokenKey: "" },
    };
    await cpaySaveConfiguration("owner", data, local);
    await expect(
      cpaySaveConfiguration("owner", { ...data, secrets: keys }, local),
    ).rejects.toThrow();
    await expect(
      cpaySaveConfiguration("owner", { ...data, productId: 8 }, local),
    ).rejects.toThrow();
    expect(state.rpc).toHaveBeenCalledExactlyOnceWith(
      "_cpay_test_merchant_save_v2",
      expect.objectContaining({ _school: "s1", _gateway: "gw-1", _product: 7, _merchant: 9 }),
    );
    expect(state.encrypt).not.toHaveBeenCalled();
  });
});
describe("C-Pay management model", () => {
  it("fits the existing gateway shape, stays Sandbox and can never be activated through the generic path", () => {
    const c = gatewaySchema.parse(cpayGatewayConfig());
    expect(c.environment).toBe("test");
    expect(c.simulated).toBe(false);
    expect(c.verification).toBe("unsupported");
    expect(c.baseUrl).toBe("https://cpay-stg.classera.com");
    expect([c.createPath, c.queryPath, c.connectionPath]).toEqual([
      "/api/PaymentOrder/",
      "/api/PaymentInquiry/",
      "/api/GenerateToken",
    ]);
    expect(cpayGatewayConfig().signatureProfile).toBe("cpay-hmac-sha256-hex64");
  });
  it("offers only the cpay.kalmalki.com test receivers, never the production host", () => {
    expect(CPAY_CALLBACK_URL).toBe(
      "https://cpay.kalmalki.com/api/public/payments/cpay-test/callback",
    );
    expect(CPAY_WEBHOOK_URL).toBe(
      "https://cpay.kalmalki.com/api/public/payments/cpay-test/webhook",
    );
    expect(CPAY_CALLBACK_URL + CPAY_WEBHOOK_URL).not.toContain("app.kalmalki.com");
  });
  it("needs the three documented keys and separates payment, refund and reconciliation states", () => {
    const g = {
      credentials: { secretKey: true, productKey: true, tokenKey: false },
    } as CpayGateway;
    expect(cpayCredentialsReady(g)).toBe(false);
    expect(
      cpayCredentialsReady({
        ...g,
        credentials: { ...g.credentials!, tokenKey: true },
      }),
    ).toBe(true);
    expect(cpayCredentialsReady(undefined)).toBe(false);
    const op = (status: CpayOperation["status"], collection_id: string | null) =>
      cpayOperationState({ status, collection_id } as CpayOperation);
    expect([op("paid", "c1"), op("paid", null), op("pending", null), op("failed", null)]).toEqual([
      "matched",
      "review",
      "pending",
      "failed",
    ]);
  });
});

describe("C-Pay documented GenerateToken connection test", () => {
  it("sends nothing while a required key or merchant is missing", async () => {
    const transport = vi.fn<typeof fetch>();
    state.gateway.mockResolvedValue(saved({}, { ...keys, secretKey: "" }));
    await expect(cpayGenerateToken("gw-1", undefined, transport)).rejects.toThrow("غير مكتملة");
    state.gateway.mockResolvedValue(saved());
    state.merchants.mockResolvedValue({ data: [], error: null });
    await expect(cpayGenerateToken("gw-1", undefined, transport)).rejects.toThrow("اربط تاجر");
    expect(transport).not.toHaveBeenCalled();
  });
  it("signs type 1 with the product key and accepts only the GUID-matched signed type 2 answer", async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockImplementation(async (_u, init) => tokenResponse(init));
    const r = await cpayGenerateToken("gw-1", undefined, transport);
    expect(r.accessToken).toBe("3|synthetic-access-token");
    const [url, init] = transport.mock.calls[0]!;
    const h = new Headers(init?.headers);
    expect(url).toBe("https://cpay-stg.classera.com/api/GenerateToken");
    expect(h.get("MessageTypeId")).toBe("1");
    expect(init?.redirect).toBe("manual");
    expect(JSON.parse(String(init?.body))).toEqual({
      ProductId: 7,
      SecretKey: keys.secretKey,
    });
    expect(cpayVerify(String(init?.body), h.get("Signature"), keys.productKey)).toBe(true);
  });
  it.each([
    ["forged signature", { Signature: "a".repeat(64) }, "التوقيع"],
    ["another GUID", { GUID: "other" }, "المعرّف"],
    ["example type 26", { MessageTypeId: "26" }, "المعرّف"],
    ["invalid credentials code", { ErrorCode: "8" }, "رمز الخطأ 8"],
  ])("refuses %s", async (_name, change, message) => {
    const transport = vi
      .fn<typeof fetch>()
      .mockImplementation(async (_u, init) => tokenResponse(init, change));
    await expect(cpayGenerateToken("gw-1", undefined, transport)).rejects.toThrow(message);
  });
  it("refuses a non-C-Pay gateway and a redirect without following it", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 302 }));
    await expect(cpayGenerateToken("gw-1", undefined, transport)).rejects.toThrow("رفض");
    expect(transport).toHaveBeenCalledTimes(1);
    state.gateway.mockResolvedValue(saved({ provider: "other" }));
    await expect(cpayGenerateToken("gw-1", undefined, transport)).rejects.toThrow("غير متاحة");
  });
  it("records a failed test without throwing, and a passed test only on the tested revision", async () => {
    const bad = vi.fn<typeof fetch>().mockRejectedValue(new Error("private network detail"));
    const failed = await cpayRunConnectionTest("owner", "org-1", "gw-1", local, bad);
    expect(failed).toEqual({
      ok: false,
      text: "تعذّر الوصول إلى خادم C-Pay التجريبي",
    });
    expect(state.update).toHaveBeenLastCalledWith(expect.objectContaining({ last_test_ok: false }));
    expect(JSON.stringify(state.update.mock.calls)).not.toContain("private network detail");
    const good = vi.fn<typeof fetch>().mockImplementation(async (_u, init) => tokenResponse(init));
    expect(await cpayRunConnectionTest("owner", "org-1", "gw-1", local, good)).toEqual({
      ok: true,
      text: "",
    });
    expect(state.rpc).toHaveBeenLastCalledWith(
      "_cpay_test_event",
      expect.objectContaining({ _event: "cpay_connection_test_passed" }),
    );
    await expect(
      cpayRunConnectionTest("owner", "foreign-org", "gw-1", local, good),
    ).rejects.toThrow("غير مصرح");
  });
});

describe("C-Pay saved configuration and workspace reads", () => {
  const input = {
    orgId: "org-1",
    gatewayId: "gw-1" as string | null,
    schoolId: "s1",
    merchantId: 1,
    productId: 7,
    merchantName: "تاجر",
    merchantEmail: "",
    merchantPhone: "",
    secrets: { secretKey: "", productKey: "", tokenKey: "" },
  };
  it("keeps the stored ciphertext when no key is typed, so a merchant edit never resets the tested revision", async () => {
    await cpaySaveConfiguration("owner", input, local);
    expect(state.encrypt).not.toHaveBeenCalled();
    expect(state.rpc).toHaveBeenCalledWith(
      "_cpay_test_config_save",
      expect.objectContaining({
        _cipher: "existing-cipher-0123456789",
        _actor: "owner",
        _merchant: 1,
      }),
    );
  });
  it("merges one new key with the saved ones and encrypts on the server", async () => {
    await cpaySaveConfiguration(
      "owner",
      { ...input, secrets: { ...input.secrets, tokenKey: "new-token" } },
      local,
    );
    expect(state.encrypt).toHaveBeenCalledWith({ ...keys, tokenKey: "new-token" }, "org-1");
    expect(state.rpc).toHaveBeenCalledWith(
      "_cpay_test_config_save",
      expect.objectContaining({ _cipher: "fresh-cipher-0123456789abcdef" }),
    );
  });
  it("first setup encrypts even partial keys and never sends them to the database in clear", async () => {
    await cpaySaveConfiguration(
      "owner",
      {
        ...input,
        gatewayId: null,
        secrets: { ...input.secrets, secretKey: "only-secret" },
      },
      local,
    );
    expect(state.gateway).not.toHaveBeenCalled();
    expect(JSON.stringify(state.rpc.mock.calls)).not.toContain("only-secret");
  });
  it("refuses another organization's gateway and maps a locked merchant to a clear message", async () => {
    await expect(
      cpaySaveConfiguration("owner", { ...input, orgId: "foreign" }, local),
    ).rejects.toThrow("غير مصرح");
    state.rpc.mockResolvedValue({
      data: null,
      error: { message: "cpay_test_mapping_locked" },
    });
    await expect(cpaySaveConfiguration("owner", input, local)).rejects.toThrow(
      "بعد ارتباط طلبات دفع",
    );
  });
  it("reads the pinned VPS workspace without decrypting, probing, saving, or returning checkout links", async () => {
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
    vi.stubEnv("RIKAZ_PUBLIC_ORIGIN", "https://app.kalmalki.com");
    vi.stubEnv("SUPABASE_URL", "http://local-gateway.invalid");
    vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN", "http://local-gateway.invalid");
    const url = "https://app.kalmalki.com/_serverFn/example";
    state.rpc.mockResolvedValueOnce({
      data: {
        gateways: [
          {
            id: "g1",
            config: { environment: "test", unexpected: "private-marker" },
            credential_cipher: "private-marker",
            merchants: [],
          },
        ],
        operations: [{ checkout_url: "private-marker" }],
        schools: [],
        counts: {},
        notifications: [],
        events: [],
      },
      error: null,
    });
    const result = await cpayWorkspaceRead("owner", "org-1", url);
    expect(result.access).toBe("production-read");
    expect(JSON.stringify(result)).not.toContain("private-marker");
    expect(state.gateway).not.toHaveBeenCalled();
    expect(state.rpc).toHaveBeenCalledExactlyOnceWith("_cpay_workspace", {
      _actor: "owner",
      _org: "org-1",
    });
    const transport = vi.fn<typeof fetch>();
    await expect(cpayCheckReceivers(url, transport)).rejects.toThrow("Test environment only");
    await expect(cpayRunConnectionTest("owner", "org-1", "g1", url, transport)).rejects.toThrow(
      "Test environment only",
    );
    await expect(cpaySaveConfiguration("owner", input, url)).rejects.toThrow(
      "Test environment only",
    );
    const { cpayInquire } = await import("@/lib/cpay-management.server");
    await expect(cpayInquire("org-1", "req-1", url)).rejects.toThrow("Test environment only");
    expect(transport).not.toHaveBeenCalled();
    expect(state.rpc).toHaveBeenCalledTimes(1);
    vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
    await expect(cpayWorkspaceRead("owner", "org-1", url)).rejects.toThrow("Unidentified");
    vi.stubEnv("SUPABASE_URL", "https://wrong.invalid");
    await expect(cpayWorkspaceRead("owner", "org-1", url)).rejects.toThrow("Unidentified");
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });
  it("returns key presence only", async () => {
    state.rpc.mockResolvedValue({
      data: {
        gateways: [{ id: "gw-1" }],
        schools: [],
        counts: {},
        operations: [],
        notifications: [],
        events: [],
      },
      error: null,
    });
    const data = await cpayWorkspaceRead("owner", "org-1", local);
    expect(data.gateways[0]?.credentials).toEqual({
      secretKey: true,
      productKey: true,
      tokenKey: true,
    });
    expect(data.gateways[0]?.receiverBound).toBe(true);
    expect(data.runtime?.gatewayConfigured).toBe(true);
    expect(JSON.stringify(data)).not.toMatch(/synthetic-(secret|product|token)|existing-cipher/);
    expect(state.rpc).toHaveBeenCalledWith("_cpay_workspace", {
      _actor: "owner",
      _org: "org-1",
    });
  });
  it("is refused on the production host and runtime before any read", async () => {
    await expect(
      cpayWorkspaceRead("owner", "org-1", "https://app.kalmalki.com/_serverFn/x"),
    ).rejects.toThrow();
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
    await expect(cpaySaveConfiguration("owner", input, local)).rejects.toThrow();
    await expect(cpayCheckReceivers(local)).rejects.toThrow();
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("probes only the two fixed receivers and reports an unpublished host as unreachable", async () => {
    const down = vi.fn<typeof fetch>().mockRejectedValue(new Error("ENOTFOUND"));
    expect(await cpayCheckReceivers(local, down)).toMatchObject({
      callback: { reachable: false, status: null },
      webhook: { reachable: false, status: null },
    });
    expect(down.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([
      [CPAY_CALLBACK_URL, "GET"],
      [CPAY_WEBHOOK_URL, "POST"],
    ]);
    const up = vi.fn<typeof fetch>().mockImplementation(
      async (u) =>
        new Response("x", {
          status: String(u).endsWith("callback") ? 400 : 503,
        }),
    );
    expect(await cpayCheckReceivers(local, up)).toMatchObject({
      callback: { reachable: true, status: 400 },
      webhook: { reachable: true, status: 503 },
    });
  });
});

describe("C-Pay management SQL on the installed migrations", () => {
  let db: PGlite;
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const org = id(1),
    foreign = id(2),
    owner = id(3),
    outsider = id(4),
    school = id(5),
    school2 = id(6),
    student = id(7),
    obligation = id(9);
  const config = (over: Record<string, unknown> = {}) =>
    JSON.stringify({ ...cpayGatewayConfig(), ...over });
  const save = (
    o: {
      actor?: string;
      gateway?: string | null;
      cfg?: string;
      cipher?: string;
      school?: string;
      merchant?: number;
      product?: number;
      name?: string;
    } = {},
  ) =>
    db.query<{ v: string }>(
      "select public._cpay_test_config_save($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11) v",
      [
        o.actor ?? owner,
        org,
        o.gateway ?? null,
        o.cfg ?? config(),
        o.cipher ?? "cipher-0123456789-abcdefgh",
        o.school ?? school,
        o.merchant ?? 11,
        o.product ?? 7,
        o.name ?? "تاجر الاختبار",
        "merchant@example.test",
        "+966500000000",
      ],
    );
  const one = async <T>(sql: string, args: unknown[] = []) =>
    (await db.query<T>(sql, args)).rows[0]!;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE TABLE organizations(id uuid PRIMARY KEY);
      CREATE TABLE schools(id uuid PRIMARY KEY,org_id uuid,is_active boolean,name text,kind text DEFAULT 'school');
      CREATE TABLE students(id uuid PRIMARY KEY,school_id uuid,full_name text,csmart_no text,student_no text);
      CREATE TABLE sf_obligations(id uuid PRIMARY KEY,student_id uuid,school_id uuid,status text,kind text);
      CREATE TABLE sf_collections(id uuid PRIMARY KEY,details jsonb);
      CREATE TABLE profiles(id uuid PRIMARY KEY,full_name text);
      CREATE TABLE qa_owners(org_id uuid,user_id uuid);
      CREATE FUNCTION is_org_owner(_org uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$SELECT exists(SELECT 1 FROM qa_owners WHERE org_id=_org AND user_id=auth.uid())$$;
      CREATE FUNCTION is_guardian_of(_student uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
      CREATE FUNCTION section_enabled(_org uuid,_section text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
      CREATE FUNCTION _sf_balance(_id uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"remaining":100}'::jsonb$$;
      CREATE FUNCTION sf_collect(_student uuid,_key uuid,_body jsonb) RETURNS uuid LANGUAGE sql AS $$SELECT _key$$;
    `);
    for (const file of [
      "20261205211428_4b25861a-8e19-4d32-8936-b9090e612dc5.sql",
      "20261205211747_e268d26b-c59e-4099-88b5-79d50681b8a1.sql",
      "20261205212355_ed350d7c-c201-41e8-a82b-30cbaa58d158.sql",
      "20261222103016_89322e18-8e64-4640-ba65-746dcd450280.sql",
      "20261222103147_b95bc979-8e19-4cad-82df-4d18fa813ded.sql",
      "20261222103815_9582b4cc-074e-4263-97f9-bde07225f74a.sql",
      "20261222113404_f800b1d9-58c6-4b48-a7bc-f4bf0368da61.sql",
      "20261222113520_6448fac0-8f6a-46e5-91f7-3b46e2e6ab93.sql",
      "20261222114517_88a6379e-1930-4163-b984-39a4e47af4f3.sql",
      "20261222141915_2e6dd4fa-fe28-4731-ba63-a63df6393184.sql",
      "20261222142127_6e5ea112-3a02-421d-9465-7eff729ad5b5.sql",
    ])
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    await db.query("insert into organizations values($1),($2)", [org, foreign]);
    await db.query(
      "insert into schools(id,org_id,is_active,name) values($1,$3,true,'مدرسة أ'),($2,$3,true,'مدرسة ب'),($4,$5,true,'مدرسة خارجية')",
      [school, school2, org, id(20), foreign],
    );
    await db.query("insert into qa_owners values($1,$2)", [org, owner]);
    await db.query("insert into profiles values($1,'مدير النظام')", [owner]);
    await db.query("insert into students values($1,$2,'طالب اصطناعي','9001','0001')", [
      student,
      school,
    ]);
    await db.query("insert into sf_obligations values($1,$2,$3,'pending','tuition')", [
      obligation,
      student,
      school,
    ]);
  }, 60000);
  afterAll(async () => {
    await db.close();
  });

  it("isolates group keys and two merchants using the existing Sandbox RPCs", async () => {
    await db.exec("begin");
    try {
      const sql = "select public._pg_save($1,$2,null,$3::jsonb,$4) as id";
      const cipher = "cipher-0123456789-abcdefgh";
      const created = await one<{ id: string }>(sql, [
        owner,
        org,
        config({ sandboxProductId: 7 }),
        cipher,
      ]);
      const merchant = "select public._cpay_test_merchant_save_v2($1,$2,$3,$4,7,'','','')";
      for (const [sid, mid] of [
        [school, 11],
        [school2, 12],
      ])
        await db.query(merchant, [owner, created.id, sid, mid]);
      expect(
        await one("select count(*)::int as n from cpay_test_merchants where gateway_id=$1", [
          created.id,
        ]),
      ).toEqual({ n: 2 });
      expect(
        await one("select credential_cipher,revision from pg_gateways where id=$1", [created.id]),
      ).toEqual({ credential_cipher: cipher, revision: 1 });
      expect(await one("select count(*)::int as n from pg_school_gateways")).toEqual({ n: 0 });
      await expect(db.query(merchant, [owner, created.id, id(20), 13])).rejects.toThrow();
    } finally {
      await db.exec("rollback");
    }
  });
  let gateway = "";
  it("the owner saves a Sandbox setup with its first merchant, audited, without enabling any school", async () => {
    gateway = (await save()).rows[0]!.v;
    const g = await one<{ provider: string; revision: number; cipher: string }>(
      "select config->>'provider' provider,revision,credential_cipher cipher from pg_gateways where id=$1",
      [gateway],
    );
    expect(g).toEqual({
      provider: "cpay",
      revision: 1,
      cipher: "cipher-0123456789-abcdefgh",
    });
    expect((await one<{ n: number }>("select count(*)::int n from pg_school_gateways")).n).toBe(0);
    expect(
      (
        await db.query<{ event: string }>("select event from pg_events order by created_at,event")
      ).rows
        .map((r) => r.event)
        .sort(),
    ).toEqual(["cpay_configuration_saved", "cpay_test_merchant_bound"]);
    expect(
      await one("select merchant_name,merchant_email,merchant_phone from cpay_test_merchants"),
    ).toEqual({
      merchant_name: "تاجر الاختبار",
      merchant_email: "merchant@example.test",
      merchant_phone: "+966500000000",
    });
  });
  it.each([
    ["a non-owner", { actor: outsider }],
    ["a production environment", { cfg: config({ environment: "production" }) }],
    ["another provider", { cfg: config({ provider: "other" }) }],
    ["another API address", { cfg: config({ baseUrl: "https://example.test" }) }],
    ["a school of another organization", { school: id(20), merchant: 99 }],
  ])("refuses %s", async (_n, change) => {
    await expect(save({ gateway: null, ...change })).rejects.toThrow();
  });
  it("re-saving unchanged keys keeps the revision; a merchant detail edit is stored", async () => {
    await save({ gateway, name: "اسم معدّل" });
    expect(
      await one(
        "select revision,(select merchant_name from cpay_test_merchants where gateway_id=g.id) n from pg_gateways g where id=$1",
        [gateway],
      ),
    ).toEqual({ revision: 1, n: "اسم معدّل" });
  });
  it("changed keys bump the revision and clear the previous test result", async () => {
    await db.query("update pg_gateways set last_test_ok=true,last_test_at=now() where id=$1", [
      gateway,
    ]);
    await save({ gateway, cipher: "cipher-rotated-0123456789" });
    expect(
      await one("select revision,last_test_ok,last_test_at from pg_gateways where id=$1", [
        gateway,
      ]),
    ).toEqual({ revision: 2, last_test_ok: false, last_test_at: null });
  });
  it("one merchant id cannot serve two schools; a second school gets its own merchant", async () => {
    await expect(
      save({
        gateway,
        cipher: "cipher-rotated-0123456789",
        school: school2,
        merchant: 11,
      }),
    ).rejects.toThrow("already_linked");
    await save({
      gateway,
      cipher: "cipher-rotated-0123456789",
      school: school2,
      merchant: 12,
    });
    expect(
      (
        await one<{ n: number }>(
          "select count(*)::int n from cpay_test_merchants where gateway_id=$1",
          [gateway],
        )
      ).n,
    ).toBe(2);
  });
  it("locks merchant and product ids once a payment order is bound, but still allows contact edits", async () => {
    const request = id(30);
    await db.query(
      "insert into pg_requests(id,org_id,school_id,student_id,obligation_id,gateway_id,gateway_revision,guardian_id,amount,request_key,transaction_id) values($1,$2,$3,$4,$5,$6,2,$7,100,$8,'555')",
      [request, org, school, student, obligation, gateway, id(31), id(32)],
    );
    await db.query(
      "insert into cpay_test_orders(request_id,gateway_id,merchant_id,invoice_no,order_id,gateway_revision) values($1,$2,11,'INV1',555,2)",
      [request, gateway],
    );
    await expect(
      save({ gateway, cipher: "cipher-rotated-0123456789", merchant: 13 }),
    ).rejects.toThrow("mapping_locked");
    await save({
      gateway,
      cipher: "cipher-rotated-0123456789",
      name: "اسم بعد الطلب",
    });
    // Keys cannot be rotated under a pending payment: the existing gateway guard refuses first.
    await expect(save({ gateway, cipher: "cipher-third-0123456789abc" })).rejects.toThrow(
      "عطّل البوابة",
    );
    expect(
      (await one<{ revision: number }>("select revision from pg_gateways where id=$1", [gateway]))
        .revision,
    ).toBe(2);
    expect(
      (
        await one<{ n: string }>(
          "select merchant_name n from cpay_test_merchants where school_id=$1",
          [school],
        )
      ).n,
    ).toBe("اسم بعد الطلب");
  });
  it("the owner reads merchants, payments and audit with no ciphertext; others are refused", async () => {
    const w = (
      await one<{ w: Record<string, unknown> }>("select public._cpay_workspace($1,$2) w", [
        owner,
        org,
      ])
    ).w as {
      gateways: Record<string, unknown>[];
      counts: Record<string, number>;
      operations: Record<string, unknown>[];
      events: { actor: string }[];
      schools: unknown[];
    };
    expect(JSON.stringify(w)).not.toMatch(/cipher-rotated|credential_cipher/);
    expect(w.counts).toMatchObject({
      total: 1,
      pending: 1,
      paid: 0,
      matched: 0,
    });
    expect(w.operations[0]).toMatchObject({
      student_name: "طالب اصطناعي",
      student_number: "9001",
      invoice_no: "INV1",
      order_id: 555,
      school_name: "مدرسة أ",
      fee_kind: "tuition",
    });
    expect((w.gateways[0]!["merchants"] as { active: boolean }[]).every((m) => !m.active)).toBe(
      true,
    );
    expect(w.schools).toHaveLength(2);
    expect(w.events.some((e) => e.actor === "مدير النظام")).toBe(true);
    await expect(
      db.query("select public._cpay_workspace($1,$2)", [outsider, org]),
    ).rejects.toThrow();
    await expect(
      db.query("select public._cpay_workspace($1,$2)", [owner, foreign]),
    ).rejects.toThrow();
    await expect(db.query("select public._cpay_workspace(null,$1)", [org])).rejects.toThrow();
  });
  it("audit events need the owner and a C-Pay gateway", async () => {
    await db.query("select public._cpay_test_event($1,$2,'cpay_connection_test_passed')", [
      owner,
      gateway,
    ]);
    await expect(
      db.query("select public._cpay_test_event($1,$2,'x')", [outsider, gateway]),
    ).rejects.toThrow();
  });
  it.each(["anon", "authenticated"])(
    "%s cannot call any C-Pay management function or read its tables",
    async (role) => {
      const calls = [
        ["select public._cpay_workspace($1,$2)", [owner, org]],
        ["select public._cpay_workspace_read($1)", [org]],
        ["select public._cpay_test_event($1,$2,'x')", [owner, gateway]],
        ["select * from cpay_test_merchants", []],
        [
          "select public._cpay_test_merchant_save_v2($1,$2,$3,1,1,'','','')",
          [owner, gateway, school],
        ],
      ] as const;
      for (const [sql, args] of calls) {
        await db.exec(`SET ROLE ${role}`);
        try {
          await expect(db.query(sql, [...args])).rejects.toThrow(/permission denied/);
        } finally {
          await db.exec("RESET ROLE");
        }
      }
      await db.exec(`SET ROLE ${role}`);
      try {
        await expect(save({ gateway })).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec("RESET ROLE");
      }
    },
  );

  it("keeps production merchant revisions, probe results and authority isolated from payment activation", async () => {
    await db.exec(
      "ALTER TABLE pg_gateways ADD COLUMN live_verified_revision integer; ALTER TABLE pg_events ADD COLUMN details jsonb NOT NULL DEFAULT '{}'::jsonb;",
    );
    await db.exec(
      readFileSync("supabase/vps-migrations/20261225010000_cpay_merchant_profiles.sql", "utf8"),
    );
    const call = (action: string, rev: number, who = owner, where = school, merchant = 582) =>
      db.query<{ result: { id: string; revision: number } }>(
        "select _cpay_merchant_setup($1,$2,$3,$4,$5,$6,$7,$8) result",
        [who, org, where, rev, action, merchant, 711, "synthetic".repeat(8)],
      );
    for (const role of ["anon", "authenticated"]) {
      await db.exec("SET ROLE " + role);
      try {
        await expect(call("save", 0)).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec("RESET ROLE");
      }
    }
    await expect(call("save", 0, outsider)).rejects.toThrow("cpay_access");
    await expect(call("save", 0, owner, id(20))).rejects.toThrow("cpay_scope");
    const first = (await call("save", 0)).rows[0]!.result;
    expect(first.revision).toBe(1);
    await expect(call("save", 0)).rejects.toThrow("cpay_stale");
    await expect(call("save", 0, owner, school2)).rejects.toThrow(/duplicate key/);
    await expect(call("passed", 1)).rejects.toThrow("cpay_stale");
    await call("probe", 1);
    await call("passed", 1);
    await expect(call("probe", 1)).rejects.toThrow("cpay_wait");
    await expect(
      db.query("update pg_gateways set config='{}' where id=$1", [first.id]),
    ).rejects.toThrow("cpay_profile_locked");
    await expect(
      db.query("update pg_gateways set live_verified_revision=1 where id=$1", [first.id]),
    ).rejects.toThrow("cpay_profile_locked");
    await call("save", 1);
    expect(
      await one(
        "select revision,last_test_ok,live_verified_revision from pg_gateways where id=$1",
        [first.id],
      ),
    ).toEqual({ revision: 2, last_test_ok: false, live_verified_revision: null });
    expect(
      await one("select count(*)::int n from pg_school_gateways where gateway_id=$1", [first.id]),
    ).toEqual({ n: 0 });
    expect(
      await one("select count(*)::int n from pg_requests where gateway_id=$1", [first.id]),
    ).toEqual({ n: 0 });
    expect(
      await one("select count(*)::int n from pg_events where gateway_id=$1", [first.id]),
    ).toEqual({ n: 4 });
  });
});

it("only recognizes the isolated test transport and expected empty-request rejection", async () => {
  for (const [status, mode, confirmed] of [
    [400, "unpaired-test-transport", true],
    [400, "", false],
    [503, "unpaired-test-transport", false],
    [302, "", false],
  ] as const) {
    const mock = vi
      .fn<typeof fetch>()
      .mockImplementation(
        async () => new Response(null, { status, headers: { "X-Rikaz-Cpay-Mode": mode } }),
      );
    const r = await probeCpayTestPaths(mock);
    expect([r.callback.confirmed, r.webhook.confirmed]).toEqual([confirmed, confirmed]);
    expect(mock.mock.calls.map(([url, i]) => [url, i?.method, i?.redirect, i?.body])).toEqual([
      [CPAY_CALLBACK_URL, "GET", "manual", undefined],
      [CPAY_WEBHOOK_URL, "POST", "manual", "{}"],
    ]);
  }
});
