import { describe, it, expect } from "vitest";
import {
  allowedGatewayUrl,
  createPaymentBody,
  defaultGateway,
  fieldValue,
  gatewaySchema,
  paymentCallbackUrl,
  setField,
  verifiedPayment,
} from "@/lib/payment-gateway";

describe("configurable custom payment gateways", () => {
  it("maps a 400 SAR payment to provider A without changing its reference", () => {
    expect(createPaymentBody({ ...defaultGateway, name: "A" }, 400, "reference-1")).toEqual({
      amount: 400,
      currency: "SAR",
      reference: "reference-1",
    });
  });
  it("builds a fixed HTTPS browser-return path bound to the saved gateway, request and return key", () => {
    expect(
      paymentCallbackUrl("https://app.kalmalki.com", "gateway-1", "request-1", "return-key-1"),
    ).toBe(
      "https://app.kalmalki.com/api/public/payments/callback?gateway=gateway-1&request=request-1&state=return-key-1",
    );
  });
  it("maps the same 400 SAR to provider B in minor units with different nested fields", () => {
    const c = {
      ...defaultGateway,
      name: "B",
      unit: "minor" as const,
      amountField: "order.total",
      currencyField: "order.currency",
      referenceField: "merchant_reference",
    };
    expect(createPaymentBody(c, 400, "reference-2")).toEqual({
      order: { total: 40000, currency: "SAR" },
      merchant_reference: "reference-2",
    });
  });
  it("normalizes 40000 halalas and retains the transaction, reference and currency", () => {
    const c = {
      ...defaultGateway,
      unit: "minor" as const,
      verifiedAmountField: "paid.value",
      success: "complete",
    };
    expect(
      verifiedPayment(c, {
        paid: { value: 40000 },
        currency: "SAR",
        reference: "request",
        transaction_id: "tx",
        status: "complete",
      }),
    ).toEqual({
      amount: 400,
      currency: "SAR",
      reference: "request",
      transaction: "tx",
      status: "paid",
    });
  });
  it.each(["pending", "failed", "cancelled"])(
    "does not interpret %s as completed payment",
    (status) => {
      expect(
        verifiedPayment(defaultGateway, {
          amount: 400,
          currency: "SAR",
          reference: "r",
          transaction_id: "t",
          status,
        }).status,
      ).toBe(status);
    },
  );
  it.each([null, "", -1, "NaN", 0, 400.001])("refuses invalid confirmed amount %s", (amount) => {
    expect(() => verifiedPayment(defaultGateway, { amount })).toThrow();
  });
  it("requires distinct success/failure/cancel states", () => {
    expect(
      gatewaySchema.safeParse({
        ...defaultGateway,
        name: "Test",
        failure: "paid",
      }).success,
    ).toBe(false);
  });
  it("rejects prototype mutation in mappings", () => {
    expect(
      gatewaySchema.safeParse({
        ...defaultGateway,
        name: "Test",
        amountField: "constructor.prototype.value",
      }).success,
    ).toBe(false);
    expect(() => setField({}, "constructor.prototype.value", 400)).toThrow();
  });
  it("does not allow redirect or traversal paths", () => {
    for (const createPath of ["//other.example/pay", "/../admin"]) {
      expect(gatewaySchema.safeParse({ ...defaultGateway, name: "Test", createPath }).success).toBe(
        false,
      );
    }
  });
  it("rejects unsupported authentication methods", () => {
    expect(
      gatewaySchema.safeParse({
        ...defaultGateway,
        name: "Test",
        auth: "oauth",
      }).success,
    ).toBe(false);
  });
  it("only accepts exact approved HTTPS hosts without credentials", () => {
    expect(allowedGatewayUrl("https://pay.example.org/api", ["pay.example.org"])).toBe(true);
    for (const u of [
      "http://pay.example.org",
      "https://pay.example.org.evil.org",
      "https://u:p@pay.example.org",
      "https://127.0.0.1",
      "https://[::1]",
      "https://localhost",
      "https://pay.example.org:8443",
    ]) {
      expect(allowedGatewayUrl(u, ["pay.example.org", "127.0.0.1", "localhost"])).toBe(false);
    }
  });
  it("simulation is confined to its explicit fake provider", () => {
    expect(allowedGatewayUrl("https://simulator.rikaz.test", [], true)).toBe(true);
    expect(allowedGatewayUrl("https://another.example.org", [], true)).toBe(false);
    expect(allowedGatewayUrl("https://simulator.rikaz.test", [])).toBe(false);
  });
  it("reads configured nested response fields, not arbitrary fallback values", () => {
    expect(fieldValue({ payment: { link: "https://pay.example.org/1" } }, "payment.link")).toBe(
      "https://pay.example.org/1",
    );
    expect(fieldValue({ link: "wrong" }, "payment.link")).toBeUndefined();
  });
});
