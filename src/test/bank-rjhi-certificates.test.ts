// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRjhiFixtureAdapter } from "@/lib/banking/rjhi-fixtures";
import type { ConnectionRuntime } from "@/lib/banking/types";

// OS-only tests generate throwaway credentials outside the project; no bank keys or network.
let directory = "",
  cert = "",
  key = "",
  wrongKey = "";
beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), "rikaz-rjhi-certs-"));
  for (const name of ["valid", "wrong"]) {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        join(directory, `${name}.key`),
        "-out",
        join(directory, `${name}.pem`),
        "-days",
        "2",
        "-subj",
        "/CN=Rikaz-Isolated-Fixture",
      ],
      { stdio: "ignore" },
    );
  }
  cert = readFileSync(join(directory, "valid.pem"), "utf8");
  key = readFileSync(join(directory, "valid.key"), "utf8");
  wrongKey = readFileSync(join(directory, "wrong.key"), "utf8");
});
afterAll(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});
const adapter = () =>
  createRjhiFixtureAdapter({
    accounts: [{ iban: "RJHI-SYNTHETIC", accountNumber: "00001", currency: "SAR" }],
    transactions: [],
    fixtureKey: "synthetic",
    pageSize: 1,
    maxWindowDays: 1,
    probe: {
      accountRef: "RJHI-SYNTHETIC",
      from: "2026-12-10",
      to: "2026-12-10",
    },
  });
function runtime(privateKey: string): ConnectionRuntime {
  return {
    connectionId: "test",
    bankCode: "RJHI",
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
    secrets: { certificate: cert, private_key: privateKey, ca_bundle: cert },
  };
}
describe("RJHI reuses certificate and Vault runtime boundary", () => {
  it("accepts a generated matching certificate/key for an isolated read, not bank mTLS", async () => {
    expect(await adapter().testConnection(runtime(key))).toMatchObject({
      ok: true,
      code: "isolated_test",
    });
  });
  it("refuses another private key without revealing credentials", async () => {
    const r = await adapter().testConnection(runtime(wrongKey));
    expect(r).toMatchObject({ ok: false, code: "certificate_rejected" });
    expect(JSON.stringify(r)).not.toContain("BEGIN");
  });
});
