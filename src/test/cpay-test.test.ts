// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cpayInquiryEnvelope,
  cpayInquiryResult,
  cpayTestInquiry,
  cpaySign,
  cpayTestCallback,
  cpayTestEnvironment,
  cpayTestWebhook,
  cpayVerify,
} from "@/lib/cpay-test.server";
const db = vi.hoisted(() => ({
  rows: [{ id: "synthetic-request" }],
  eq: vi.fn(),
  gateway: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ select: () => ({ eq: db.eq }) }), rpc: db.rpc },
}));
vi.mock("@/lib/payment-gateway.server", () => ({ gateway: db.gateway }));
const origin = "http://localhost:8080/api/public/payments/cpay-test";
const settings = {
  incomingKey: "synthetic-in",
  outgoingKey: "synthetic-out",
  token: "synthetic-token",
  hexProfileConfirmed: true,
};
const info = {
  MerchantId: 1,
  InvoiceNo: "INV123",
  DueAmount: 100,
  PaidAmount: 100,
  FeesOnMerchant: 1,
  FeesOnCustomer: 2,
  SettledAmount: 99,
  TotalPaidAmount: 102,
  PaymentStatusId: 10,
  CPayTransactionId: 123,
  PspTransactionId: "PSP123",
  TransactionTime: "2026-12-22 10:00:00",
  PspResponseMessage: "Success",
  PspResponseCode: "200",
  PspName: "synthetic",
  PaymentMethod: "card",
  OrderTypeId: 1,
  PaymentNetworkTransactionNo: "N123",
  PspOrderId: "O123",
  ProductId: 1,
};
function post(
  body: unknown = { EventTypeId: 1, PaymentInfo: info },
  change: Record<string, string> = {},
) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  return new Request(origin + "/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      GUID: "00000000-0000-4000-8000-000000000001",
      MessageTypeId: "17",
      TokenKey: settings.token,
      TimeStamp: "2026-12-22 10:00:00",
      Signature: cpaySign(raw, settings.incomingKey),
      ...change,
    },
    body: raw,
  });
}
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "test");
  vi.stubEnv("CPAY_TEST_GATEWAY_ID", "synthetic-gateway");
  db.rows = [{ id: "synthetic-request" }];
  db.rpc.mockReset();
  db.rpc.mockImplementation(async (name: string) =>
    name === "_cpay_test_order_get"
      ? { data: db.rows.length === 1 ? db.rows[0] : null, error: null }
      : { data: null, error: { message: "synthetic refusal" } },
  );
  db.eq.mockReset();
  db.eq.mockImplementation(() => ({
    eq: db.eq,
    limit: async () => ({ data: db.rows, error: null }),
  }));
  db.gateway.mockResolvedValue({ config: { environment: "test", transactionField: "OrderId" } });
});
describe("Classera C-Pay isolated contract; collection remains disabled", () => {
  it("uses the PHP example hex HMAC with separate directions", () => {
    const signed = cpaySign("{}", settings.incomingKey);
    expect(cpayVerify("{}", signed, settings.incomingKey)).toBe(true);
    expect(cpayVerify("{}", signed, settings.outgoingKey)).toBe(false);
    expect(cpayVerify('{"tampered":1}', signed, settings.incomingKey)).toBe(false);
  });
  it.each(["", "bad", "a".repeat(64)])("rejects forged signatures %s", async (Signature) =>
    expect((await cpayTestWebhook(post(undefined, { Signature }), settings)).status).toBe(401),
  );
  it("rejects another token", async () =>
    expect((await cpayTestWebhook(post(undefined, { TokenKey: "other" }), settings)).status).toBe(
      401,
    ));
  it.each(["GUID", "TimeStamp"])("requires header %s", async (key) =>
    expect((await cpayTestWebhook(post(undefined, { [key]: "" }), settings)).status).toBe(400),
  );
  it("refuses ambiguous signature profile by default", async () =>
    expect(
      (await cpayTestWebhook(post(), { ...settings, hexProfileConfirmed: false })).status,
    ).toBe(503));
  it("acknowledges invalid type with code 5 rather than interpreting example 25", async () => {
    const result = await cpayTestWebhook(post(undefined, { MessageTypeId: "25" }), settings);
    expect(result.status).toBe(200);
    expect(result.headers.get("ErrorCode")).toBe("5");
    expect(result.headers.get("MessageTypeId")).toBe("18");
  });
  it.each([
    "broken-json",
    { EventTypeId: 1 },
    { EventTypeId: 2, PaymentInfo: info },
    { EventTypeId: 1, PaymentInfo: { ...info, PaidAmount: -1 } },
  ])("acknowledges malformed or unsupported payload without collection %j", async (body) => {
    const result = await cpayTestWebhook(post(body), settings);
    expect(result.status).toBe(200);
    expect(result.headers.get("ErrorCode")).toBe("7");
  });
  it("does not guess status 3 from the example", async () => {
    const result = await cpayTestWebhook(
      post({ EventTypeId: 1, PaymentInfo: { ...info, PaymentStatusId: 3 } }),
      settings,
    );
    expect(result.headers.get("ErrorDesc")).toBe("Unresolved PaymentStatusId");
  });
  it("retains fee fields but does not claim a bound collection", async () => {
    const result = await cpayTestWebhook(post(), settings);
    expect(result.headers.get("ErrorCode")).toBe("7");
    expect(result.headers.get("ErrorDesc")).toBe("Invalid payment parameters");
    const raw = await result.text();
    expect(raw).toBe("{}");
    expect(cpayVerify(raw, result.headers.get("Signature"), settings.outgoingKey)).toBe(true);
    expect(db.eq).not.toHaveBeenCalled();
  });
  it("nine provider retries never create a payment", async () => {
    for (let i = 0; i < 9; i++) {
      const result = await cpayTestWebhook(post(), settings);
      expect(result.headers.get("ErrorCode")).toBe("7");
    }
    expect(db.eq).not.toHaveBeenCalled();
  });
  it("rejects oversized raw body", async () =>
    expect((await cpayTestWebhook(post("x".repeat(100001)), settings)).status).toBe(413));
  it("prohibits the production host and production runtime", () => {
    expect(() =>
      cpayTestEnvironment("https://app.kalmalki.com/api/public/payments/cpay-test/webhook"),
    ).toThrow();
    vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "production");
    expect(() => cpayTestEnvironment(origin)).toThrow();
  });
  const callback =
    origin +
    "/callback?OrderId=123&PaidAmount=100.000&PaymentStatusId=10&ErrorCode=1&ErrorDesc=Success&Signature=unverified";
  it("locates OrderId under the saved gateway and shows no browser success or private data", async () => {
    const result = await cpayTestCallback(
      new Request(callback + "&request=forged&gateway=foreign"),
    );
    expect(result.status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("_cpay_test_order_get", {
      _gateway: "synthetic-gateway",
      _order: 123,
    });
    expect(await result.text()).toContain("لم يُعتمد السداد");
  });
  it.each(["missing", "duplicate"])("rejects %s OrderId", async (kind) => {
    const url = kind === "missing" ? origin + "/callback" : callback + "&OrderId=456";
    expect((await cpayTestCallback(new Request(url))).status).toBe(400);
    expect(db.eq).not.toHaveBeenCalled();
  });
  it("refuses missing and ambiguous saved orders", async () => {
    db.rows = [];
    expect((await cpayTestCallback(new Request(callback))).status).toBe(400);
    db.rows = [{ id: "one" }, { id: "two" }];
    expect((await cpayTestCallback(new Request(callback))).status).toBe(400);
  });
  it("prepares only sandbox Inquiry with reference-table type 7", () => {
    const e = cpayInquiryEnvelope(123, "synthetic-access", settings.outgoingKey);
    expect(e.url).toBe("https://cpay-stg.classera.com/api/PaymentInquiry/");
    expect(e.headers.MessageTypeId).toBe("7");
    expect(e.body).toBe('{"OrderId":123}');
    expect(cpayVerify(e.body, e.headers.Signature, settings.outgoingKey)).toBe(true);
    expect(() => cpayInquiryEnvelope(0, "synthetic-access", settings.outgoingKey)).toThrow();
  });
  it("requires signed, GUID-correlated Inquiry response type 8, not example 26", () => {
    const raw = JSON.stringify({ PaymentInfo: { ...info, OrderId: 123 } });
    const h = new Headers({
      GUID: "synthetic-guid",
      MessageTypeId: "8",
      ErrorCode: "1",
      Signature: cpaySign(raw, settings.incomingKey),
    });
    expect(
      cpayInquiryResult(raw, h, "synthetic-guid", settings.incomingKey, 123).PaymentInfo.OrderId,
    ).toBe(123);
    expect(() => cpayInquiryResult(raw, h, "wrong-guid", settings.incomingKey, 123)).toThrow();
    expect(() => cpayInquiryResult(raw, h, "synthetic-guid", settings.incomingKey, 456)).toThrow();
    h.set("MessageTypeId", "26");
    expect(() => cpayInquiryResult(raw, h, "synthetic-guid", settings.incomingKey, 123)).toThrow();
  });
  it("executes read-only Inquiry with a synthetic transport and verifies the response", async () => {
    const transport = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const requestHeaders = new Headers(init?.headers);
      const raw = JSON.stringify({ PaymentInfo: { ...info, OrderId: 123 } });
      return new Response(raw, {
        headers: {
          GUID: requestHeaders.get("GUID") ?? "",
          MessageTypeId: "8",
          ErrorCode: "1",
          Signature: cpaySign(raw, settings.incomingKey),
        },
      });
    });
    expect(
      (await cpayTestInquiry(123, "synthetic-access", settings, transport)).PaymentInfo.PaidAmount,
    ).toBe(100);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(db.eq).not.toHaveBeenCalled();
  });
  it("refuses a redirected Inquiry and does not follow it", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 302 }));
    await expect(cpayTestInquiry(123, "synthetic-access", settings, transport)).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("requires configured test gateway before durable lookup", async () => {
    vi.stubEnv("CPAY_TEST_GATEWAY_ID", "");
    expect((await cpayTestCallback(new Request(callback))).status).toBe(503);
    expect(db.eq).not.toHaveBeenCalled();
  });
});
