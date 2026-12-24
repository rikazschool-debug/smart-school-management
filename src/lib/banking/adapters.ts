import type {
  BankCode,
  ConnectionAdapter,
  ConnectionRuntime,
  ConnectionTestOptions,
  ConnectionTestResult,
  FetchResult,
  FetchWindow,
  NormalizedTxn,
  NotificationInput,
  VerifiedNotification,
} from "./types";
import { BankAdapterError } from "./types";
import { validateTxn } from "./normalize";
import { hmacSha256Hex, safeEqual } from "./connection-crypto";
import { SnbBankAdapter } from "./snb";
import { RjhiBankAdapter } from "./rjhi";

/**
 * Rikaz test-only notification signature, used by the MOCK adapter and the simulator. It is NOT a bank specification:
 * headers X-Rikaz-Delivery, X-Rikaz-Timestamp (unix seconds) and X-Rikaz-Signature = "sha256=" + HMAC-SHA256(key, `${timestamp}.${body}`).
 */
export const MOCK_SIGNATURE_WINDOW_SECONDS = 300;
export async function mockSignature(key: string, timestamp: number, body: string) {
  return `sha256=${await hmacSha256Hex(key, `${timestamp}.${body}`)}`;
}

const str = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() && v.length <= max ? v.trim() : undefined;
/** MOCK notification transaction → bank-neutral shape. Only listed fields are read; anything else in the body is ignored. */
function mockTxn(x: unknown): NormalizedTxn {
  if (!x || typeof x !== "object")
    throw new BankAdapterError("invalid_payload", false, "transaction is not an object");
  const o = x as Record<string, unknown>;
  const acc = (o["account"] ?? {}) as Record<string, unknown>;
  const amount = typeof o["amount"] === "string" ? o["amount"] : "";
  const t = {
    source: "mock",
    bankTxnId: str(o["bankTxnId"], 120),
    bankRef: str(o["bankRef"], 120),
    direction: o["direction"] as NormalizedTxn["direction"],
    amount,
    currency: String(o["currency"] ?? ""),
    occurredAt: str(o["occurredAt"], 40),
    valueDate: str(o["valueDate"], 10),
    bookingDate: str(o["bookingDate"], 10),
    payerName: str(o["payerName"], 200),
    description: str(o["description"], 1000),
    reversalOfBankTxnId: str(o["reversalOfBankTxnId"], 120),
    account: {
      iban: str(acc["iban"], 34),
      accountNumber: str(acc["accountNumber"], 34),
    },
    raw: {},
  };
  // Drop absent optional fields (exactOptionalPropertyTypes): an unknown field is left out, never guessed.
  return validateTxn(
    Object.fromEntries(
      Object.entries(t).filter(([, v]) => v !== undefined),
    ) as unknown as NormalizedTxn,
  );
}
/** In-memory mock bank for tests and the simulator: never makes network calls. */
export class MockBankAdapter implements ConnectionAdapter {
  readonly bank = "MOCK";
  readonly kind = "mock" as const;
  readonly notificationFormats = ["json"] as const;
  constructor(
    private txns: NormalizedTxn[] = [],
    private pageSize = 500,
  ) {}
  async fetchTransactions(w: FetchWindow): Promise<FetchResult> {
    if (w.signal?.aborted) throw new BankAdapterError("unavailable", true);
    const offset = Number(w.cursor ?? "0");
    if (!Number.isSafeInteger(offset) || offset < 0)
      throw new BankAdapterError("invalid_payload", false);
    const list = this.txns.filter(
      (t) =>
        (!t.account?.iban || t.account.iban === w.accountRef) &&
        (!t.valueDate || (t.valueDate >= w.from && t.valueDate <= w.to)),
    );
    const next = offset + this.pageSize;
    return {
      txns: list.slice(offset, next).map(validateTxn),
      ...(next < list.length ? { nextCursor: String(next) } : {}),
    };
  }
  async testConnection(
    rt: ConnectionRuntime,
    opts: ConnectionTestOptions = {},
  ): Promise<ConnectionTestResult> {
    if (rt.environment !== "test")
      return {
        ok: false,
        code: "environment_refused",
        detail: "MOCK runs only in the test environment",
      };
    if (rt.kind !== this.kind)
      return {
        ok: false,
        code: "unsupported",
        detail: "connection type is not supported by the MOCK adapter",
      };
    if (rt.missing.length) return { ok: false, code: "incomplete", detail: rt.missing.join(",") };
    if (
      rt.mtlsRequired &&
      rt.certExpiresAt &&
      rt.certExpiresAt < new Date().toISOString().slice(0, 10)
    )
      return {
        ok: false,
        code: "certificate_expired",
        detail: "certificate expired",
      };
    const s = opts.scenario ?? "ok";
    if (s === "auth_failed")
      return {
        ok: false,
        code: "auth_failed",
        detail: "simulated authentication failure",
      };
    if (s === "unavailable")
      return {
        ok: false,
        code: "unavailable",
        detail: "simulated bank outage",
      };
    if (s === "certificate_rejected")
      return {
        ok: false,
        code: "certificate_rejected",
        detail: "simulated certificate rejection",
      };
    return { ok: true, code: "ok", detail: "simulated connection succeeded" };
  }
  async verifyNotification(input: NotificationInput): Promise<VerifiedNotification> {
    const delivery = input.headers.get("x-rikaz-delivery") ?? "";
    const ts = Number(input.headers.get("x-rikaz-timestamp") ?? "");
    const sig = input.headers.get("x-rikaz-signature") ?? "";
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(delivery) || !Number.isInteger(ts))
      throw new BankAdapterError("invalid_payload", false, "missing delivery headers");
    if (Math.abs(input.now / 1000 - ts) > MOCK_SIGNATURE_WINDOW_SECONDS)
      throw new BankAdapterError("auth_failed", false, "stale notification");
    if (!safeEqual(sig, await mockSignature(input.key, ts, input.raw)))
      throw new BankAdapterError("auth_failed", false, "bad signature");
    let body: unknown;
    try {
      body = JSON.parse(input.raw);
    } catch {
      throw new BankAdapterError("invalid_payload", false, "body is not JSON");
    }
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new BankAdapterError("invalid_payload", false, "body is not an object");
    const list = (body as { transactions?: unknown }).transactions;
    if (!Array.isArray(list) || list.length > 500)
      throw new BankAdapterError(
        "invalid_payload",
        false,
        "transactions must be an array of at most 500",
      );
    const txns = list.map((x) => mockTxn(x));
    return { deliveryId: delivery, txns };
  }
}

/** Any bank without an adapter built from its official documents: configuration is allowed, every live action refuses without calling out. */
export class PendingSpecAdapter implements ConnectionAdapter {
  readonly kind = "api" as const;
  readonly notificationFormats = [] as const;
  constructor(readonly bank: BankCode) {}
  async fetchTransactions(): Promise<FetchResult> {
    throw new BankAdapterError(
      "not_configured",
      false,
      `${this.bank}: awaiting official bank specification`,
    );
  }
  async testConnection(): Promise<ConnectionTestResult> {
    return {
      ok: false,
      code: "adapter_pending",
      detail: `${this.bank}: awaiting official bank specification`,
    };
  }
  async verifyNotification(): Promise<VerifiedNotification> {
    throw new BankAdapterError(
      "not_configured",
      false,
      `${this.bank}: awaiting official bank specification`,
    );
  }
}
/** Statement file adapter contract; parsing lives in statement-parser.ts and the import wizard. */
export class FileImportAdapter {
  readonly kind = "file" as const;
  constructor(readonly bank: BankCode) {}
  async fetchTransactions(): Promise<FetchResult> {
    throw new BankAdapterError("unsupported", false, "file import is not implemented yet");
  }
}
const registry = new Map<string, () => ConnectionAdapter>([
  ["MOCK", () => new MockBankAdapter()],
  ["SNB", () => new SnbBankAdapter()],
  ["RJHI", () => new RjhiBankAdapter()],
]);
/** Every bank code resolves: banks without an official adapter get PendingSpecAdapter (no bank-specific code here). */
export function adapterFor(bank: BankCode): ConnectionAdapter {
  const f = registry.get(bank);
  return f ? f() : new PendingSpecAdapter(bank);
}
export function registerAdapter(bank: BankCode, make: () => ConnectionAdapter) {
  registry.set(bank, make);
}
