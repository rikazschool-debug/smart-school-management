import { describe, expect, it } from "vitest";
import { hostedNotificationPeer } from "../lib/banking/notification-transport";
describe("bank notification transport boundary", () => {
  it("refuses spoofed proxy identities on the production application", () => {
    expect(
      hostedNotificationPeer(
        new Headers({
          "cf-connecting-ip": "192.0.2.10",
          "x-rikaz-peer-ip": "192.0.2.11",
        }),
        "production",
      ),
    ).toBeNull();
    expect(
      hostedNotificationPeer(new Headers({ "cf-connecting-ip": "192.0.2.10" }), null),
    ).toBeNull();
  });
  it("preserves the hosted Cloudflare transport without trusting forwarded-for", () => {
    expect(
      hostedNotificationPeer(
        new Headers({
          "cf-connecting-ip": "192.0.2.10",
          "x-forwarded-for": "192.0.2.11",
        }),
        "test",
      ),
    ).toBe("192.0.2.10");
    expect(
      hostedNotificationPeer(new Headers({ "x-forwarded-for": "192.0.2.11" }), "test"),
    ).toBeNull();
  });
});
