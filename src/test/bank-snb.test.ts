import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adapterFor, MockBankAdapter, PendingSpecAdapter } from "@/lib/banking/adapters";
import { assessSnbActivation, SnbBankAdapter, SNB_REQUIRED_EVIDENCE } from "@/lib/banking/snb";
import { RjhiBankAdapter } from "@/lib/banking/rjhi";
import { signSnbBytes, verifySnbBytes } from "@/lib/banking/snb-signature";
import type { ConnectionRuntime } from "@/lib/banking/types";

const runtime: ConnectionRuntime = {
  connectionId: "synthetic",
  bankCode: "SNB",
  kind: "api",
  environment: "test",
  authMethod: "api_key",
  mtlsRequired: true,
  apiUrl: null,
  tokenUrl: null,
  sftpHost: null,
  sftpPort: null,
  scopes: null,
  certExpiresAt: null,
  missing: [],
  secrets: {},
};
afterEach(() => vi.unstubAllGlobals());

describe("SNB isolated preparation", () => {
  it("registers only SNB and preserves other adapters", () => {
    expect(adapterFor("SNB")).toBeInstanceOf(SnbBankAdapter);
    expect(adapterFor("MOCK")).toBeInstanceOf(MockBankAdapter);
    expect(adapterFor("RJHI")).toBeInstanceOf(RjhiBankAdapter);
    expect(adapterFor("UNKNOWN")).toBeInstanceOf(PendingSpecAdapter);
  });
  it("refuses production without network", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    expect(
      await adapterFor("SNB").testConnection({
        ...runtime,
        environment: "production",
      }),
    ).toMatchObject({ ok: false, code: "environment_refused" });
    expect(network).not.toHaveBeenCalled();
  });
  it("refuses unapproved services and inbound notifications without network", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const adapter = adapterFor("SNB");
    expect(await adapter.testConnection(runtime)).toMatchObject({
      ok: false,
      code: "adapter_pending",
    });
    await expect(
      adapter.fetchTransactions({
        accountRef: "synthetic",
        from: "2026-12-10",
        to: "2026-12-10",
      }),
    ).rejects.toMatchObject({ code: "not_configured" });
    await expect(
      adapter.verifyNotification({
        raw: "<Message/>",
        headers: new Headers(),
        key: "synthetic",
        now: 0,
      }),
    ).rejects.toMatchObject({ code: "not_configured" });
    expect(adapter.notificationFormats).toEqual([]);
    expect(network).not.toHaveBeenCalled();
  });
  it("refuses a different bank or connection kind", async () => {
    expect(await adapterFor("SNB").testConnection({ ...runtime, bankCode: "MOCK" })).toMatchObject({
      ok: false,
      code: "unsupported",
    });
    expect(await adapterFor("SNB").testConnection({ ...runtime, kind: "mock" })).toMatchObject({
      ok: false,
      code: "unsupported",
    });
  });
  it("lists absent activation evidence and cannot authorize even with asserted evidence", () => {
    expect(assessSnbActivation({})).toEqual({
      activationEnabled: false,
      missing: [...SNB_REQUIRED_EVIDENCE],
    });
    expect(
      assessSnbActivation(Object.fromEntries(SNB_REQUIRED_EVIDENCE.map((key) => [key, true]))),
    ).toEqual({ activationEnabled: false, missing: [] });
  });
});

describe("offline RSA SHA-256 primitives, not bank acceptance", () => {
  it.each(["RSASSA-PKCS1-v1_5", "RSA-PSS"] as const)(
    "preserves exact bytes and rejects tampering and wrong keys for %s",
    async (name) => {
      vi.stubGlobal("crypto", webcrypto);
      const options = {
        name,
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      };
      const pair = await crypto.subtle.generateKey(options, false, ["sign", "verify"]);
      const wrong = await crypto.subtle.generateKey(options, false, ["sign", "verify"]);
      const padding = name === "RSA-PSS" ? { name, saltLength: 32 } : { name };
      const bytes = new TextEncoder().encode("<Message>\r\nبيانات اصطناعية</Message>");
      const original = bytes.slice();
      const signature = await signSnbBytes(pair.privateKey, bytes, padding);
      expect(bytes).toEqual(original);
      expect(await verifySnbBytes(pair.publicKey, bytes, signature, padding)).toBe(true);
      expect(await verifySnbBytes(wrong.publicKey, bytes, signature, padding)).toBe(false);
      expect(
        await verifySnbBytes(
          pair.publicKey,
          new TextEncoder().encode("<Message>\nبيانات اصطناعية</Message>"),
          signature,
          padding,
        ),
      ).toBe(false);
    },
  );
  it("refuses a key using SHA-384 rather than the documented SHA-256", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const pair = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-384",
      },
      false,
      ["sign", "verify"],
    );
    await expect(
      signSnbBytes(pair.privateKey, new Uint8Array([1]), {
        name: "RSASSA-PKCS1-v1_5",
      }),
    ).rejects.toThrow("snb_rsa_sha256_required");
  });
});
