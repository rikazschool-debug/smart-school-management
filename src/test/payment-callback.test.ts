// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (input: { request: Request }) => Promise<Response>;
const state = vi.hoisted(() => ({
  get: null as Handler | null,
  post: null as Handler | null,
  paymentRequest: vi.fn(),
  confirm: vi.fn(),
  environment: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { server: { handlers: { GET: Handler; POST: Handler } } }) => {
    state.get = options.server.handlers.GET;
    state.post = options.server.handlers.POST;
    return options;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/payment-gateway.server", async (original) => {
  const actual = await original<typeof import("@/lib/payment-gateway.server")>();
  return {
    ...actual,
    paymentEnvironment: state.environment,
    paymentRequest: state.paymentRequest,
    confirm: state.confirm,
  };
});
import "@/routes/api/public/payments/callback";

const gatewayId = "00000000-0000-4000-8000-000000000001";
const requestId = "00000000-0000-4000-8000-000000000002";
const returnKey = "00000000-0000-4000-8000-000000000003";
const callbackUrl = `https://app.kalmalki.com/api/public/payments/callback?gateway=${gatewayId}&request=${requestId}&state=${returnKey}`;

async function get(url = callbackUrl) {
  if (!state.get) throw new Error("Callback GET handler not loaded");
  return state.get({ request: new Request(url) });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.environment.mockImplementation(() => undefined);
  state.paymentRequest.mockResolvedValue({
    gateway_id: gatewayId,
    request_key: returnKey,
  });
});

describe("payment browser callback (synthetic requests; no provider protocol assumed)", () => {
  it("returns the guardian to the existing finance page without exposing payment data", async () => {
    const result = await get();
    expect(result.status).toBe(303);
    expect(result.headers.get("Location")).toBe("/app/family-finance");
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(result.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(await result.text()).toBe("");
    expect(state.paymentRequest).toHaveBeenCalledWith(requestId);
  });

  it("never confirms a payment from success fields supplied by the browser", async () => {
    const result = await get(`${callbackUrl}&status=paid&amount=999999&transaction_id=forged`);
    expect(result.status).toBe(303);
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it.each([
    [
      "missing request",
      `https://app.kalmalki.com/api/public/payments/callback?gateway=${gatewayId}`,
    ],
    [
      "invalid request",
      `https://app.kalmalki.com/api/public/payments/callback?gateway=${gatewayId}&request=forged`,
    ],
    [
      "missing gateway",
      `https://app.kalmalki.com/api/public/payments/callback?request=${requestId}`,
    ],
    [
      "invalid gateway",
      `https://app.kalmalki.com/api/public/payments/callback?gateway=forged&request=${requestId}&state=${returnKey}`,
    ],
    [
      "missing return key",
      `https://app.kalmalki.com/api/public/payments/callback?gateway=${gatewayId}&request=${requestId}`,
    ],
    [
      "invalid return key",
      `${callbackUrl.slice(0, callbackUrl.lastIndexOf("state="))}state=forged`,
    ],
  ])("refuses %s before reading the payment", async (_label, url) => {
    expect((await get(url)).status).toBe(400);
    expect(state.paymentRequest).not.toHaveBeenCalled();
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it("refuses a request owned by another gateway", async () => {
    state.paymentRequest.mockResolvedValue({
      gateway_id: "00000000-0000-4000-8000-000000000099",
      request_key: returnKey,
    });
    expect((await get()).status).toBe(400);
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it("refuses a valid request when its saved return key does not match", async () => {
    state.paymentRequest.mockResolvedValue({
      gateway_id: gatewayId,
      request_key: "00000000-0000-4000-8000-000000000099",
    });
    expect((await get()).status).toBe(400);
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it("does not leak a private storage error", async () => {
    state.paymentRequest.mockRejectedValue(new Error("synthetic-private-payment-details"));
    const result = await get();
    expect(result.status).toBe(400);
    expect(await result.text()).toBe("Payment return unavailable");
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it("enforces deployment isolation before reading the request", async () => {
    state.environment.mockImplementation(() => {
      throw new Error("wrong deployment");
    });
    expect((await get()).status).toBe(400);
    expect(state.paymentRequest).not.toHaveBeenCalled();
  });

  it("keeps server-to-server POST notifications on the separate signed webhook", async () => {
    if (!state.post) throw new Error("Callback POST handler not loaded");
    const result = await state.post({
      request: new Request(callbackUrl, {
        method: "POST",
        body: JSON.stringify({ status: "paid", amount: 100 }),
      }),
    });
    expect(result.status).toBe(405);
    expect(result.headers.get("Allow")).toBe("GET");
    expect(state.paymentRequest).not.toHaveBeenCalled();
    expect(state.confirm).not.toHaveBeenCalled();
  });
});
