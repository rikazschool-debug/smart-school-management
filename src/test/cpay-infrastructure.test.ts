// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(`infrastructure/cpay-test/${name}`, "utf8");

describe("C-Pay isolated receiver handoff", () => {
  it("uses the official single product key and test-only secret names", () => {
    const env = read("runtime.env.example");
    expect(env).toContain("CPAY_TEST_PRODUCT_HMAC=");
    expect(env).toContain("PAYMENT_GATEWAY_CRED_KEY=");
    expect(env).toContain("CPAY_TEST_GATEWAY_ID=");
    expect(env).not.toMatch(/CPAY_TEST_(INCOMING|OUTGOING)_HMAC|SIGNATURE_PROFILE/);
    expect(env).not.toMatch(/=[A-Za-z0-9]{16,}/);
  });
  it("pins the test backend, loopback and an independent receiver health check", () => {
    const compose = read("compose.review.yml");
    expect(compose).toContain("https://czoaudsfbinpkwqsmhrd.supabase.co");
    expect(compose).toContain("RIKAZ_PAYMENT_RUNTIME: test");
    expect(compose).toContain("127.0.0.1:3210:3000");
    expect(compose).toContain(
      "BUN_IMAGE: oven/bun@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8",
    );
    expect(compose).toContain('test -n "$${PAYMENT_GATEWAY_CRED_KEY}"');
    expect(compose).toContain("r.status===400?0:1");
    expect(compose).not.toContain("api.kalmalki.com");
  });
  it("publishes only the two receiver paths and disables sensitive access logs", () => {
    const nginx = read("nginx.review.conf");
    expect(nginx).toContain("server_name cpay.kalmalki.com");
    expect(nginx).toContain("location = /api/public/payments/cpay-test/callback");
    expect(nginx).toContain("location = /api/public/payments/cpay-test/webhook");
    expect(nginx).toContain("location / { return 404; }");
    expect(nginx).toContain("access_log off");
    expect(nginx.match(/proxy_pass http:\/\/127\.0\.0\.1:3210;/g)).toHaveLength(2);
  });
  it("hands Codex approval, verification and rollback gates without claiming deployment", () => {
    const handoff = read("CODEX-HANDOFF.ar.md");
    expect(handoff).toContain("بعد موافقة المالك");
    expect(handoff).toContain("cpay-stg.classera.com");
    expect(handoff).toContain("Payment Inquiry");
    expect(handoff).toContain("التراجع");
    expect(handoff).toContain("لا تعدّل `app.kalmalki.com`");
    expect(handoff).toContain("config --quiet");
  });
});
