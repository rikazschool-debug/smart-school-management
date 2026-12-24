// @vitest-environment node
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:https";
import { X509Certificate, verify } from "node:crypto";
import { generateCsr, verifyCertificatePair } from "@/lib/banking/csr.server";
import {
  bankPreset,
  existingSnbDraft,
  snbProfileDraft,
  snbProfileSchema,
  snbEvidenceMissing,
  snbNotificationUrl,
} from "@/lib/banking/snb-profile";
import { configuredAdapter } from "@/lib/banking/configured-adapter.server";
import { snbPeerMatches } from "@/lib/banking/snb-transport.server";
import { snbRelayHandler } from "../../ops/banking-vps/snb-relay";
import { hmacSha256Hex } from "@/lib/banking/connection-crypto";
import { snbStatementRequest, signSnbRequest } from "@/lib/banking/snb-requests";
import { sign as rsaSign } from "node:crypto";
import type { ConnectionRuntime } from "@/lib/banking/types";

const subject = {
  country: "SA",
  organization: "Rikaz Synthetic Only",
  organizationalUnit: "QA",
  commonName: "localhost",
  city: "Riyadh",
  state: "Riyadh",
};
let dir: string, server: Server, url: string, ca: string, certificate: string, key: string;
let requests = 0,
  signatureValid = false;
let reversalStatement = false;
const account = "00000000000001",
  iban = "SYNTHETIC-IBAN";
const profile = () => ({
  ...snbProfileDraft(),
  transport: "simulator" as const,
  corporateId: "QA0001",
  identifier: "QA",
  sender: "SYNTHETIC-BANK",
  receiver: "SYNTHETIC-RIKAZ",
  ackSender: "SYNTHETIC-RIKAZ",
  ackReceiver: "NCB",
  specificationConfirmed: true,
  signingVectorConfirmed: true,
  identityConfirmed: true,
  notificationMtlsConfirmed: true,
});
const runtime = (): ConnectionRuntime => ({
  connectionId: "synthetic",
  bankCode: "MOCK",
  kind: "api",
  environment: "test",
  authMethod: "snb_rsa_mtls",
  mtlsRequired: true,
  apiUrl: url,
  tokenUrl: null,
  sftpHost: null,
  sftpPort: null,
  scopes: null,
  certExpiresAt: null,
  missing: [],
  protocolConfig: profile(),
  accounts: [{ accountNumber: account, iban, currency: "SAR" }],
  secrets: {
    certificate,
    private_key: key,
    ca_bundle: ca,
    signing_certificate: certificate,
    signing_private_key: key,
    bank_client_certificate: certificate,
    client_id: "synthetic-id",
    client_secret: "synthetic-secret",
  },
});
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "rikaz-snb-test-"));
  const openssl = (...args: string[]) =>
    execFileSync("openssl", args, {
      cwd: dir,
      stdio: ["ignore", "pipe", "pipe"],
    });
  openssl(
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=Rikaz Synthetic CA",
    "-days",
    "2",
    "-keyout",
    "ca.key",
    "-out",
    "ca.pem",
  );
  ca = readFileSync(join(dir, "ca.pem"), "utf8");
  const pair = generateCsr(subject, 2048);
  key = pair.privateKey;
  writeFileSync(join(dir, "client.key"), key, { mode: 0o600 });
  writeFileSync(join(dir, "client.csr"), pair.csr);
  writeFileSync(
    join(dir, "client.ext"),
    "subjectAltName=DNS:localhost\nextendedKeyUsage=clientAuth,serverAuth\n",
  );
  openssl("req", "-in", "client.csr", "-verify", "-noout");
  openssl(
    "x509",
    "-req",
    "-in",
    "client.csr",
    "-CA",
    "ca.pem",
    "-CAkey",
    "ca.key",
    "-CAcreateserial",
    "-days",
    "1",
    "-extfile",
    "client.ext",
    "-out",
    "client.pem",
  );
  certificate = readFileSync(join(dir, "client.pem"), "utf8");
  server = createServer(
    {
      key,
      cert: certificate,
      ca,
      requestCert: true,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
    },
    (req, res) => {
      requests++;
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        if (
          req.headers["x-ibm-client-id"] !== "synthetic-id" ||
          req.headers["x-ibm-client-secret"] !== "synthetic-secret"
        ) {
          res.writeHead(401);
          res.end('{"Fault":{"ErrorCode":"100"}}');
          return;
        }
        const parsed = JSON.parse(raw),
          root = parsed.MT940StatementRq ? "MT940StatementRq" : "MT942StatementRq";
        signatureValid = verify(
          "RSA-SHA256",
          Buffer.from(JSON.stringify(parsed[root])),
          certificate,
          Buffer.from(parsed.Signature.SignatureValue, "base64"),
        );
        if (req.url === "/redirect") {
          res.writeHead(302, { Location: "https://bank.invalid" });
          res.end();
          return;
        }
        const day = new Date().toISOString().slice(2, 10).replaceAll("-", "");
        const data = reversalStatement
          ? `:20:SYNTHETIC\n:25:${account}\n:28C:1/1\n:60F:C${day}SAR25,\n:61:${day}RC25,00NTRFSYNTHETIC-TXN-1//SYNTHETIC-REVERSAL-1\n:86:SYNTHETIC ONLY\n:62F:C${day}SAR0,\n-`
          : `:20:SYNTHETIC\n:25:${account}\n:28C:1/1\n:60F:C${day}SAR0,\n:61:${day}C25,00NTRFREF//SYNTHETIC-TXN-1\n:86:SYNTHETIC ONLY\n:62F:C${day}SAR25,\n-`;
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            MT940StatementRs: {
              Success: {
                TotalAccountStatements: "1",
                AccountStatements: [
                  {
                    StatusCode: "0",
                    AccountNumber: account,
                    TransactionType: "MT940",
                    TransactionData: data,
                  },
                ],
              },
            },
          }),
        );
      });
    },
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `https://localhost:${(server.address() as { port: number }).port}/statement`;
}, 20000);
afterEach(() => {
  vi.unstubAllEnvs();
  reversalStatement = false;
});
afterAll(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("bank enrollment configuration", () => {
  it("reuses a legacy SNB API connection in an unsaved draft without resetting current profiles or other banks", () => {
    const old = { bank_code: "SNB", kind: "api", protocol_config: {} };
    expect(existingSnbDraft(old)).toMatchObject({
      auth_method: "snb_rsa_mtls",
      mtls_required: true,
      protocol_config: { profile: "snb-isd-7269" },
    });
    expect(old.protocol_config).toEqual({});
    expect(existingSnbDraft({ ...old, protocol_config: profile() })).toEqual({});
    expect(existingSnbDraft({ ...old, bank_code: "RJHI" })).toEqual({});
    expect(existingSnbDraft({ ...old, kind: "file" })).toEqual({});
  });
  it("uses SNB-specific authentication and leaves undocumented values empty", () => {
    expect(bankPreset("SNB")).toMatchObject({
      auth_method: "snb_rsa_mtls",
      mtls_required: true,
      token_url: "",
    });
    expect(bankPreset("RJHI")).toBeNull();
    expect(snbEvidenceMissing(snbProfileDraft())).toContain("corporateId");
  });
  it("accepts incomplete drafts but no credentials/unknown JSON properties", () => {
    expect(snbProfileSchema.safeParse(snbProfileDraft()).success).toBe(true);
    expect(
      snbProfileSchema.safeParse({
        ...profile(),
        client_secret: "NEVER-CONFIG",
      }).success,
    ).toBe(false);
  });
  it("refuses schema mismatch, invalid dates and overlong generation windows", () => {
    expect(snbProfileSchema.safeParse({ ...profile(), schema: "isd-mt942-sample" }).success).toBe(
      false,
    );
    expect(snbProfileSchema.safeParse({ ...profile(), probeFrom: "2026-02-30" }).success).toBe(
      false,
    );
    expect(snbProfileSchema.safeParse({ ...profile(), maxDays: 0 }).success).toBe(false);
  });
  it("generates callback from a server-owned HTTPS origin only", () => {
    const token = "00000000-0000-4000-8000-000000000001";
    expect(snbNotificationUrl("https://banking-test.kalmalki.com", token)).toContain(
      "/api/public/bank/notify/" + token,
    );
    expect(() => snbNotificationUrl("http://localhost", token)).toThrow();
    expect(() => snbNotificationUrl("https://banking-test.kalmalki.com/path", token)).toThrow();
  });
});
describe("certificate custody", () => {
  it("generates an OpenSSL-verified PKCS#10 and accepts a matching client certificate", () => {
    const info = verifyCertificatePair(certificate, key, "mtls");
    expect(info.fingerprint).toBe(new X509Certificate(certificate).fingerprint256);
  });
  it("refuses mismatched, expired and not-yet-valid pairs", () => {
    const other = generateCsr(subject, 2048);
    expect(() => verifyCertificatePair(certificate, other.privateKey, "mtls")).toThrow();
    expect(() =>
      verifyCertificatePair(certificate, key, "mtls", Date.parse("2100-01-01")),
    ).toThrow();
    expect(() => verifyCertificatePair(certificate, key, "mtls", 0)).toThrow();
  });
  it("refuses controls and unsupported key sizes", () => {
    expect(() => generateCsr({ ...subject, commonName: "a\nb" }, 2048)).toThrow();
    expect(() => generateCsr(subject, 1024 as 2048)).toThrow();
  });
  it("never trusts a caller's claimed TLS header", () => {
    expect(snbPeerMatches(certificate, undefined)).toBe(false);
    expect(snbPeerMatches(certificate, "invalid")).toBe(false);
    expect(snbPeerMatches(certificate, certificate)).toBe(true);
  });
  it("pins a valid client leaf and refuses a CA certificate on production", () => {
    expect(snbPeerMatches(certificate, certificate, true)).toBe(true);
    expect(snbPeerMatches(ca, ca, true)).toBe(false);
    expect(snbPeerMatches(certificate, ca, true)).toBe(false);
  });
});
describe("actual configured adapter over isolated mutual TLS", () => {
  it("uses the explicitly confirmed, distinct SWIFT original reference for a reversal", async () => {
    vi.stubEnv("RIKAZ_ISOLATED_STACK", "1");
    reversalStatement = true;
    const a = await configuredAdapter("MOCK", runtime()),
      p = profile();
    const page = await a.fetchTransactions({
      accountRef: iban,
      from: p.probeFrom,
      to: p.probeTo,
    });
    expect(page.txns[0]).toMatchObject({
      direction: "reversal",
      bankTxnId: "SYNTHETIC-REVERSAL-1",
      reversalOfBankTxnId: "SYNTHETIC-TXN-1",
    });
  });
  it("connects with exact IBM headers and valid RSA signature, and fetches a normalized movement", async () => {
    vi.stubEnv("RIKAZ_ISOLATED_STACK", "1");
    const a = await configuredAdapter("MOCK", runtime());
    expect(await a.testConnection(runtime())).toMatchObject({
      ok: true,
      code: "snb_simulator_ok",
    });
    expect(signatureValid).toBe(true);
    const p = profile(),
      page = await a.fetchTransactions({
        accountRef: iban,
        from: p.probeFrom,
        to: p.probeTo,
      });
    expect(page.txns[0]).toMatchObject({
      amount: "25.00",
      bankTxnId: "SYNTHETIC-TXN-1",
      account: { iban },
    });
  });
  it("refuses external transport before DNS without later owner approval", async () => {
    const n = requests,
      rt = runtime();
    rt.bankCode = "SNB";
    rt.protocolConfig = { ...profile(), transport: "bank-uat" };
    rt.apiUrl = "https://uatapi.alahli.com/not-called";
    const a = await configuredAdapter("SNB", rt);
    await expect(a.testConnection(rt)).rejects.toThrow();
    expect(requests).toBe(n);
  });
  it("refuses production and use of the simulator in a connected cloud runtime", async () => {
    await expect(configuredAdapter("MOCK", runtime())).rejects.toThrow();
    vi.stubEnv("RIKAZ_ISOLATED_STACK", "1");
    await expect(
      configuredAdapter("MOCK", { ...runtime(), environment: "production" }),
    ).rejects.toThrow();
  });
  it("refuses redirects and wrong-account fetches", async () => {
    vi.stubEnv("RIKAZ_ISOLATED_STACK", "1");
    const rt = runtime();
    rt.apiUrl = url.replace("/statement", "/redirect");
    const a = await configuredAdapter("MOCK", rt),
      p = profile();
    await expect(a.testConnection(rt)).rejects.toThrow();
    await expect(
      a.fetchTransactions({
        accountRef: "WRONG",
        from: p.probeFrom,
        to: p.probeTo,
      }),
    ).rejects.toThrow();
  });
  it("refuses invalid certificate trust without weakening TLS verification", async () => {
    vi.stubEnv("RIKAZ_ISOLATED_STACK", "1");
    const rt = runtime();
    rt.secrets.ca_bundle = certificate;
    const a = await configuredAdapter("MOCK", rt);
    await expect(a.testConnection(rt)).rejects.toThrow();
  });
});

describe("Cloudflare-to-VPS authenticated read-only relay", () => {
  it("uses the existing runtime authority and rejects tamper/replay/stale revision before network", async () => {
    vi.stubEnv("RIKAZ_ISOLATED_STACK", "1");
    const rt = runtime();
    rt.configRevision = 3;
    rt.notifyToken = "00000000-0000-4000-8000-000000000001";
    rt.secrets.transport_key = "synthetic-independent-transport-key";
    const p = profile(),
      unsigned = snbStatementRequest("MT940", {
        corporateId: p.corporateId,
        reference: "SYNTHETIC-REQUEST",
        account,
        from: p.probeFrom,
        to: p.probeTo,
        identifier: p.identifier,
      });
    const signed = await signSnbRequest(
      unsigned,
      p.signingPart,
      async (bytes) => new Uint8Array(rsaSign("RSA-SHA256", bytes, key)),
    );
    const rpc = vi.fn(async () => ({ runtime: rt, controlPaused: false }));
    const handler = snbRelayHandler(rpc as never, () => false);
    async function req(body: string, nonce = crypto.randomUUID(), tamper = false) {
      const timestamp = String(Math.floor(Date.now() / 1000)),
        signature = await hmacSha256Hex(rt.secrets.transport_key!, `${timestamp}.${nonce}.${body}`);
      return new Request("https://relay.invalid", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Rikaz-Time": timestamp,
          "X-Rikaz-Nonce": nonce,
          "X-Rikaz-Signature": tamper ? "0".repeat(64) : signature,
        },
        body,
      });
    }
    const body = JSON.stringify({
        revision: 3,
        payload: Buffer.from(signed.bytes).toString("base64"),
      }),
      nonce = crypto.randomUUID();
    expect((await handler(await req(body, nonce), rt.notifyToken)).status).toBe(200);
    const n = requests;
    expect((await handler(await req(body, nonce), rt.notifyToken)).status).toBe(409);
    expect((await handler(await req(body, undefined, true), rt.notifyToken)).status).toBe(401);
    expect(
      (
        await handler(
          await req(
            JSON.stringify({
              revision: 2,
              payload: Buffer.from(signed.bytes).toString("base64"),
            }),
          ),
          rt.notifyToken,
        )
      ).status,
    ).toBe(401);
    const outgoing = Buffer.from(
      '{"InitiatePaymentRq":{},"Signature":{"SignatureValue":"AA=="}}',
    ).toString("base64");
    expect(
      (await handler(await req(JSON.stringify({ revision: 3, payload: outgoing })), rt.notifyToken))
        .status,
    ).toBe(401);
    const duplicateRoot = Buffer.from(
      new TextDecoder()
        .decode(signed.bytes)
        .replace(
          '{"MT940StatementRq":',
          '{"MT940StatementRq":{"unapproved":"first-parser-value"},"MT940StatementRq":',
        ),
    ).toString("base64");
    expect(
      (
        await handler(
          await req(JSON.stringify({ revision: 3, payload: duplicateRoot })),
          rt.notifyToken,
        )
      ).status,
    ).toBe(401);
    expect(requests).toBe(n);
    expect(rpc.mock.calls.every((c) => (c as unknown[])[0] === "_bank_notify_lookup")).toBe(true);
  });
});
