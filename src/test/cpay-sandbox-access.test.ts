// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  scope: vi.fn(),
  admin: vi.fn(),
  gateway: vi.fn(),
  recover: vi.fn(),
  environment: vi.fn(),
  middleware: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      middleware: (value: unknown) => {
        state.middleware(value);
        return chain;
      },
      inputValidator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: "required-auth-middleware",
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("http://localhost:8080"),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: state.admin },
}));
vi.mock("@/lib/payment-gateway.server", () => ({
  gateway: state.gateway,
  paymentRequest: async () => ({ org_id: "synthetic-org" }),
}));
vi.mock("@/lib/cpay-management.server", () => ({
  cpayInquire: state.recover,
  cpayWorkspaceRead: async () => ({
    gateways: [
      { credentials: { productKey: true, tokenKey: true, secretKey: true }, receiverBound: true },
    ],
  }),
}));
vi.mock("@/lib/cpay-test.server", () => ({
  cpayTestEnvironment: state.environment,
  cpayRecoverRequest: state.recover,
  cpaySettings: () => ({
    productKey: "synthetic-private-product",
    token: "synthetic-token",
  }),
}));
import {
  saveCpaySandboxMerchant,
  inquireCpaySandboxPayment,
  cpaySandboxReadiness,
} from "@/lib/cpay-sandbox.functions";
type Handler = (input: {
  data: Record<string, unknown>;
  context: { userId: string; supabase: { rpc: typeof state.scope } };
}) => Promise<unknown>;
const call = (fn: unknown, data: Record<string, unknown>) =>
  (fn as Handler)({
    data,
    context: { userId: "synthetic-owner", supabase: { rpc: state.scope } },
  });
const merchant = {
  orgId: "synthetic-org",
  gatewayId: "synthetic-gateway",
  schoolId: "synthetic-school",
  merchantId: 1,
  productId: 7,
};
beforeEach(() => {
  state.scope.mockReset();
  state.admin.mockReset();
  state.gateway.mockReset();
  state.recover.mockReset();
  state.environment.mockReset();
  state.scope.mockResolvedValue({ data: true, error: null });
  state.admin.mockResolvedValue({ data: null, error: null });
  state.gateway.mockResolvedValue({ row: { org_id: "synthetic-org" } });
  state.recover.mockResolvedValue({ status: "paid", duplicate: false });
});
describe("C-Pay authenticated server-handler authority (framework middleware is recorded, not simulated sign-in)", () => {
  it("all entry points register the existing session middleware", () => {
    expect(state.middleware).toHaveBeenCalledTimes(3);
    expect(state.middleware).toHaveBeenCalledWith(["required-auth-middleware"]);
  });
  it("only the authorized owner configures merchant school binding", async () => {
    expect(await call(saveCpaySandboxMerchant, merchant)).toEqual({
      saved: true,
    });
    expect(state.admin).toHaveBeenCalledWith("_cpay_test_merchant_save", {
      _actor: "synthetic-owner",
      _gateway: "synthetic-gateway",
      _school: "synthetic-school",
      _merchant: 1,
      _product: 7,
    });
  });
  it("nonowner never reaches the privileged setup", async () => {
    state.scope.mockResolvedValue({ data: false, error: null });
    await expect(call(saveCpaySandboxMerchant, merchant)).rejects.toThrow("غير مصرح");
    expect(state.admin).not.toHaveBeenCalled();
  });
  it("another organization gateway cannot be configured", async () => {
    state.gateway.mockResolvedValue({ row: { org_id: "foreign-org" } });
    await expect(call(saveCpaySandboxMerchant, merchant)).rejects.toThrow("غير مصرح");
    expect(state.admin).not.toHaveBeenCalled();
  });
  it("school binding refusal is not reported as saved", async () => {
    state.admin.mockResolvedValue({
      error: { message: "synthetic-private-error" },
      data: null,
    });
    await expect(call(saveCpaySandboxMerchant, merchant)).rejects.toThrow("تعذر حفظ");
  });
  it("Inquiry uses the unchanged request-read permission before provider traffic", async () => {
    expect(await call(inquireCpaySandboxPayment, { requestId: "synthetic-request" })).toMatchObject(
      { status: "paid" },
    );
    expect(state.scope).toHaveBeenCalledWith("pg_request_get", {
      _request: "synthetic-request",
    });
    expect(state.recover).toHaveBeenCalledWith(
      "synthetic-org",
      "synthetic-request",
      "http://localhost:8080/",
    );
  });
  it("revoked request access prevents Inquiry and collection", async () => {
    state.scope.mockResolvedValue({
      error: { message: "refused" },
      data: null,
    });
    await expect(call(inquireCpaySandboxPayment, { requestId: "foreign-request" })).rejects.toThrow(
      "غير مصرح",
    );
    expect(state.recover).not.toHaveBeenCalled();
  });
  it("production environment refusal prevents setup and Inquiry", async () => {
    state.environment.mockImplementation(() => {
      throw new Error("Test only");
    });
    await expect(call(saveCpaySandboxMerchant, merchant)).rejects.toThrow("Test only");
    await expect(
      call(inquireCpaySandboxPayment, { requestId: "synthetic-request" }),
    ).rejects.toThrow("Test only");
    expect(state.admin).not.toHaveBeenCalled();
    expect(state.recover).not.toHaveBeenCalled();
  });
  it("readiness returns presence only, never provider keys", async () => {
    const result = await call(cpaySandboxReadiness, { orgId: "synthetic-org" });
    expect(result).toMatchObject({
      productKeyReady: true,
      tokenReady: true,
    });
    expect(JSON.stringify(result)).not.toContain("synthetic-private");
  });
  it("nonowner cannot inspect secret readiness", async () => {
    state.scope.mockResolvedValue({ data: false, error: null });
    await expect(call(cpaySandboxReadiness, { orgId: "synthetic-org" })).rejects.toThrow(
      "غير مصرح",
    );
  });
});
