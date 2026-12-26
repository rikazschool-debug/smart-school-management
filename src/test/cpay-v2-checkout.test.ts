// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cpaySign, cpayVerify } from "../lib/cpay-test.server";
import { createCpayCheckout, checkoutOrigin } from "../lib/cpay-v2-checkout.server";
import { CPAY_API_ORIGIN, CPAY_RECEIVER_ORIGIN } from "../lib/cpay-management";
import { liveCpayReceiver } from "../lib/cpay-live.server";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  inquiry: vi.fn(),
  ready: vi.fn(),
  gateway: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.rpc } }));
vi.mock("../lib/cpay-merchant.server", () => ({
  liveInquiry: mocks.inquiry,
  cpayReceiverReady: mocks.ready,
  liveCpayGateway: mocks.gateway,
}));
const key = "synthetic-signing-key",
  token = "synthetic-token";
const guid = crypto.randomUUID();
const scope = {
  organization: crypto.randomUUID(),
  school: crypto.randomUUID(),
  gateway: crypto.randomUUID(),
  invoiceTypeId: 6,
  merchantId: 11,
  currencyCode: "SAR" as const,
  amountHalalas: 15125,
};
const binding = { scope, requestId: crypto.randomUUID(), revision: 4, invoiceNo: "INV123", guid };
const customer = {
  invoiceNo: "INV123",
  userId: 1,
  userPhone: "0500000000",
  username: "user",
  userEmail: "qa@example.invalid",
  fullName: "QA",
  languageCode: "ar" as const,
};
const profile = {
  methodsMessage: "9001",
  orderMessage: "9002",
  methodsPath: "test.list",
  methodIdPath: "id",
  orderPath: "reply.order",
  linkPath: "reply.link",
};
const checkout = CPAY_API_ORIGIN + "/qa";
type MockOptions = {
  invalidSignature?: boolean;
  wrongGuid?: boolean;
  stop?: "methods" | "initiate" | "commit";
  methods?: number[];
  link?: string;
  rejectBind?: boolean;
  wrongMessage?: boolean;
  code?: string;
  redirect?: boolean;
  size?: number;
  badProfile?: boolean;
  live?: boolean;
};
function setup(opts: MockOptions = {}) {
  const url = opts.live ? "https://cpay.classera.com" : CPAY_API_ORIGIN;
  const authorize = vi.fn(async (_b: unknown, step: string) => step !== opts.stop);
  const bind = vi.fn(async () => !opts.rejectBind);
  const validateCheckout = vi.fn(async () => {});
  const transport = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    expect(headers.get("guid")).toBe(guid);
    expect(cpayVerify(String(init?.body), headers.get("signature"), key)).toBe(true);
    expect(init?.redirect).toBe("error");
    const methods = headers.get("MessageTypeId") === "73";
    expect(input).toBe(
      url + (methods ? "/api/GetPaymentMethods" : "/api/InitiatePayment?guid=" + guid),
    );
    const body = JSON.parse(String(init?.body));
    if (!methods) {
      expect(body.pspPaymentMethodId).toBe(8);
      expect(body.dueAmount).toBe(151.25);
      expect(body.WebhookUrl).toBe(
        CPAY_RECEIVER_ORIGIN +
          (opts.live
            ? "/api/public/payments/webhook?cpay=" + scope.gateway
            : "/api/public/payments/cpay-test/webhook"),
      );
    }
    const raw = opts.size
      ? "a".repeat(opts.size)
      : JSON.stringify(
          methods
            ? { test: { list: (opts.methods ?? [8, 9]).map((id) => ({ id })) } }
            : { reply: { order: 77, link: opts.link ?? url + "/qa" } },
        );
    return new Response(raw, {
      status: opts.redirect ? 302 : 200,
      headers: {
        Guid: opts.wrongGuid ? crypto.randomUUID() : guid,
        Signature: cpaySign(raw, opts.invalidSignature ? "other" : key),
        MessageTypeId: opts.wrongMessage
          ? "75"
          : methods
            ? profile.methodsMessage
            : profile.orderMessage,
        ErrorCode: opts.code ?? "1",
      },
    });
  });
  const run = () =>
    createCpayCheckout(
      binding,
      customer,
      8,
      { token, productKey: key },
      opts.badProfile ? { ...profile, methodsPath: "__proto__" } : profile,
      opts.live ? { environment: "production", origin: url } : { environment: "test" },
      { authorize, bind, validateCheckout, transport },
    );
  return { run, bind, transport, authorize, validateCheckout };
}
describe("V2 signed checkout with synthetic reply selectors and no network", () => {
  it("persists a single verified order before handing out the link", async () => {
    const c = setup();
    await expect(c.run()).resolves.toEqual({ id: binding.requestId, url: checkout });
    expect(c.bind).toHaveBeenCalledWith(binding, 77, checkout);
    expect(c.transport).toHaveBeenCalledTimes(2);
    expect(c.authorize).toHaveBeenCalledTimes(3);
  });
  it("uses the dedicated production route and re-signs the final bytes in the mock", async () => {
    const c = setup({ live: true });
    await c.run();
    expect(c.bind).toHaveBeenCalledOnce();
  });
  it.each([
    "https://cpay-stg.classera.com",
    "https://cpay.classera.com.attacker.invalid",
    "http://cpay.classera.com",
    "https://cpay-qa.classera.com",
  ])("blocks cross-environment origin %s", (origin) =>
    expect(() => checkoutOrigin({ environment: "production", origin })).toThrow(),
  );
  it.each<MockOptions>([
    { wrongGuid: true },
    { invalidSignature: true },
    { wrongMessage: true },
    { code: "0" },
    { stop: "methods" },
    { stop: "initiate" },
    { stop: "commit" },
    { methods: [4] },
    { methods: [8, 8] },
    { link: "https://unsafe.example.invalid/x" },
    { link: "https://user@cpay-stg.classera.com/" },
    { redirect: true },
    { size: 100001 },
    { badProfile: true },
  ])("refuses unsafe order %o", async (options) => {
    const c = setup(options);
    await expect(c.run()).rejects.toThrow();
    expect(c.bind).not.toHaveBeenCalled();
  });
  it("never releases a link when database compare-and-set fails", async () => {
    const c = setup({ rejectBind: true });
    await expect(c.run()).rejects.toThrow("cpay_bind_failed");
    expect(c.transport).toHaveBeenCalledTimes(2);
  });
});
const info = {
  MerchantId: 11,
  InvoiceNo: "INV123",
  DueAmount: 151.25,
  PaidAmount: 151.25,
  FeesOnMerchant: 0,
  FeesOnCustomer: 0,
  SettledAmount: 151.25,
  TotalPaidAmount: 151.25,
  PaymentStatusId: 10,
  CPayTransactionId: 77,
  PspTransactionId: "fake",
  TransactionTime: "2026-01-01 11:00:00",
  PspResponseMessage: "qa",
  PspResponseCode: "qa",
  PspName: "qa",
  PaymentMethod: "card",
  OrderTypeId: 1,
  PaymentNetworkTransactionNo: "abc",
  PspOrderId: "1",
  ProductId: 8,
  CurrencyCode: "SAR",
};
const base = CPAY_RECEIVER_ORIGIN + "/api/public/payments/webhook?cpay=" + scope.gateway;
function notification(
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
  url = base,
) {
  return signedNotification({ EventTypeId: 1, PaymentInfo: { ...info, ...extra } }, headers, url);
}
function signedNotification(payload: unknown, headers: Record<string, string> = {}, url = base) {
  const body = JSON.stringify(payload);
  return new Request(url, {
    method: "POST",
    body,
    headers: {
      Signature: cpaySign(body, key),
      TimeStamp: "2026-12-25 12:00:00",
      GUID: guid,
      TokenKey: token,
      MessageTypeId: "17",
      ...headers,
    },
  });
}
describe("V2 production envelope, mocked authority and provider", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.ready.mockReturnValue(true);
    mocks.gateway.mockResolvedValue({
      row: { id: scope.gateway, revision: 4, config: { merchantId: 11, productId: 8 } },
      keys: { productKey: key, tokenKey: token },
    });
    mocks.inquiry.mockResolvedValue({ PaymentInfo: { ...info, OrderId: 99 } });
    mocks.rpc.mockImplementation(async (_name, args) => ({
      error: null,
      data: args._order ? { replay: { status: "paid" } } : { order: 99 },
    }));
  });
  it("acknowledges only after a matching inquiry", async () => {
    const res = await liveCpayReceiver(notification());
    expect(res.status).toBe(200);
    expect(cpayVerify(await res.text(), res.headers.get("signature"), key)).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(mocks.rpc.mock.calls[1]?.[1]).toMatchObject({
      _order: 99,
      _status: 10,
      _merchant: 11,
      _paid: 151.25,
    });
  });
  it("accepts the V2 nanosecond UTC timestamp on a signed payment notice", async () => {
    expect(
      (
        await liveCpayReceiver(
          notification({}, { TimeStamp: "2026-08-12 10:25:10.648778199 +0000 UTC" }),
        )
      ).status,
    ).toBe(200);
  });
  const refund = {
    OrderId: 99,
    MerchantId: 11,
    ProductId: 8,
    RefundStatusId: 1,
    RefundedAmount: 25,
    TotalRefundedAmount: 25,
  };
  const refundNotice = (
    changes: Record<string, unknown> = {},
    headers: Record<string, string> = {},
  ) =>
    signedNotification(
      { EventTypeId: 2, RefundInfo: { ...refund, ...changes } },
      { TimeStamp: "2026-08-09 06:16:51.931329452 +0000 UTC", ...headers },
    );
  it.each([
    { status: 7, label: "refunded", amount: 151.25 },
    { status: 13, label: "partially_refunded", amount: 25 },
  ])(
    "reconciles signed refund status $status without collection",
    async ({ status, label, amount }) => {
      mocks.inquiry.mockResolvedValue({
        PaymentInfo: { ...info, OrderId: 99, PaymentStatusId: status },
      });
      mocks.rpc.mockResolvedValue({ data: { replay: { status: label } }, error: null });
      const res = await liveCpayReceiver(
        refundNotice({ RefundedAmount: amount, TotalRefundedAmount: amount }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("MessageTypeId")).toBe("18");
      const raw = await res.text();
      expect(raw).toBe("{}");
      expect(cpayVerify(raw, res.headers.get("Signature"), key)).toBe(true);
      expect(mocks.rpc).toHaveBeenCalledOnce();
      expect(mocks.rpc).toHaveBeenCalledWith(
        "_cpay_live_result",
        expect.objectContaining({ _order: 99, _status: status, _merchant: 11 }),
      );
    },
  );
  it.each([
    { MerchantId: 12 },
    { ProductId: 9 },
    { RefundedAmount: -1 },
    { TotalRefundedAmount: 10 },
  ])("rejects malformed or foreign refund %o", async (changes) => {
    expect((await liveCpayReceiver(refundNotice(changes))).status).toBe(400);
    expect(mocks.inquiry).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each([
    { PaymentStatusId: 10 },
    { PaymentStatusId: 3 },
    { OrderId: 100 },
    { MerchantId: 12 },
    { ProductId: 9 },
    { CurrencyCode: "USD" },
    { DueAmount: 10 },
  ])("rejects mismatched refund Inquiry %o", async (changes) => {
    mocks.inquiry.mockResolvedValue({
      PaymentInfo: { ...info, OrderId: 99, PaymentStatusId: 13, ...changes },
    });
    expect((await liveCpayReceiver(refundNotice())).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects a forged refund before Inquiry", async () => {
    expect((await liveCpayReceiver(refundNotice({}, { Signature: "invalid" }))).status).toBe(400);
    expect(mocks.inquiry).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("acknowledges an identical durable refund replay after the provider state advances", async () => {
    mocks.inquiry.mockResolvedValue({
      PaymentInfo: { ...info, OrderId: 99, PaymentStatusId: 7 },
    });
    mocks.rpc.mockResolvedValue({
      data: { replay: { status: "partially_refunded", duplicate: true } },
      error: null,
    });
    expect((await liveCpayReceiver(refundNotice())).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });
  it("does not inquire or collect twice", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { replay: { status: "paid", duplicate: true } } });
    expect((await liveCpayReceiver(notification())).status).toBe(200);
    expect(mocks.inquiry).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });
  it.each([
    { TokenKey: "wrong" },
    { Signature: "invalid" },
    { MessageTypeId: "18" },
    { Guid: "no" },
  ])("rejects %o before lookup", async (h) => {
    expect((await liveCpayReceiver(notification({}, h))).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each([{ ProductId: 2 }, { MerchantId: 12 }, { CurrencyCode: "USD" }, { PaymentStatusId: 22 }])(
    "rejects mismatched merchant or currency %o",
    async (p) => {
      expect((await liveCpayReceiver(notification(p))).status).toBe(400);
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );
  it.each([
    { InvoiceNo: "X" },
    { PaidAmount: 150 },
    { CPayTransactionId: 999 },
    { OrderId: 100 },
    { ProductId: 1 },
  ])("does not settle if inquiry differs %o", async (p) => {
    mocks.inquiry.mockResolvedValue({ PaymentInfo: { ...info, OrderId: 99, ...p } });
    expect((await liveCpayReceiver(notification())).status).toBe(400);
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });
  it("rejects traffic while closed or on the wrong origin", async () => {
    expect(
      (
        await liveCpayReceiver(
          notification({}, {}, base.replace("cpay.kalmalki.com", "app.kalmalki.com")),
        )
      ).status,
    ).toBe(400);
    mocks.ready.mockReturnValue(false);
    expect((await liveCpayReceiver(notification())).status).toBe(400);
    expect(mocks.gateway).not.toHaveBeenCalled();
  });
});
