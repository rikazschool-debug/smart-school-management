// Phase 8.5 — bank-neutral connection contract. No network: fetch is stubbed to fail if anything calls out.
import { afterEach, describe, expect, it, vi } from "vitest";
import { adapterFor, MockBankAdapter, mockSignature } from "@/lib/banking/adapters";
import { parseCertificatePem, privateKeyKind, pemBlocks } from "@/lib/banking/connection-crypto";
import { ipAllowed, ipInCidr } from "@/lib/banking/ip";
import type { ConnectionRuntime } from "@/lib/banking/types";

// Throwaway self-signed test certificate (public part only; its key was discarded). Valid until 2036.
const CERT = `-----BEGIN CERTIFICATE-----
MIIDXTCCAkWgAwIBAgIUbmUGaI5KKfZt78d0HtVnXp5G4AIwDQYJKoZIhvcNAQEL
BQAwPjELMAkGA1UEBhMCU0ExEzARBgNVBAoMClJpa2F6IFRlc3QxGjAYBgNVBAMM
EXJpa2F6LW1vY2stY2xpZW50MB4XDTI2MTIxMDExMTcyOFoXDTM2MTIwNzExMTcy
OFowPjELMAkGA1UEBhMCU0ExEzARBgNVBAoMClJpa2F6IFRlc3QxGjAYBgNVBAMM
EXJpa2F6LW1vY2stY2xpZW50MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKC
AQEA0jbvF01N2LXN9+VDYLFlzYNS2TFTmm9fr5BSs36Jpro+PDvFfl+WusfBwtTP
dQ7FPI++3uWJyVIn23XwvY3jbwIeEai3d0ooHwTKBlKAyS9GDXiATKtMApvmEuWn
eMZvvdKY8YaaUhAdXPJdszaCjZK+ea3WUTntO+CXIlAS0GJ6z1tgKH2rcjCZo6sS
oPv/3P7ykMe54J36cn4feEC7R/I1FzDEzcOJJ0+12UNOONhJbl2UUDWWmzYsIMOb
GmC1IJGi5QR8hbHE15Trx21PbOf423zoUfWKsTd7xAdmB2j9ZUmkAe30x6DwGNgf
kQL11AgGmuJZQAm157IfO9J5AwIDAQABo1MwUTAdBgNVHQ4EFgQUCuzEHKqF/GPN
3PLQl8XC5oC3IyIwHwYDVR0jBBgwFoAUCuzEHKqF/GPN3PLQl8XC5oC3IyIwDwYD
VR0TAQH/BAUwAwEB/zANBgkqhkiG9w0BAQsFAAOCAQEAj3A6CwGpqsiA7Op1ZHgA
CNKRrDe8AkRQ9XP8YKfKdjYogBJpQo+fJb7+6wPg10UI5m18RD8o199D0+Vph+48
U3rDS1mqlzhcxop/QlbarLRc+FYxfhnf5GhCe9KwuGG39IpbnlCcZ1+MAQk0/vhe
9dPsRt+7YEbF0wdNNVx2xYGYnuv5UiDrcyXQZq9IjeqLSkepRZ4LYrWdGnWRaEf6
9kqrSoAKVcnO0TqVmPbCxoM+ztG5Jnlvt4dWLTjYbfUbd7fuU92HFxEJsPQqdGoV
HYAf7nztToVph6tEn+E86h5JhBkN+tqZzvIFB4qZoI76ihhF3jAxBYuW6i4opjAd
TQ==
-----END CERTIFICATE-----`;
const FP =
  "E8:1B:3D:E5:1F:EE:5E:90:10:73:FC:D3:12:8A:CC:38:A6:B9:6E:69:96:DC:CA:99:67:DA:C4:7D:0D:B8:46:01";
const rt = (over: Partial<ConnectionRuntime> = {}): ConnectionRuntime => ({
  connectionId: "c",
  bankCode: "MOCK",
  kind: "mock",
  environment: "test",
  authMethod: "api_key",
  mtlsRequired: false,
  apiUrl: "https://mock.invalid",
  tokenUrl: null,
  sftpHost: null,
  sftpPort: null,
  scopes: null,
  certExpiresAt: null,
  missing: [],
  secrets: { api_key: "k" },
  ...over,
});
const noNet = vi.fn(() => {
  throw new Error("network call attempted");
});
afterEach(() => {
  vi.unstubAllGlobals();
  noNet.mockClear();
});

describe("certificate and key validation", () => {
  it("reads subject, issuer, validity and the SHA-256 fingerprint of a PEM certificate", async () => {
    const info = await parseCertificatePem(CERT, new Date("2027-01-01"));
    expect(info.subject).toContain("CN=rikaz-mock-client");
    expect(info.issuer).toContain("O=Rikaz Test");
    expect(info.fingerprint).toBe(FP);
    expect(info.notAfter.slice(0, 4)).toBe("2036");
  });
  it("refuses an expired certificate", async () => {
    await expect(parseCertificatePem(CERT, new Date("2040-01-01"))).rejects.toThrow(
      "certificate_expired",
    );
  });
  it("refuses a certificate that is not yet valid", async () => {
    await expect(parseCertificatePem(CERT, new Date("2020-01-01"))).rejects.toThrow(
      "certificate_not_yet_valid",
    );
  });
  it("refuses text that is not a certificate", async () => {
    await expect(parseCertificatePem("hello")).rejects.toThrow("certificate_missing");
  });
  it("accepts PKCS#8/RSA/EC private keys and refuses encrypted keys or certificates", () => {
    expect(privateKeyKind("-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----")).toBe(
      "pkcs8",
    );
    expect(
      privateKeyKind("-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----"),
    ).toBe("rsa");
    expect(() =>
      privateKeyKind(
        "-----BEGIN ENCRYPTED PRIVATE KEY-----\nAAAA\n-----END ENCRYPTED PRIVATE KEY-----",
      ),
    ).toThrow("private_key_encrypted");
    expect(() => privateKeyKind(CERT)).toThrow("private_key_invalid");
    expect(pemBlocks(CERT)[0]?.label).toBe("CERTIFICATE");
  });
});

describe("IP allow-list", () => {
  it("matches IPv4 and IPv6 ranges exactly", () => {
    expect(ipInCidr("203.0.113.7", "203.0.113.0/24")).toBe(true);
    expect(ipInCidr("203.0.114.7", "203.0.113.0/24")).toBe(false);
    expect(ipInCidr("2001:db8::1", "2001:db8::/32")).toBe(true);
    expect(ipInCidr("2001:db9::1", "2001:db8::/32")).toBe(false);
  });
  it("an empty list allows any caller; a non-empty list refuses unknown or missing addresses", () => {
    expect(ipAllowed("198.51.100.1", [])).toBe(true);
    expect(ipAllowed("198.51.100.1", ["203.0.113.0/24"])).toBe(false);
    expect(ipAllowed(null, ["203.0.113.0/24"])).toBe(false);
  });
});

describe("connection test through the adapter", () => {
  it("A004 refuses API, SFTP and file connections through the MOCK adapter without network", async () => {
    vi.stubGlobal("fetch", noNet);
    for (const kind of ["api", "sftp", "file"] as const) {
      expect(await new MockBankAdapter().testConnection(rt({ kind }))).toMatchObject({
        ok: false,
        code: "unsupported",
      });
    }
    expect(noNet).not.toHaveBeenCalled();
  });
  it("MOCK passes only when complete and in the test environment, and simulates failures", async () => {
    const m = new MockBankAdapter();
    expect((await m.testConnection(rt())).ok).toBe(true);
    expect((await m.testConnection(rt({ missing: ["secret:api_key"] }))).code).toBe("incomplete");
    expect((await m.testConnection(rt({ environment: "production" }))).code).toBe(
      "environment_refused",
    );
    expect(
      (await m.testConnection(rt({ mtlsRequired: true, certExpiresAt: "2001-01-01" }))).code,
    ).toBe("certificate_expired");
    expect((await m.testConnection(rt(), { scenario: "auth_failed" })).ok).toBe(false);
  });
  it("every bank without an official adapter (SNB, Al Rajhi or any added bank) refuses without network", async () => {
    vi.stubGlobal("fetch", noNet);
    for (const code of ["SNB", "RJHI", "ANYBANK"]) {
      const r = await adapterFor(code).testConnection(rt({ bankCode: code, kind: "api" }));
      expect(r).toMatchObject({ ok: false, code: "adapter_pending" });
      await expect(
        adapterFor(code).verifyNotification({
          headers: new Headers(),
          raw: "{}",
          key: "k",
          now: Date.now(),
        }),
      ).rejects.toMatchObject({ code: "not_configured" });
    }
    expect(noNet).not.toHaveBeenCalled();
  });
});

describe("notification signature (Rikaz MOCK scheme)", () => {
  const key = "notify-test-key";
  const body = JSON.stringify({ transactions: [] });
  const headers = async (ts: number, sig?: string, delivery = "d-1") =>
    new Headers({
      "x-rikaz-delivery": delivery,
      "x-rikaz-timestamp": String(ts),
      "x-rikaz-signature": sig ?? (await mockSignature(key, ts, body)),
    });
  it("accepts a fresh, correctly signed notification", async () => {
    const now = Date.now();
    const ts = Math.floor(now / 1000);
    expect(
      (
        await new MockBankAdapter().verifyNotification({
          headers: await headers(ts),
          raw: body,
          key,
          now,
        })
      ).deliveryId,
    ).toBe("d-1");
  });
  it("refuses a wrong key, a tampered body and a stale timestamp", async () => {
    const now = Date.now();
    const ts = Math.floor(now / 1000);
    const m = new MockBankAdapter();
    await expect(
      m.verifyNotification({
        headers: await headers(ts),
        raw: body,
        key: "other",
        now,
      }),
    ).rejects.toMatchObject({ code: "auth_failed" });
    await expect(
      m.verifyNotification({
        headers: await headers(ts),
        raw: body + " ",
        key,
        now,
      }),
    ).rejects.toMatchObject({ code: "auth_failed" });
    await expect(
      m.verifyNotification({
        headers: await headers(ts - 600),
        raw: body,
        key,
        now,
      }),
    ).rejects.toMatchObject({ code: "auth_failed" });
  });
  it("refuses a notification without delivery headers", async () => {
    await expect(
      new MockBankAdapter().verifyNotification({
        headers: new Headers(),
        raw: body,
        key,
        now: Date.now(),
      }),
    ).rejects.toMatchObject({ code: "invalid_payload" });
  });
});
