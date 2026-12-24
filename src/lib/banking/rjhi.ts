import {
  BankAdapterError,
  type ConnectionAdapter,
  type ConnectionRuntime,
  type ConnectionTestResult,
  type FetchResult,
  type FetchWindow,
  type NormalizedTxn,
  type NotificationInput,
  type VerifiedNotification,
} from "./types";
import { MAX_NOTIFICATION_BYTES } from "./inbound";
import { validateTxn } from "./normalize";
import { parseCertificatePem, certificateMatchesKey } from "./connection-crypto";
import {
  parseRjhiFixture,
  RJHI_FIXTURE_SCHEMA,
  rjhiFixtureNotificationSchema,
  rjhiFixturePageSchema,
  rjhiFixtureDetailSchema,
  type RjhiFixtureTxn,
  type RjhiIsolatedContract,
} from "./rjhi-contract";

export const RJHI_BANK_REQUIREMENTS = [
  "official_b2b_specification",
  "enrolled_services_accounts",
  "uat_endpoints",
  "authentication_contract",
  "signing_vectors",
  "certificate_trust_and_ips",
  "notification_schema_identity_replay_ack",
  "statement_query_schema_limits",
  "cross_source_identity_reversals",
  "coverage_retention_retry",
  "bank_uat_acceptance",
] as const;
/** Assessment only; no evidence supplied by a browser can lift database readiness or enable bank transport. */
export function assessRjhiActivation(
  evidence: Readonly<Partial<Record<(typeof RJHI_BANK_REQUIREMENTS)[number], boolean>>>,
) {
  return {
    activationEnabled: false as const,
    missing: RJHI_BANK_REQUIREMENTS.filter((key) => evidence[key] !== true),
  };
}
function refused(
  code: "invalid_payload" | "not_configured" | "auth_failed" = "invalid_payload",
): never {
  throw new BankAdapterError(code, false);
}
function bounded(body: unknown) {
  try {
    if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_NOTIFICATION_BYTES) refused();
  } catch {
    refused();
  }
}

/** Separate RJHI adapter, closed by default. An isolated contract consumes ONLY labeled Rikaz fixtures. */
export class RjhiBankAdapter implements ConnectionAdapter {
  readonly bank = "RJHI";
  readonly kind = "api" as const;
  #contract: RjhiIsolatedContract | undefined;
  constructor(contract?: RjhiIsolatedContract) {
    if (contract) {
      if (
        contract.mode !== "isolated" ||
        contract.schema !== RJHI_FIXTURE_SCHEMA ||
        !Number.isSafeInteger(contract.maxWindowDays) ||
        contract.maxWindowDays < 1 ||
        contract.maxWindowDays > 93 ||
        !contract.accounts.length ||
        contract.accounts.length > 500 ||
        new Set(contract.accounts.map((a) => a.iban)).size !== contract.accounts.length ||
        new Set(contract.accounts.map((a) => a.accountNumber)).size !== contract.accounts.length ||
        contract.accounts.some((a) => !a.iban || !a.accountNumber || !/^[A-Z]{3}$/.test(a.currency))
      )
        refused("not_configured");
      this.#contract = {
        ...contract,
        accounts: contract.accounts.map((a) => ({ ...a })),
        requiredSecrets: [...contract.requiredSecrets],
        probe: { ...contract.probe },
      };
    }
  }
  get notificationFormats() {
    return this.#contract ? (["json"] as const) : ([] as const);
  }
  toJSON() {
    return {
      bank: this.bank,
      kind: this.kind,
      liveEnabled: false,
      mode: this.#contract ? "isolated" : "awaiting_bank",
    };
  }
  #configured(): RjhiIsolatedContract {
    return this.#contract ?? refused("not_configured");
  }
  #runtime(rt: ConnectionRuntime) {
    if (rt.environment !== "test" || rt.bankCode !== "RJHI" || rt.kind !== "api")
      refused("not_configured");
  }
  #normalized(t: RjhiFixtureTxn): NormalizedTxn {
    const c = this.#configured();
    if (
      !c.accounts.some(
        (a) =>
          a.iban === t.account.iban &&
          a.accountNumber === t.account.accountNumber &&
          a.currency === t.currency,
      )
    )
      refused();
    const { description, bankTxnId, bankRef, reversalOfBankTxnId, ...core } = t;
    return validateTxn({
      ...core,
      source: "api",
      raw: {},
      ...(description !== undefined ? { description } : {}),
      ...(bankTxnId ? { bankTxnId } : {}),
      ...(bankRef ? { bankRef } : {}),
      ...(reversalOfBankTxnId ? { reversalOfBankTxnId } : {}),
    });
  }
  async #read(request: Parameters<RjhiIsolatedContract["read"]>[0], signal?: AbortSignal) {
    if (signal?.aborted) throw new BankAdapterError("unavailable", true);
    try {
      const body = await this.#configured().read(request, signal);
      if (signal?.aborted) throw new BankAdapterError("unavailable", true);
      bounded(body);
      return body;
    } catch (e) {
      if (e instanceof BankAdapterError) throw new BankAdapterError(e.code, e.retryable);
      throw new BankAdapterError("unavailable", true);
    }
  }
  /** Existing one-time tickets/Vault remain secret authority; this result contains names only. */
  async testConnection(rt: ConnectionRuntime): Promise<ConnectionTestResult> {
    if (rt.environment !== "test")
      return {
        ok: false,
        code: "environment_refused",
        detail: "RJHI production remains disabled",
      };
    if (rt.bankCode !== "RJHI" || rt.kind !== "api")
      return {
        ok: false,
        code: "unsupported",
        detail: "RJHI API connection required",
      };
    if (!this.#contract)
      return {
        ok: false,
        code: "adapter_pending",
        detail: "Official Al Rajhi B2B specification and UAT required",
      };
    const c = this.#contract;
    if (rt.missing.length || c.requiredSecrets.some((k) => !rt.secrets[k]))
      return {
        ok: false,
        code: "incomplete",
        detail: "Isolated contract prerequisites missing",
      };
    try {
      if (rt.mtlsRequired) {
        const cert = rt.secrets.certificate,
          key = rt.secrets.private_key;
        if (!cert || !key || !rt.secrets.ca_bundle)
          return {
            ok: false,
            code: "incomplete",
            detail: "Isolated TLS credentials missing",
          };
        await parseCertificatePem(cert);
        if ((await certificateMatchesKey(cert, key)) !== "match")
          return {
            ok: false,
            code: "certificate_rejected",
            detail: "Isolated certificate/key mismatch",
          };
      }
      await this.fetchTransactions(c.probe, rt);
      return {
        ok: true,
        code: "isolated_test",
        detail: "Synthetic read passed; not bank UAT or activation",
      };
    } catch (e) {
      return {
        ok: false,
        code: e instanceof BankAdapterError ? e.code : "certificate_rejected",
        detail: "Isolated connection refused",
      };
    }
  }
  async #fetch(
    w: FetchWindow,
    operation: "statements" | "transactions",
    rt?: ConnectionRuntime,
  ): Promise<FetchResult> {
    if (rt) this.#runtime(rt);
    const c = this.#configured();
    const d = (s: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
      new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
    const span = (Date.parse(w.to) - Date.parse(w.from)) / 86400000 + 1;
    if (
      !c.accounts.some((a) => a.iban === w.accountRef) ||
      !d(w.from) ||
      !d(w.to) ||
      span < 1 ||
      span > c.maxWindowDays ||
      (w.cursor !== undefined && (!w.cursor || w.cursor.length > 4096))
    )
      refused();
    const body = await this.#read(
      {
        operation,
        accountRef: w.accountRef,
        from: w.from,
        to: w.to,
        ...(w.cursor !== undefined ? { cursor: w.cursor } : {}),
      },
      w.signal,
    );
    const page = parseRjhiFixture(rjhiFixturePageSchema, body);
    if (
      page.accountRef !== w.accountRef ||
      (page.nextCursor !== undefined && page.nextCursor === w.cursor)
    )
      refused();
    const txns = page.transactions.map((t) => {
      if (t.account.iban !== w.accountRef || t.valueDate < w.from || t.valueDate > w.to) refused();
      return this.#normalized(t);
    });
    return {
      txns,
      ...(page.nextCursor !== undefined ? { nextCursor: page.nextCursor } : {}),
    };
  }
  fetchTransactions(w: FetchWindow, rt?: ConnectionRuntime) {
    return this.#fetch(w, "transactions", rt);
  }
  fetchStatements(w: FetchWindow, rt?: ConnectionRuntime) {
    return this.#fetch(w, "statements", rt);
  }
  async getTransactionDetails(
    accountRef: string,
    transactionId: string,
    rt?: ConnectionRuntime,
  ): Promise<NormalizedTxn | null> {
    if (rt) this.#runtime(rt);
    const c = this.#configured();
    if (
      !c.accounts.some((a) => a.iban === accountRef) ||
      !transactionId ||
      transactionId.length > 120
    )
      refused();
    const detail = parseRjhiFixture(
      rjhiFixtureDetailSchema,
      await this.#read({ operation: "details", accountRef, transactionId }),
    );
    if (!detail.transaction) return null;
    if (
      detail.transaction.account.iban !== accountRef ||
      detail.transaction.bankTxnId !== transactionId
    )
      refused();
    return this.#normalized(detail.transaction);
  }
  async verifyNotification(input: NotificationInput): Promise<VerifiedNotification> {
    const c = this.#configured();
    if (new TextEncoder().encode(input.raw).length > MAX_NOTIFICATION_BYTES) refused();
    try {
      if (!(await c.verify(input))) refused("auth_failed");
    } catch {
      refused("auth_failed");
    }
    let body: unknown;
    try {
      body = JSON.parse(input.raw);
    } catch {
      refused();
    }
    const notification = parseRjhiFixture(rjhiFixtureNotificationSchema, body);
    return {
      deliveryId: notification.deliveryId,
      txns: notification.transactions.map((t) => this.#normalized(t)),
    };
  }
  /** Rikaz synthetic ACK only. The shared handler calls this after successful atomic ingest. */
  notificationAck(v: VerifiedNotification) {
    this.#configured();
    return Response.json(
      {
        schema: RJHI_FIXTURE_SCHEMA,
        deliveryId: v.deliveryId,
        status: "synthetic_accepted",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
