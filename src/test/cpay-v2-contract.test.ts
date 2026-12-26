// @vitest-environment node
import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import { paymentMethodsRequest, initiateRequest } from "../lib/cpay-v2-contract.server";
import { cpayVerify } from "../lib/cpay-test.server";

const scope = {
  organization: randomUUID(),
  school: randomUUID(),
  gateway: randomUUID(),
  merchantId: 19,
  invoiceTypeId: 7,
  amountHalalas: 10525,
  currencyCode: "SAR" as const,
};
const payer = {
  invoiceNo: "QA1234",
  userId: 1,
  userPhone: "0000000000",
  username: "fixture",
  fullName: "اختبار فقط",
  userEmail: "qa@example.invalid",
  languageCode: "ar" as const,
};
const quote = { scope, verifiedMethodIds: [8, 9], selectedId: 8 };
const keys = { token: randomUUID(), productKey: randomUUID() };
const when = new Date("2026-01-15T10:11:12Z");
const guid = randomUUID();
describe("Classera v2 – request contract only, no network or account", () => {
  it("preserves exact case of fields in the amount quote", () => {
    const { url, options } = paymentMethodsRequest(scope, guid, when, keys);
    expect(url).toBe("https://cpay-stg.classera.com/api/GetPaymentMethods");
    expect(options.headers.MessageTypeId).toBe("73");
    expect(options.headers.Timestamp).toBe("2026-01-15 10:11:12");
    expect(JSON.parse(options.body)).toEqual({
      MerchantId: 19,
      CurrencyCode: "SAR",
      Dueamount: 105.25,
      InvoiceTypeId: 7,
    });
    expect(cpayVerify(options.body, options.headers.Signature, keys.productKey)).toBe(true);
  });
  it("pins callbacks, binds both GUIDs and signs the exact initiation bytes", () => {
    const { url, options } = initiateRequest(scope, payer, quote, guid, when, keys);
    expect(url).toBe("https://cpay-stg.classera.com/api/InitiatePayment?guid=" + guid);
    expect(options.headers.Guid).toBe(guid);
    expect(options.headers.MessageTypeId).toBe("75");
    expect(options.redirect).toBe("error");
    expect(JSON.parse(options.body)).toEqual({
      ...payer,
      merchantId: 19,
      currencyCode: "SAR",
      invoiceTypeId: 7,
      dueAmount: 105.25,
      pspPaymentMethodId: 8,
      allowPartialPayment: false,
      WebhookUrl:
        "https://cpay.kalmalki.com/api/public/payments/cpay-test/webhook?cpay=sandbox." +
        scope.organization,
      CallbackUrl:
        "https://cpay.kalmalki.com/api/public/payments/cpay-test/callback?cpay=sandbox." +
        scope.organization,
    });
    expect(cpayVerify(options.body, options.headers.Signature, keys.productKey)).toBe(true);
    expect(cpayVerify(options.body + " ", options.headers.Signature, keys.productKey)).toBe(false);
    expect(options.body).not.toContain(keys.token);
    expect(options.body).not.toContain(keys.productKey);
  });
  it.each([
    { organization: randomUUID() },
    { school: randomUUID() },
    { gateway: randomUUID() },
    { merchantId: 99 },
    { invoiceTypeId: 1 },
    { amountHalalas: 1 },
  ])("rejects quotes with a changed scope %#", (change) => {
    expect(() =>
      initiateRequest({ ...scope, ...change }, payer, quote, guid, when, keys),
    ).toThrow();
  });
  it.each([0, -1, 1.2, NaN, Infinity, Number.MAX_SAFE_INTEGER])(
    "rejects non monetary input %#",
    (amountHalalas) => {
      expect(() => paymentMethodsRequest({ ...scope, amountHalalas }, guid, when, keys)).toThrow();
    },
  );
  it.each([
    { invoiceNo: "X 2" },
    { fullName: "x".repeat(51) },
    { username: "  " },
    { userPhone: "x".repeat(51) },
    { userEmail: "bad" },
    { CallbackUrl: "https://example.invalid/" },
    { allowPartialPayment: true },
  ])("rejects invalid payer or redirect %#", (change) => {
    expect(() => initiateRequest(scope, { ...payer, ...change }, quote, guid, when, keys)).toThrow(
      "Invalid CPay payer",
    );
  });
  it("refuses an unquoted payment method", () => {
    expect(() =>
      initiateRequest(scope, payer, { ...quote, selectedId: 17 }, guid, when, keys),
    ).toThrow();
  });
  it("refuses an invalid request id and absent credentials", () => {
    expect(() => paymentMethodsRequest(scope, "", when, keys)).toThrow();
    expect(() => paymentMethodsRequest(scope, guid, when, { ...keys, productKey: "" })).toThrow();
    expect(() => paymentMethodsRequest(scope, guid, when, { ...keys, token: "x\ny" })).toThrow();
  });
});
