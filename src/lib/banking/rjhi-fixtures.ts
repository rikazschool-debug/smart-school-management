import { BankAdapterError, type NotificationInput } from "./types";
import { hmacSha256Hex, safeEqual } from "./connection-crypto";
import {
  parseRjhiFixture,
  rjhiFixtureTxnSchema,
  RJHI_FIXTURE_SCHEMA,
  type RjhiFixtureTxn,
  type RjhiIsolatedContract,
} from "./rjhi-contract";
import { RjhiBankAdapter } from "./rjhi";

/** Deliberately named Rikaz fixture authentication; NEVER an Al Rajhi signature/header contract. */
export async function rjhiFixtureSignature(key: string, raw: string) {
  return hmacSha256Hex(key, `${RJHI_FIXTURE_SCHEMA}\n${raw}`);
}
export interface RjhiFixtureOptions {
  accounts: RjhiIsolatedContract["accounts"];
  transactions: readonly RjhiFixtureTxn[];
  fixtureKey: string;
  pageSize: number;
  maxWindowDays: number;
  probe: RjhiIsolatedContract["probe"];
  failure?: "auth_failed" | "unavailable" | "rate_limited";
}
/** Memory-only laboratory. No URL, network, database, bank credentials or alternate finance engine. */
export function createRjhiFixtureAdapter(options: RjhiFixtureOptions): RjhiBankAdapter {
  if (
    !options.fixtureKey ||
    !Number.isSafeInteger(options.pageSize) ||
    options.pageSize < 1 ||
    options.pageSize > 500
  )
    throw new BankAdapterError("not_configured", false);
  const transactions = options.transactions.map((t) =>
    parseRjhiFixture(rjhiFixtureTxnSchema, structuredClone(t)),
  );
  const accounts = options.accounts.map((a) => ({ ...a }));
  const failure = options.failure,
    key = options.fixtureKey,
    pageSize = options.pageSize;
  return new RjhiBankAdapter({
    mode: "isolated",
    schema: RJHI_FIXTURE_SCHEMA,
    accounts,
    maxWindowDays: options.maxWindowDays,
    requiredSecrets: [],
    probe: { ...options.probe },
    verify: async (input: NotificationInput) =>
      safeEqual(
        input.headers.get("x-rikaz-fixture-signature") ?? "",
        await rjhiFixtureSignature(key, input.raw),
      ),
    read: async (request, signal) => {
      if (signal?.aborted) throw new BankAdapterError("unavailable", true);
      if (failure) throw new BankAdapterError(failure, failure !== "auth_failed");
      const list = transactions.filter((t) => t.account.iban === request.accountRef);
      if (request.operation === "details")
        return {
          schema: RJHI_FIXTURE_SCHEMA,
          transaction: list.find((t) => t.bankTxnId === request.transactionId) ?? null,
        };
      const offset = Number(request.cursor ?? "0");
      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        (request.cursor !== undefined && !/^\d+$/.test(request.cursor))
      )
        throw new BankAdapterError("invalid_payload", false);
      const period = list.filter(
        (t) => t.valueDate >= (request.from ?? "") && t.valueDate <= (request.to ?? ""),
      );
      if (offset > period.length) throw new BankAdapterError("invalid_payload", false);
      const next = offset + pageSize;
      return {
        schema: RJHI_FIXTURE_SCHEMA,
        accountRef: request.accountRef,
        transactions: structuredClone(period.slice(offset, next)),
        ...(next < period.length ? { nextCursor: String(next) } : {}),
      };
    },
  });
}

/** Fixture-only arithmetic check. Does not certify trusted statement coverage or approve a settlement. */
export function rjhiFixtureBalance(
  opening: string,
  closing: string,
  transactions: readonly RjhiFixtureTxn[],
) {
  const decimal = /^-?\d{1,12}\.\d{2}$/;
  if (!decimal.test(opening) || !decimal.test(closing))
    throw new BankAdapterError("invalid_payload", false);
  const cents = (s: string) => BigInt(s.replace(".", ""));
  let currency: string | undefined, account: string | undefined;
  const delta = transactions.reduce((sum, value) => {
    const t = parseRjhiFixture(rjhiFixtureTxnSchema, value);
    currency ??= t.currency;
    account ??= t.account.iban;
    if (t.currency !== currency || t.account.iban !== account)
      throw new BankAdapterError("invalid_payload", false);
    return sum + cents(t.amount) * (["in", "return"].includes(t.direction) ? 1n : -1n);
  }, 0n);
  return {
    balanced: cents(opening) + delta === cents(closing),
    trustedCoverage: false as const,
  };
}
