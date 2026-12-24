// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { defaultGateway, gatewaySchema, createPaymentBody } from "@/lib/payment-gateway";
import { isProductionPaymentBackend } from "@/lib/connection-test-policy";
const mock = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: mock.lookup }));
vi.mock("node:https", () => ({ request: mock.request }));
import {
  publicAddress,
  publicPaymentUrl,
  resolvePaymentUrl,
  paymentJson,
} from "@/lib/payment-transport.server";

beforeEach(() => {
  vi.clearAllMocks();
  mock.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});
describe("generic production gateway policy", () => {
  it("accepts the exact production backend only", () => {
    expect(isProductionPaymentBackend("https://api.kalmalki.com/")).toBe(true);
    for (const s of [undefined, "http://api.kalmalki.com", "https://api.kalmalki.com.evil.org"])
      expect(isProductionPaymentBackend(s)).toBe(false);
  });
  it("accepts a real production config and refuses production simulation", () => {
    expect(
      gatewaySchema.safeParse({
        ...defaultGateway,
        name: "Generic",
        environment: "production",
        simulated: false,
        baseUrl: "https://pay.example.org",
      }).success,
    ).toBe(true);
    expect(
      gatewaySchema.safeParse({
        ...defaultGateway,
        name: "Generic",
        environment: "production",
      }).success,
    ).toBe(false);
  });
  it("preserves fixed provider fields while authoritative amount/reference win", () => {
    expect(
      createPaymentBody(
        {
          ...defaultGateway,
          extraBody: '{"merchant":{"id":"public-id"},"amount":999}',
        },
        400,
        "ref",
      ),
    ).toEqual({
      merchant: { id: "public-id" },
      amount: 400,
      currency: "SAR",
      reference: "ref",
    });
  });
  it.each([
    '{"password":"x"}',
    '{"nested":{"apiKey":"x"}}',
    '{"merchant_secret":"x"}',
    '{"privateKey":"x"}',
    '{"nested":{"access_token":"x"}}',
    '{"\\u005f\\u005fproto__":{}}',
    "[]",
  ])("refuses credential/prototype values in public config %s", (extraBody) => {
    expect(gatewaySchema.safeParse({ ...defaultGateway, name: "Generic", extraBody }).success).toBe(
      false,
    );
  });
  it("refuses overlapping mappings, conflicting idempotency headers and API query credentials", () => {
    for (const patch of [
      { amountField: "order", currencyField: "order.currency" },
      { returnUrlField: "amount" },
      { idempotencyHeader: "Authorization" },
      { baseUrl: "https://pay.example.org?key=x" },
    ])
      expect(
        gatewaySchema.safeParse({
          ...defaultGateway,
          name: "Generic",
          ...patch,
        }).success,
      ).toBe(false);
  });
  it("reports malformed URLs without throwing out of safeParse", () => {
    expect(() =>
      gatewaySchema.safeParse({
        ...defaultGateway,
        name: "Generic",
        baseUrl: "bad",
      }),
    ).not.toThrow();
  });
  it.each([
    "127.0.0.1",
    "10.2.3.4",
    "172.16.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "169.254.169.254",
    "0.0.0.0",
    "198.18.0.1",
    "192.0.2.1",
    "203.0.113.1",
    "224.0.0.1",
    "240.1.2.3",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
    "2001:0000::1",
    "2002:7f00:1::",
    "3fff::1",
  ])("refuses non-public address %s", (ip) => expect(publicAddress(ip)).toBe(false));
  it.each([
    "93.184.216.34",
    "8.8.8.8",
    "192.2.3.4",
    "2001:4860:4860::8888",
    "2606:4700:4700::1111",
  ])("accepts public address %s", (ip) => expect(publicAddress(ip)).toBe(true));
  it.each([
    "http://pay.example.org",
    "https://user:secret@pay.example.org",
    "https://pay.example.org:8443",
    "https://127.0.0.1",
    "https://[::1]",
    "https://localhost",
    "https://pay.example.org.evil.org",
    "https://pay.example.org./x",
  ])("rejects unsafe/unapproved URL %s", (u) =>
    expect(() => publicPaymentUrl(u, ["pay.example.org"])).toThrow(),
  );
  it("rejects an answer set containing a private address before creating a socket", async () => {
    mock.lookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]);
    await expect(resolvePaymentUrl("https://pay.example.org", ["pay.example.org"])).rejects.toThrow(
      "شبكة خاصة",
    );
    expect(mock.request).not.toHaveBeenCalled();
  });
  it("pins the validated address while preserving TLS identity, limits and no redirect", async () => {
    let options: Record<string, unknown> = {};
    mock.request.mockImplementation((_url, opts, callback) => {
      options = opts;
      const req = new EventEmitter() as EventEmitter & { end: () => void };
      req.end = () => {
        const res = new EventEmitter() as EventEmitter & {
          statusCode: number;
          destroy: () => void;
        };
        res.statusCode = 200;
        res.destroy = vi.fn();
        callback(res);
        queueMicrotask(() => {
          res.emit("data", Buffer.from('{"ok":true}'));
          res.emit("end");
        });
      };
      return req;
    });
    expect(
      await paymentJson("https://pay.example.org/check", ["pay.example.org"], "GET", new Headers()),
    ).toEqual({ ok: true });
    expect(options["servername"]).toBe("pay.example.org");
    expect(options["agent"]).toBe(false);
    expect(options["rejectUnauthorized"]).not.toBe(false);
    expect(options["family"]).toBe(4);
    const callback = vi.fn();
    (options["lookup"] as (hostname: string, options: object, done: typeof callback) => void)(
      "pay.example.org",
      {},
      callback,
    );
    expect(callback).toHaveBeenCalledWith(null, "93.184.216.34", 4);
    expect(mock.lookup).toHaveBeenCalledTimes(1);
  });
  it.each([302, 401, 500])(
    "refuses HTTP %s without exposing provider content or following a redirect",
    async (status) => {
      mock.request.mockImplementation((_url, _opts, callback) => {
        const req = new EventEmitter() as EventEmitter & { end: () => void };
        req.end = () => {
          callback({ statusCode: status, destroy: vi.fn() });
        };
        return req;
      });
      await expect(
        paymentJson("https://pay.example.org", ["pay.example.org"], "GET", new Headers()),
      ).rejects.toThrow(status === 302 ? "إعادة توجيه" : "رفض المزوّد");
      expect(mock.request).toHaveBeenCalledTimes(1);
    },
  );
});
