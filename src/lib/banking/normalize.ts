import type { NormalizedTxn } from "./types";
import { BankAdapterError } from "./types";

/** ISO 13616 mod-97 check; Saudi IBANs must be 24 characters. Mirrors public._bank_iban_ok. */
export function ibanValid(input: string): boolean {
  const s = input.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith("SA") && s.length !== 24) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let m = 0;
  for (const d of r) m = (m * 10 + Number(d)) % 97;
  return m === 1;
}
export function createMockIban(): string {
  const account = Array.from({ length: 18 }, () => Math.floor(Math.random() * 10)).join("");
  const bban = `00${account}`;
  const rearranged = `${bban}281000`;
  let remainder = 0;
  for (const digit of rearranged) remainder = (remainder * 10 + Number(digit)) % 97;
  return `SA${String(98 - remainder).padStart(2, "0")}${bban}`;
}
export const maskIban = (v: string) =>
  v.length <= 6 ? "****" : v.slice(0, 4) + "*".repeat(Math.max(v.length - 8, 0)) + v.slice(-4);

const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
/** Validates a normalized transaction; throws invalid_payload. Never guesses missing identifiers. */
export function validateTxn(t: NormalizedTxn): NormalizedTxn {
  if (!AMOUNT.test(t.amount) || Number(t.amount) <= 0)
    throw new BankAdapterError("invalid_payload", false, "amount");
  if (!["in", "out", "reversal", "return"].includes(t.direction))
    throw new BankAdapterError("invalid_payload", false, "direction");
  if (!/^[A-Z]{3}$/.test(t.currency))
    throw new BankAdapterError("invalid_payload", false, "currency");
  if ((t.direction === "reversal" || t.direction === "return") && !t.reversalOfBankTxnId)
    throw new BankAdapterError("invalid_payload", false, "reversal_of");
  return t;
}
/** Identity used for de-duplication: bank id, then bank ref. Amount, date or payer name are never an identity. Null = keep for review. */
export function dedupeKey(accountId: string, t: NormalizedTxn): string | null {
  if (t.bankTxnId) return `${accountId}:id:${t.bankTxnId}`;
  if (t.bankRef) return `${accountId}:${t.direction}:ref:${t.bankRef}`;
  return null;
}
/** Shape passed to the service-only _bank_txn_ingest RPC. */
export function toIngestPayload(t: NormalizedTxn) {
  return {
    source: t.source,
    source_key: t.sourceKey,
    bank_txn_id: t.bankTxnId,
    bank_ref: t.bankRef,
    extra_refs: t.extraRefs ?? [],
    direction: t.direction,
    amount: t.amount,
    currency: t.currency,
    occurred_at: t.occurredAt,
    booking_date: t.bookingDate,
    value_date: t.valueDate,
    payer_name: t.payerName,
    payer_account_masked: t.payerAccountMasked,
    payer_account_hash: t.payerAccountHash,
    description: t.description,
    raw: t.raw,
  };
}
/** Shape passed to the service-only _bank_notify_ingest RPC: the account is resolved there, inside the connection's own group. */
export function toNotifyPayload(t: NormalizedTxn) {
  const { raw: _raw, source: _source, source_key: _key, ...rest } = toIngestPayload(t);
  return {
    ...rest,
    account: {
      iban: t.account?.iban,
      account_number: t.account?.accountNumber,
    },
    reversal_of_bank_txn_id: t.reversalOfBankTxnId,
  };
}
