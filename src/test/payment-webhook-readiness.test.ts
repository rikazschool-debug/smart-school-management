// @vitest-environment node
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultGateway } from "@/lib/payment-gateway";

type Handler = (input: { request: Request }) => Promise<Response>;
const state = vi.hoisted(() => ({
  handler: null as Handler | null,
  gateway: vi.fn(),
  paymentRequest: vi.fn(),
  confirm: vi.fn(),
  environment: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { server: { handlers: { POST: Handler } } }) => {
    state.handler = options.server.handlers.POST;
    return options;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/payment-gateway.server", async (original) => {
  const actual = await original<typeof import("@/lib/payment-gateway.server")>();
  return {
    ...actual,
    paymentEnvironment: state.environment,
    productionEnvironment: () => false,
    gateway: state.gateway,
    paymentRequest: state.paymentRequest,
    confirm: state.confirm,
  };
});
import "@/routes/api/public/payments/webhook";

const gatewayId = "00000000-0000-4000-8000-000000000001";
const requestId = "00000000-0000-4000-8000-000000000002";
const syntheticSecret = "synthetic-only-webhook-secret-not-a-provider-key";
const config = { ...defaultGateway, verification: "hmac-sha256" as const };
const payload = () =>
  JSON.stringify({
    reference: requestId,
    transaction_id: "synthetic-tx",
    amount: 100,
    currency: "SAR",
    status: "paid",
  });
async function post(
  raw = payload(),
  signature: string | null = null,
  id: string | null = gatewayId,
) {
  if (!state.handler) throw new Error("Webhook handler not loaded");
  const headers = new Headers({ "Content-Type": "application/json" });
  if (signature !== null) headers.set(config.signatureHeader, signature);
  return state.handler({
    request: new Request(
      "https://receiver.example.org/api/public/payments/webhook" +
        (id === null ? "" : `?gateway=${id}`),
      { method: "POST", headers, body: raw },
    ),
  });
}
const sign = (raw: string, secret = syntheticSecret) =>
  createHmac("sha256", secret).update(raw).digest("hex");
beforeEach(() => {
  vi.clearAllMocks();
  state.environment.mockImplementation(() => undefined);
  state.gateway.mockResolvedValue({
    config,
    credentials: { webhook: syntheticSecret },
  });
  state.paymentRequest.mockResolvedValue({ gateway_id: gatewayId });
  state.confirm.mockResolvedValue({ status: "paid", duplicate: false });
});

describe("existing webhook readiness (synthetic handler requests; not C-Pay protocol certification)", () => {
  it.each([null, "not-a-gateway"])(
    "refuses missing/invalid gateway %s before lookup",
    async (id) => {
      expect((await post(payload(), null, id)).status).toBe(400);
      expect(state.gateway).not.toHaveBeenCalled();
      expect(state.confirm).not.toHaveBeenCalled();
    },
  );
  it.each([null, "bad", "0".repeat(64)])(
    "refuses absent/forged signature %s before payment reads",
    async (signature) => {
      expect((await post(payload(), signature)).status).toBe(401);
      expect(state.paymentRequest).not.toHaveBeenCalled();
      expect(state.confirm).not.toHaveBeenCalled();
    },
  );
  it("refuses a signature generated with another merchant's secret", async () => {
    expect((await post(payload(), sign(payload(), "other-synthetic-merchant-secret"))).status).toBe(
      401,
    );
    expect(state.confirm).not.toHaveBeenCalled();
  });
  it("verifies raw body integrity before parsing or confirming", async () => {
    expect(
      (await post(payload().replace('"amount":100', '"amount":999'), sign(payload()))).status,
    ).toBe(401);
    expect(state.confirm).not.toHaveBeenCalled();
  });
  it("refuses unsupported verification rather than trusting a success status", async () => {
    state.gateway.mockResolvedValue({
      config: { ...config, verification: "unsupported" },
      credentials: {},
    });
    expect((await post(payload(), sign(payload()))).status).toBe(400);
    expect(state.confirm).not.toHaveBeenCalled();
  });
  it("rejects oversized payload before payment reads", async () => {
    const raw = "x".repeat(100001);
    expect((await post(raw, sign(raw))).status).toBe(413);
    expect(state.paymentRequest).not.toHaveBeenCalled();
  });
  it("rejects signed invalid JSON without leaking content", async () => {
    const raw = "not-json-synthetic-private-content";
    const result = await post(raw, sign(raw));
    expect(result.status).toBe(400);
    expect(await result.text()).not.toContain(raw);
    expect(state.confirm).not.toHaveBeenCalled();
  });
  it("refuses signed invalid references before lookup", async () => {
    const raw = JSON.stringify({ reference: "not-a-request", status: "paid" });
    expect((await post(raw, sign(raw))).status).toBe(400);
    expect(state.paymentRequest).not.toHaveBeenCalled();
  });
  it("rejects cross-gateway request ownership", async () => {
    state.paymentRequest.mockResolvedValue({
      gateway_id: "00000000-0000-4000-8000-000000000099",
    });
    expect((await post(payload(), sign(payload()))).status).toBe(400);
    expect(state.confirm).not.toHaveBeenCalled();
  });
  it("delegates a valid signed synthetic notification to the existing canonical confirmer", async () => {
    const result = await post(payload(), sign(payload()));
    expect(result.status).toBe(200);
    expect(await result.text()).toBe("OK");
    expect(state.confirm).toHaveBeenCalledWith(requestId, config, JSON.parse(payload()));
  });
  it("acknowledges the canonical duplicate result without creating a parallel receipt", async () => {
    state.confirm.mockResolvedValue({ status: "paid", duplicate: true });
    expect((await post(payload(), sign(payload()))).status).toBe(200);
    expect(state.confirm).toHaveBeenCalledTimes(1);
  });
  it("does not acknowledge a rejected amount/currency/transaction confirmation", async () => {
    state.confirm.mockRejectedValue(new Error("synthetic-private-confirmation-error"));
    const result = await post(payload(), sign(payload()));
    expect(result.status).toBe(400);
    expect(await result.text()).toBe("Payment confirmation refused");
  });
  it("enforces deployment isolation before loading any gateway", async () => {
    state.environment.mockImplementation(() => {
      throw new Error("wrong deployment");
    });
    expect((await post(payload(), sign(payload()))).status).toBe(400);
    expect(state.gateway).not.toHaveBeenCalled();
    expect(state.confirm).not.toHaveBeenCalled();
  });
});
