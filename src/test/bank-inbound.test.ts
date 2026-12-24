// Phase 8.6 — inbound notification contract: body inspection, MOCK normalization, certificate↔key proof. No network.
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { adapterFor, MockBankAdapter, mockSignature } from "@/lib/banking/adapters";
import { certificateMatchesKey } from "@/lib/banking/connection-crypto";
import { ingestRefusal, inspectBody } from "@/lib/banking/inbound";
import { toNotifyPayload } from "@/lib/banking/normalize";

vi.stubGlobal("fetch", () => {
  throw new Error("network forbidden in tests");
});
// Throwaway keys generated per run in a temp dir and deleted afterwards; never stored in the repo.
const dir = mkdtempSync(join(tmpdir(), "rikaz-86-"));
function pair(name: string, algo: string[]) {
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-nodes",
      "-newkey",
      ...algo,
      "-keyout",
      join(dir, `${name}.key`),
      "-out",
      join(dir, `${name}.crt`),
      "-days",
      "30",
      "-subj",
      `/CN=rikaz-86-${name}`,
    ],
    { stdio: "ignore" },
  );
  return {
    cert: readFileSync(join(dir, `${name}.crt`), "utf8"),
    key: readFileSync(join(dir, `${name}.key`), "utf8"),
  };
}
const rsaA = pair("rsa-a", ["rsa:2048"]),
  rsaB = pair("rsa-b", ["rsa:2048"]);
const ecA = pair("ec-a", ["ec", "-pkeyopt", "ec_paramgen_curve:P-256"]);
execFileSync(
  "openssl",
  ["rsa", "-in", join(dir, "rsa-a.key"), "-traditional", "-out", join(dir, "rsa-a.pkcs1")],
  { stdio: "ignore" },
);
const rsaPkcs1 = readFileSync(join(dir, "rsa-a.pkcs1"), "utf8");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("certificate ↔ private key", () => {
  it("matches RSA PKCS#8, RSA PKCS#1 and EC P-256 pairs", async () => {
    expect(await certificateMatchesKey(rsaA.cert, rsaA.key)).toBe("match");
    expect(rsaPkcs1).toContain("BEGIN RSA PRIVATE KEY");
    expect(await certificateMatchesKey(rsaA.cert, rsaPkcs1)).toBe("match");
    expect(await certificateMatchesKey(ecA.cert, ecA.key)).toBe("match");
  });
  it("refuses a key from another pair or another algorithm", async () => {
    expect(await certificateMatchesKey(rsaA.cert, rsaB.key)).toBe("mismatch");
    expect(await certificateMatchesKey(rsaA.cert, ecA.key)).toBe("mismatch");
  });
});

describe("inbound body inspection", () => {
  it("accepts JSON only where the adapter accepts JSON", () => {
    expect(inspectBody("application/json; charset=utf-8", "{}", ["json"])).toEqual({
      format: "json",
    });
    expect(inspectBody("text/plain", "{}", ["json"])).toMatchObject({
      status: 415,
    });
    expect(inspectBody("application/json", "{}", [])).toMatchObject({
      status: 401,
      reason: "notifications_unsupported",
    });
  });
  it("refuses XML DTD / external entities before any parsing (A023)", () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>`;
    expect(inspectBody("application/xml", xxe, ["xml"])).toEqual({
      status: 400,
      reason: "xml_dtd_refused",
    });
    expect(inspectBody("application/json", xxe, ["json", "xml"])).toEqual({
      status: 400,
      reason: "xml_dtd_refused",
    });
    expect(inspectBody("application/xml", "<x/>", ["json"])).toMatchObject({
      status: 415,
    });
  });
  it("maps storage errors: unknown failures are retryable 500, data problems 422, pause 503", () => {
    expect(ingestRefusal("bank_notify:paused").status).toBe(503);
    expect(ingestRefusal("bank_notify:account_unknown").status).toBe(422);
    expect(ingestRefusal("connection reset").status).toBe(500);
  });
});

describe("MOCK notification normalization", () => {
  const key = "k-test";
  const now = Date.now();
  const ts = Math.floor(now / 1000);
  const verify = async (body: unknown) => {
    const raw = JSON.stringify(body);
    const h = new Headers({
      "x-rikaz-delivery": "d1",
      "x-rikaz-timestamp": String(ts),
      "x-rikaz-signature": await mockSignature(key, ts, raw),
    });
    return new MockBankAdapter().verifyNotification({
      headers: h,
      raw,
      key,
      now,
    });
  };
  it("reads only listed fields and keeps exact decimal amounts", async () => {
    const v = await verify({
      transactions: [
        {
          bankTxnId: "T1",
          direction: "in",
          amount: "1250.50",
          currency: "SAR",
          account: { iban: "SA00" },
          org_id: "spoof",
          raw: { x: 1 },
        },
      ],
    });
    const p = toNotifyPayload(v.txns[0]!) as Record<string, unknown>;
    expect(p["amount"]).toBe("1250.50");
    expect(p["org_id"]).toBeUndefined();
    expect(p["raw"]).toBeUndefined();
    expect(p["account"]).toEqual({ iban: "SA00", account_number: undefined });
  });
  it("rejects bad amount, direction, currency and reversal without original", async () => {
    for (const t of [
      { amount: "12.345" },
      { amount: 5 },
      { direction: "sideways" },
      { currency: "sar" },
      { direction: "reversal" },
    ])
      await expect(
        verify({
          transactions: [
            {
              bankTxnId: "T",
              direction: "in",
              amount: "1.00",
              currency: "SAR",
              ...t,
            },
          ],
        }),
      ).rejects.toMatchObject({ code: "invalid_payload" });
    await expect(verify([1])).rejects.toMatchObject({
      code: "invalid_payload",
    });
  });
  it("banks without an official adapter accept no notification format (fail closed)", () => {
    expect(adapterFor("SNB").notificationFormats).toEqual([]);
    expect(adapterFor("SOME-NEW-BANK").notificationFormats).toEqual([]);
  });
});
