// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cpaySign, cpayVerify, cpayCallbackCanonical } from "../lib/cpay-test.server";
import { createCpayCheckout, checkoutOrigin } from "../lib/cpay-v2-checkout.server";
import { CPAY_API_ORIGIN, CPAY_RECEIVER_ORIGIN, cpayGroupLinks } from "../lib/cpay-management";
import { liveCpayReceiver } from "../lib/cpay-live.server";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  inquiry: vi.fn(),
  ready: vi.fn(),
  gateway: vi.fn(),
  group: vi.fn(),
  from: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
vi.mock("../lib/cpay-merchant.server", () => ({
  liveInquiry: mocks.inquiry,
  cpayReceiverReady: mocks.ready,
  liveCpayGateway: mocks.gateway,
  liveCpayGroup: mocks.group,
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
function setup(opts: MockOptions = {}, targetScope = scope) {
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
      expect(body.CallbackUrl).toBe(
        CPAY_RECEIVER_ORIGIN +
          (opts.live
            ? "/api/public/payments/callback?cpay=group." + scope.organization
            : "/api/public/payments/cpay-test/callback"),
      );
      expect(body.WebhookUrl).toBe(
        CPAY_RECEIVER_ORIGIN +
          (opts.live
            ? "/api/public/payments/webhook?cpay=group." + scope.organization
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
      { ...binding, scope: targetScope },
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
  it("uses the same pair for four different school checkouts, with different merchant identities", async () => {
    const links = new Set();
    for (let i = 0; i < 4; i++) {
      const c = setup(
        { live: true },
        { ...scope, school: crypto.randomUUID(), gateway: crypto.randomUUID(), merchantId: 11 + i },
      );
      await c.run();
      const request = JSON.parse(String(c.transport.mock.calls[1]?.[1]?.body));
      expect(request.MerchantId ?? request.merchantId).toBe(11 + i);
      links.add(request.WebhookUrl);
      links.add(request.CallbackUrl);
    }
    expect(links).toEqual(new Set(Object.values(cpayGroupLinks(scope.organization))));
    expect(cpayGroupLinks(crypto.randomUUID()).WebhookUrl).not.toBe(
      cpayGroupLinks(scope.organization).WebhookUrl,
    );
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
const base = CPAY_RECEIVER_ORIGIN + "/api/public/payments/webhook?cpay=group." + scope.organization;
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
const first = {
  id: scope.gateway,
  org_id: scope.organization,
  revision: 4,
  config: { schoolId: scope.school, merchantId: 11, productId: 8 },
};
const second = {
  ...first,
  id: crypto.randomUUID(),
  config: { ...first.config, schoolId: crypto.randomUUID(), merchantId: 12 },
};
const connection = { profiles: [first], productKey: key, tokenKey: token, productId: 8 };
const receipt = {
  gateway_id: first.id,
  gateway_revision: 4,
  school_id: scope.school,
  org_id: scope.organization,
  transaction_id: "99",
};
function returned(signatureKey = key) {
  const url = new URL(cpayGroupLinks(scope.organization).CallbackUrl);
  const params = url.searchParams;
  for (const [k, v] of Object.entries({
    OrderId: "99",
    ErrorCode: "1",
    ErrorDesc: "Success",
    PaidAmount: "151.250",
    PaymentStatusId: "10",
  }))
    params.set(k, v);
  params.set("Signature", cpaySign(cpayCallbackCanonical(params), signatureKey));
  return new Request(url);
}
describe("V2 production envelope, mocked authority and provider", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.ready.mockReturnValue(true);
    mocks.group.mockResolvedValue(connection);
    mocks.gateway.mockResolvedValue({
      org: scope.organization,
      row: first,
      keys: { productKey: key, tokenKey: token },
    });
    mocks.inquiry.mockResolvedValue({ PaymentInfo: { ...info, OrderId: 99 } });
    mocks.rpc.mockImplementation(async (_name, args) => ({
      error: null,
      data: args._order ? { replay: { status: "paid" } } : { order: 99 },
    }));
  });
  it("routes to the signed merchant, never the first school", async () => {
    mocks.group.mockResolvedValue({ ...connection, profiles: [first, second] });
    mocks.gateway.mockResolvedValue({
      org: scope.organization,
      row: second,
      keys: { productKey: key, tokenKey: token },
    });
    mocks.inquiry.mockResolvedValue({ PaymentInfo: { ...info, MerchantId: 12, OrderId: 99 } });
    expect((await liveCpayReceiver(notification({ MerchantId: 12 }))).status).toBe(200);
    expect(mocks.gateway).toHaveBeenCalledWith(second.id);
    expect(
      mocks.rpc.mock.calls.every(
        ([, args]) => args._gateway === second.id && args._merchant === 12,
      ),
    ).toBe(true);
  });
  it("fails closed on a conflicting invoice from another school", async () => {
    mocks.group.mockResolvedValue({ ...connection, profiles: [second, first] });
    mocks.rpc.mockResolvedValueOnce({ error: { message: "cpay_binding" }, data: null });
    expect((await liveCpayReceiver(notification({ InvoiceNo: "OTHER" }))).status).toBe(400);
    expect(mocks.inquiry).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });
  it("refuses legacy school URLs and duplicate group selectors", async () => {
    for (const url of [
      base.replace("group." + scope.organization, scope.gateway),
      base + "&cpay=group." + scope.organization,
      base.replace("group.", ""),
    ]) {
      expect((await liveCpayReceiver(notification({}, {}, url))).status).toBe(400);
    }
    expect(mocks.group).not.toHaveBeenCalled();
  });
  it("rejects cross-group replay even with the same signing key", async () => {
    const other = crypto.randomUUID();
    const url = cpayGroupLinks(other).WebhookUrl;
    expect((await liveCpayReceiver(notification({}, {}, url))).status).toBe(400);
    expect(mocks.group).toHaveBeenCalledWith(other);
    expect(mocks.gateway).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects ambiguous merchant matches and stale gateway revisions", async () => {
    mocks.group.mockResolvedValueOnce({ ...connection, profiles: [first, first] });
    expect((await liveCpayReceiver(notification())).status).toBe(400);
    expect(mocks.gateway).not.toHaveBeenCalled();
    mocks.gateway.mockResolvedValueOnce({
      org: scope.organization,
      row: { ...first, revision: 5 },
      keys: { productKey: key, tokenKey: token },
    });
    expect((await liveCpayReceiver(notification())).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("requires the signed return to match exactly one bound order and never posts from a browser", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      limit: vi.fn(),
    };
    mocks.from.mockReturnValue(query);
    expect((await liveCpayReceiver(returned("wrong"))).status).toBe(400);
    expect(mocks.from).not.toHaveBeenCalled();
    for (const rows of [
      [],
      [receipt, receipt],
      [{ ...receipt, org_id: crypto.randomUUID() }],
      [{ ...receipt, school_id: second.config.schoolId }],
      [{ ...receipt, gateway_revision: 5 }],
      [{ ...receipt, transaction_id: "100" }],
    ]) {
      query.limit.mockResolvedValueOnce({ data: rows });
      expect((await liveCpayReceiver(returned())).status).toBe(400);
    }
    query.limit.mockResolvedValueOnce({ data: [receipt] });
    expect((await liveCpayReceiver(returned())).status).toBe(200);
    expect(query.eq).toHaveBeenCalledWith("org_id", scope.organization);
    expect(query.eq).toHaveBeenCalledWith("transaction_id", "99");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.inquiry).not.toHaveBeenCalled();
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
  it("routes a refund to the signed second school's merchant using the shared group URL", async () => {
    mocks.group.mockResolvedValue({ ...connection, profiles: [first, second] });
    mocks.gateway.mockResolvedValue({
      org: scope.organization,
      row: second,
      keys: { productKey: key, tokenKey: token },
    });
    mocks.inquiry.mockResolvedValue({
      PaymentInfo: { ...info, MerchantId: 12, OrderId: 99, PaymentStatusId: 13 },
    });
    mocks.rpc.mockResolvedValue({
      data: { replay: { status: "partially_refunded" } },
      error: null,
    });
    expect((await liveCpayReceiver(refundNotice({ MerchantId: 12 }))).status).toBe(200);
    expect(mocks.gateway).toHaveBeenCalledWith(second.id);
    expect(mocks.inquiry).toHaveBeenCalledWith(second, expect.anything(), 99);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "_cpay_live_result",
      expect.objectContaining({ _gateway: second.id, _merchant: 12, _order: 99, _status: 13 }),
    );
  });
  it("refuses refund notices for ambiguous merchants or stale profile revisions before Inquiry", async () => {
    mocks.group.mockResolvedValueOnce({ ...connection, profiles: [first, first] });
    expect((await liveCpayReceiver(refundNotice())).status).toBe(400);
    expect(mocks.gateway).not.toHaveBeenCalled();
    mocks.gateway.mockResolvedValueOnce({
      org: scope.organization,
      row: { ...first, revision: 5 },
      keys: { productKey: key, tokenKey: token },
    });
    expect((await liveCpayReceiver(refundNotice())).status).toBe(400);
    expect(mocks.inquiry).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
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
