import { adapterFor } from "./adapters";
import { BankAdapterError, type ConnectionRuntime, type ConnectionAdapter } from "./types";
import { snbProfileSchema, snbEvidenceMissing } from "./snb-profile";
import { createIsolatedIsdAdapter } from "./snb-protocol";
import { snbPost, snbPeerMatches } from "./snb-transport.server";
import { signSnbBytes } from "./snb-signature";
import { pemBlocks } from "./connection-crypto";
import { verifyCertificatePair } from "./csr.server";
import { bankTransportApproved } from "./environment-policy";

/** Same factory for UI tests, sync and inbound. It never grants permission or opens production. */
export async function configuredAdapter(
  bank: string,
  runtime?: ConnectionRuntime,
): Promise<ConnectionAdapter> {
  if (
    !runtime?.protocolConfig ||
    Object.keys(runtime.protocolConfig).length === 0 ||
    (bank !== "SNB" && bank !== "MOCK")
  )
    return adapterFor(bank);
  const p = snbProfileSchema.parse(runtime.protocolConfig);
  if (
    !bankTransportApproved(runtime.environment) ||
    runtime.missing.length ||
    snbEvidenceMissing(p).length
  )
    throw new BankAdapterError("not_configured", false);
  if (runtime.environment === "production" && (bank !== "SNB" || p.transport !== "bank-production"))
    throw new BankAdapterError("not_configured", false);
  if (runtime.environment === "test" && p.transport === "bank-production")
    throw new BankAdapterError("not_configured", false);
  if (p.transport === "simulator" && process.env["RIKAZ_ISOLATED_STACK"] !== "1")
    throw new BankAdapterError("not_configured", false);
  const secret = (k: keyof ConnectionRuntime["secrets"]) => {
    const s = runtime.secrets[k];
    if (!s) throw new BankAdapterError("not_configured", false);
    return s;
  };
  const signingKey = secret("signing_private_key");
  verifyCertificatePair(secret("signing_certificate"), signingKey, "signing");
  verifyCertificatePair(secret("certificate"), secret("private_key"), "mtls");
  const key = pemBlocks(signingKey)[0];
  if (key?.label !== "PRIVATE KEY") throw new BankAdapterError("not_configured", false);
  const padding =
    p.padding === "RSA-PSS"
      ? { name: p.padding, saltLength: p.pssSaltLength }
      : { name: p.padding };
  const signing = await crypto.subtle.importKey(
    "pkcs8",
    key.der as BufferSource,
    { name: p.padding, hash: "SHA-256" },
    false,
    ["sign"],
  );
  const accounts = runtime.accounts ?? [];
  if (!accounts.length) throw new BankAdapterError("not_configured", false);
  const create = (iban: string) => {
    const acc = accounts.find((a) => a.iban === iban);
    if (!acc) throw new BankAdapterError("invalid_payload", false);
    return createIsolatedIsdAdapter({
      mode: "isolated",
      localBatching: true,
      requireStatement: p.service === "MT940",
      notification: {
        sender: p.sender,
        receiver: p.receiver,
        accounts: new Set(accounts.map((a) => a.accountNumber)),
        identify: (data) => {
          const id = data[p.notificationIdentity];
          if (typeof id !== "string" || !id || /^(NONREF|NOTPROVIDED)$/i.test(id))
            throw new BankAdapterError("not_configured", false);
          const reverse = data["NotificationType"] === "RCR" || data["NotificationType"] === "RDR";
          const original = data[p.reversalField];
          if (reverse && (typeof original !== "string" || !original || original === id))
            throw new BankAdapterError("not_configured", false);
          return {
            bankTxnId: id,
            bankRef:
              typeof data["TransactionReference"] === "string" && data["TransactionReference"]
                ? data["TransactionReference"]
                : id,
            ...(reverse ? { reversalOfBankTxnId: original as string } : {}),
          };
        },
      },
      verify: async (_raw, input) =>
        snbPeerMatches(
          secret("bank_client_certificate"),
          input.verifiedClientCertificate,
          runtime.environment === "production",
        ),
      ackHeader: {
        Sender: p.ackSender,
        Receiver: p.ackReceiver,
        TimeStamp: new Date().toISOString().slice(0, 19).replace("T", " ").replaceAll(":", ""),
      },
      service: p.service,
      schema: p.schema,
      corporateId: p.corporateId,
      clientId: secret("client_id"),
      clientSecret: secret("client_secret"),
      identifier: p.identifier,
      maxDays: p.maxDays,
      account: acc.accountNumber,
      iban: acc.iban,
      currency: acc.currency,
      signingPart: p.signingPart,
      sign: (bytes) => signSnbBytes(signing, bytes, padding),
      reference: () => crypto.randomUUID(),
      identify: (e) => {
        const id = e[p.statementIdentity];
        if (!id || /^(NONREF|NOTPROVIDED)$/i.test(id))
          throw new BankAdapterError("not_configured", false);
        const reverse = e.direction === "return" || e.direction === "reversal",
          original = e[p.statementReversalOriginal];
        if (reverse && (!original || /^(NONREF|NOTPROVIDED)$/i.test(original) || original === id))
          throw new BankAdapterError("not_configured", false);
        return {
          bankTxnId: id,
          bankRef: e.bankReference || id,
          ...(reverse ? { reversalOfBankTxnId: original } : {}),
        };
      },
      post: (bytes, headers, signal) => snbPost(runtime, bytes, headers, signal),
      probe: { from: p.probeFrom, to: p.probeTo },
    });
  };
  const first = create(accounts[0]!.iban);
  return {
    bank,
    kind: "api",
    notificationFormats: ["xml"],
    verifyNotification: (input) => first.verifyNotification(input),
    notificationAck: (value) => first.notificationAck(value),
    testConnection: async () => {
      for (const a of accounts) {
        const r = await create(a.iban).testConnection({
          ...runtime,
          bankCode: "SNB",
          kind: "api",
        });
        if (!r.ok) return r;
      }
      return {
        ok: true,
        code:
          p.transport === "simulator"
            ? "snb_simulator_ok"
            : runtime.environment === "production"
              ? "snb_production_ok"
              : "snb_uat_ok",
        detail: "Read-only statement probe; no payment instruction",
      };
    },
    fetchTransactions: async (w) => create(w.accountRef).fetchTransactions(w),
  };
}
