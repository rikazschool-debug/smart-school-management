// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cpayCallbackCanonical,
  cpayInquiryEnvelope,
  cpayInquiryResult,
  cpayTestInquiry,
  cpaySign,
  cpayTestCallback,
  cpayTestEnvironment,
  cpayTestWebhook,
  cpayVerify,
  cpayWebhookTimestamp,
} from "@/lib/cpay-test.server";
const db = vi.hoisted(() => ({
  rows: [{ id: "synthetic-request" }],
  replay: null as null | { status: string },
  outcome: { status: "paid" } as { status: string },
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: db.rpc },
}));
const origin = "http://localhost:8080/api/public/payments/cpay-test";
const settings = {
  productKey: "synthetic-product-hmac",
  token: "synthetic-token",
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
      Signature: cpaySign(raw, settings.productKey),
      ...change,
    },
    body: raw,
  });
}
const verifiedInquiry = (over: Record<string, unknown> = {}) => ({
  PaymentInfo: { ...info, OrderId: 123, ...over },
});
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "test");
  vi.stubEnv("CPAY_TEST_GATEWAY_ID", "synthetic-gateway");
  db.rows = [{ id: "synthetic-request" }];
  db.replay = null;
  db.outcome = { status: "paid" };
  db.rpc.mockReset();
  db.rpc.mockImplementation(async (name: string) => {
    if (name === "_cpay_test_order_get")
      return { data: db.rows.length === 1 ? db.rows[0] : null, error: null };
    if (name === "_cpay_test_notification_order")
      return {
        data: {
          order_id: 123,
          request_id: "synthetic-request",
          replay: db.replay,
        },
        error: null,
      };
    if (name === "_cpay_test_confirm") return { data: db.outcome, error: null };
    return { data: null, error: { message: "synthetic refusal" } };
  });
});
describe("Classera C-Pay official isolated contract", () => {
  it("uses one product HMAC key and lowercase 64-character hex in both directions", () => {
    const signed = cpaySign("{}", settings.productKey);
    expect(signed).toMatch(/^[a-f0-9]{64}$/);
    expect(cpayVerify("{}", signed, settings.productKey)).toBe(true);
    expect(cpayVerify("{}", signed.toUpperCase(), settings.productKey)).toBe(false);
    expect(cpayVerify("{}", signed, "wrong-key")).toBe(false);
    expect(cpayVerify('{"tampered":1}', signed, settings.productKey)).toBe(false);
  });
  it.each(["", "bad", "a".repeat(64), "A".repeat(64)])(
    "rejects forged signature %s",
    async (Signature) =>
      expect((await cpayTestWebhook(post(undefined, { Signature }), settings)).status).toBe(401),
  );
  it("rejects another token", async () =>
    expect((await cpayTestWebhook(post(undefined, { TokenKey: "other" }), settings)).status).toBe(
      401,
    ));
  it.each(["GUID", "TimeStamp"])("requires header %s", async (key) =>
    expect((await cpayTestWebhook(post(undefined, { [key]: "" }), settings)).status).toBe(400),
  );
  it.each(["2026-08-12 10:25:10", "2026-08-12 10:25:10.648778199 +0000 UTC"])(
    "accepts documented webhook timestamp %s without changing the signed body",
    async (TimeStamp) => {
      expect(cpayWebhookTimestamp(TimeStamp)).toBe(true);
      const result = await cpayTestWebhook(
        post(undefined, { TimeStamp }),
        settings,
        vi.fn().mockResolvedValue(verifiedInquiry()),
      );
      expect(result.headers.get("ErrorCode")).toBe("1");
    },
  );
  it.each([
    "",
    "2026-02-30 10:25:10",
    "2026-08-12 25:25:10",
    "2026-08-12 10:25:10.1234567890 +0000 UTC",
    "2026-08-12 10:25:10.12 +0300 UTC",
  ])("rejects invalid webhook timestamp %s", async (TimeStamp) => {
    expect(cpayWebhookTimestamp(TimeStamp)).toBe(false);
    expect((await cpayTestWebhook(post(undefined, { TimeStamp }), settings)).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("requires the configured product key instead of a manual profile checkbox", async () =>
    expect((await cpayTestWebhook(post(), { ...settings, productKey: "" })).status).toBe(503));
  it("acknowledges invalid type with code 5", async () => {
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
  ])(
    "acknowledges malformed or unsupported payload without inquiry or collection %j",
    async (body) => {
      const inquiry = vi.fn();
      const result = await cpayTestWebhook(post(body), settings, inquiry);
      expect(result.status).toBe(200);
      expect(result.headers.get("ErrorCode")).toBe("7");
      expect(inquiry).not.toHaveBeenCalled();
    },
  );
  it.each([2, 5, 99])("does not guess unsupported status %s", async (PaymentStatusId) => {
    const inquiry = vi.fn();
    const result = await cpayTestWebhook(
      post({ EventTypeId: 1, PaymentInfo: { ...info, PaymentStatusId } }),
      settings,
      inquiry,
    );
    expect(result.headers.get("ErrorDesc")).toBe("Unresolved PaymentStatusId");
    expect(inquiry).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_confirm", expect.anything());
  });
  it("requires a matching signed Inquiry before status 10 reaches the existing confirmation", async () => {
    const inquiry = vi.fn().mockResolvedValue(verifiedInquiry());
    const result = await cpayTestWebhook(post(), settings, inquiry);
    expect(inquiry).toHaveBeenCalledWith(123);
    expect(db.rpc).toHaveBeenCalledWith(
      "_cpay_test_confirm",
      expect.objectContaining({ _status: 10, _amount: 100, _transaction: 123 }),
    );
    expect(result.headers.get("ErrorCode")).toBe("1");
    const raw = await result.text();
    expect(JSON.parse(raw)).toMatchObject({
      InvoiceNo: "INV123",
      PaidAmount: 100,
    });
    expect(cpayVerify(raw, result.headers.get("Signature"), settings.productKey)).toBe(true);
  });
  it.each([
    ["amount", { PaidAmount: 99 }],
    ["status", { PaymentStatusId: 3 }],
    ["transaction", { CPayTransactionId: 999 }],
    ["product", { ProductId: 9 }],
    ["currency", { CurrencyCode: "USD" }],
  ])("rejects Inquiry %s mismatch before confirmation", async (_name, change) => {
    const inquiry = vi.fn().mockResolvedValue(verifiedInquiry(change));
    const result = await cpayTestWebhook(post(), settings, inquiry);
    expect(result.headers.get("ErrorCode")).toBe("7");
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_confirm", expect.anything());
  });
  it("does not confirm when Inquiry fails or its response is unsigned", async () => {
    const inquiry = vi.fn().mockRejectedValue(new Error("Unverified inquiry response"));
    const result = await cpayTestWebhook(post(), settings, inquiry);
    expect(result.headers.get("ErrorCode")).toBe("7");
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_confirm", expect.anything());
  });
  it.each([
    [3, "approved"],
    [4, "rejected"],
    [7, "refunded"],
    [13, "partially_refunded"],
    [14, "not_paid"],
  ])(
    "handles official status %s as %s without claiming payment",
    async (PaymentStatusId, status) => {
      db.outcome = { status };
      const inquiry = vi.fn().mockResolvedValue(verifiedInquiry({ PaymentStatusId }));
      const result = await cpayTestWebhook(
        post({ EventTypeId: 1, PaymentInfo: { ...info, PaymentStatusId } }),
        settings,
        inquiry,
      );
      expect(result.headers.get("ErrorCode")).toBe("1");
      expect(await result.text()).toBe("{}");
      expect(db.rpc).toHaveBeenCalledWith(
        "_cpay_test_confirm",
        expect.objectContaining({ _status: PaymentStatusId }),
      );
    },
  );
  it("returns a byte-identical GUID replay from storage without another Inquiry or confirmation", async () => {
    db.replay = { status: "paid" };
    const inquiry = vi.fn();
    const result = await cpayTestWebhook(post(), settings, inquiry);
    expect(result.headers.get("ErrorCode")).toBe("1");
    expect(inquiry).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_confirm", expect.anything());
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
});

describe("V2 refund event (EventTypeId 2)", () => {
  const refund = {
    OrderId: 123,
    ProductId: 1,
    MerchantId: 1,
    RefundStatusId: 1,
    RefundedAmount: 25,
    TotalRefundedAmount: 25,
  };
  const refundPost = (over: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
    post(
      { EventTypeId: 2, RefundInfo: { ...refund, ...over } },
      { TimeStamp: "2026-08-09 06:16:51.931329452 +0000 UTC", ...headers },
    );
  it.each([
    [7, "refunded", 100],
    [13, "partially_refunded", 25],
  ])("records only Inquiry refund status %s", async (PaymentStatusId, status, total) => {
    db.outcome = { status };
    const inquiry = vi
      .fn()
      .mockResolvedValue(verifiedInquiry({ PaymentStatusId, CurrencyCode: "SAR" }));
    const res = await cpayTestWebhook(
      refundPost({ RefundedAmount: total, TotalRefundedAmount: total }),
      settings,
      inquiry,
    );
    expect(inquiry).toHaveBeenCalledWith(123);
    expect(res.headers.get("ErrorCode")).toBe("1");
    expect(res.headers.get("MessageTypeId")).toBe("18");
    const raw = await res.text();
    expect(raw).toBe("{}");
    expect(cpayVerify(raw, res.headers.get("Signature"), settings.productKey)).toBe(true);
    expect(db.rpc).toHaveBeenCalledWith(
      "_cpay_test_confirm",
      expect.objectContaining({ _status: PaymentStatusId, _merchant: 1, _product: 1 }),
    );
  });
  it.each([
    { PaymentStatusId: 10 },
    { PaymentStatusId: 3 },
    { OrderId: 124 },
    { MerchantId: 2 },
    { ProductId: 2 },
    { CurrencyCode: "USD" },
    { DueAmount: 10 },
  ])("refuses unconfirmed or mismatched refund %j", async (change) => {
    const inquiry = vi
      .fn()
      .mockResolvedValue(verifiedInquiry({ PaymentStatusId: 13, CurrencyCode: "SAR", ...change }));
    const res = await cpayTestWebhook(refundPost(), settings, inquiry);
    expect(res.headers.get("ErrorCode")).toBe("7");
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it.each([{ RefundedAmount: -1 }, { TotalRefundedAmount: 10 }, { OrderId: 0 }])(
    "rejects invalid refund data %j before inquiry",
    async (change) => {
      const inquiry = vi.fn();
      const res = await cpayTestWebhook(refundPost(change), settings, inquiry);
      expect(res.headers.get("ErrorCode")).toBe("7");
      expect(inquiry).not.toHaveBeenCalled();
    },
  );
  it("rejects forged refund signatures before any inquiry", async () => {
    const inquiry = vi.fn();
    expect(
      (await cpayTestWebhook(refundPost({}, { Signature: "a".repeat(64) }), settings, inquiry))
        .status,
    ).toBe(401);
    expect(inquiry).not.toHaveBeenCalled();
  });
  it("never confirms an already recorded refund notification again", async () => {
    db.replay = { status: "partially_refunded" };
    const inquiry = vi
      .fn()
      .mockResolvedValue(verifiedInquiry({ PaymentStatusId: 7, CurrencyCode: "SAR" }));
    const res = await cpayTestWebhook(refundPost(), settings, inquiry);
    expect(res.headers.get("ErrorCode")).toBe("1");
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_confirm", expect.anything());
  });
});

describe("official Callback canonical JSON and display-only return", () => {
  const callbackRequest = (change: Record<string, string> = {}, signed = true) => {
    const params = new URLSearchParams({
      ErrorDesc: "Success",
      PaidAmount: "100.000",
      OrderId: "123",
      PaymentStatusId: "10",
      ErrorCode: "1",
      CurrencyCode: "SAR",
      TransactionTime: "2026-12-22 10:00:00",
      lang: "ar",
      GetCustFeedback: "1",
      ...change,
    });
    if (signed)
      params.set("Signature", cpaySign(cpayCallbackCanonical(params), settings.productKey));
    return new Request(`${origin}/callback?${params}`);
  };
  it("matches the official alphabetical compact JSON and shortest amount", () => {
    const params = new URL(callbackRequest({ OrderId: "12345", PaidAmount: "10.000" }).url)
      .searchParams;
    expect(cpayCallbackCanonical(params)).toBe(
      '{"ErrorCode":1,"ErrorDesc":"Success","OrderId":12345,"PaidAmount":10,"PaymentStatusId":10}',
    );
  });
  it("sorts optional fields and normalizes decimal amounts", () => {
    const request = callbackRequest({
      PaidAmount: "37.610",
      ReferenceId: "R1",
      PaymentId: "88",
      TransactionId: "T1",
    });
    expect(cpayCallbackCanonical(new URL(request.url).searchParams)).toBe(
      '{"ErrorCode":1,"ErrorDesc":"Success","OrderId":123,"PaidAmount":37.61,"PaymentId":"88","PaymentStatusId":10,"ReferenceId":"R1","TransactionId":"T1"}',
    );
  });
  it("locates a signed OrderId under the saved gateway and shows no browser success or private data", async () => {
    const result = await cpayTestCallback(callbackRequest({ PaidAmount: "999" }), settings);
    expect(result.status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("_cpay_test_order_get", {
      _gateway: "synthetic-gateway",
      _order: 123,
    });
    const body = await result.text();
    expect(body).toContain("لم يُعتمد السداد");
    expect(body).not.toContain("999");
  });
  it("rejects a forged Callback signature before durable lookup", async () => {
    const request = callbackRequest({}, false);
    const url = new URL(request.url);
    url.searchParams.set("Signature", "a".repeat(64));
    expect((await cpayTestCallback(new Request(url), settings)).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_order_get", expect.anything());
  });
  it("rejects the old Callback example without the confirmed PaymentStatusId", async () => {
    const url = new URL(callbackRequest().url);
    url.searchParams.delete("PaymentStatusId");
    expect((await cpayTestCallback(new Request(url), settings)).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it.each(["missing", "duplicate"])("rejects %s OrderId", async (kind) => {
    const url = new URL(callbackRequest().url);
    if (kind === "missing") url.searchParams.delete("OrderId");
    else url.searchParams.append("OrderId", "456");
    expect((await cpayTestCallback(new Request(url), settings)).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_order_get", expect.anything());
  });
  it("refuses missing and ambiguous saved orders", async () => {
    db.rows = [];
    expect((await cpayTestCallback(callbackRequest(), settings)).status).toBe(400);
    db.rows = [{ id: "one" }, { id: "two" }];
    expect((await cpayTestCallback(callbackRequest(), settings)).status).toBe(400);
  });
  it("requires configured test gateway and product key before durable lookup", async () => {
    vi.stubEnv("CPAY_TEST_GATEWAY_ID", "");
    expect((await cpayTestCallback(callbackRequest(), settings)).status).toBe(503);
    expect(
      (
        await cpayTestCallback(callbackRequest(), {
          ...settings,
          productKey: "",
        })
      ).status,
    ).toBe(503);
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_order_get", expect.anything());
  });
});

describe("signed Payment Inquiry", () => {
  it("prepares only sandbox Inquiry with type 7 and the product key", () => {
    const e = cpayInquiryEnvelope(123, "synthetic-access", settings.productKey);
    expect(e.url).toBe("https://cpay-stg.classera.com/api/PaymentInquiry/");
    expect(e.headers.MessageTypeId).toBe("7");
    expect(e.body).toBe('{"OrderId":123}');
    expect(cpayVerify(e.body, e.headers.Signature, settings.productKey)).toBe(true);
    expect(() => cpayInquiryEnvelope(0, "synthetic-access", settings.productKey)).toThrow();
  });
  it("requires signed, GUID-correlated response type 8", () => {
    const raw = JSON.stringify({ PaymentInfo: { ...info, OrderId: 123 } });
    const h = new Headers({
      GUID: "synthetic-guid",
      MessageTypeId: "8",
      ErrorCode: "1",
      Signature: cpaySign(raw, settings.productKey),
    });
    expect(
      cpayInquiryResult(raw, h, "synthetic-guid", settings.productKey, 123).PaymentInfo.OrderId,
    ).toBe(123);
    expect(() => cpayInquiryResult(raw, h, "wrong-guid", settings.productKey, 123)).toThrow();
    expect(() => cpayInquiryResult(raw, h, "synthetic-guid", settings.productKey, 456)).toThrow();
    h.set("MessageTypeId", "26");
    expect(() => cpayInquiryResult(raw, h, "synthetic-guid", settings.productKey, 123)).toThrow();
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
          Signature: cpaySign(raw, settings.productKey),
        },
      });
    });
    expect(
      (await cpayTestInquiry(123, "synthetic-access", settings, transport)).PaymentInfo.PaidAmount,
    ).toBe(100);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(db.rpc).not.toHaveBeenCalledWith("_cpay_test_confirm", expect.anything());
  });
  it("refuses a redirected Inquiry and does not follow it", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 302 }));
    await expect(cpayTestInquiry(123, "synthetic-access", settings, transport)).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
