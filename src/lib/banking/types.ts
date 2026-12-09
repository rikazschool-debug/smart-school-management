// Rikaz Banking Gateway — shared contracts (phase 02: types only, no external calls).
// A bank transaction is never a payment: payments are created only by the existing sf_collect flow after accountant approval.
export type BankCode = "SNB" | "RJHI" | "MOCK" | (string & {});
export type TxnSource = "api" | "statement" | "mock";
export type TxnDirection = "in" | "out" | "reversal" | "return";
export type TxnStatus = "received" | "verifying" | "confirmed" | "reversed" | "returned";
export type MatchStatus = "unmatched" | "possible" | "confirmed" | "pending_approval" | "approved" | "rejected";
export type ClaimStatus = "submitted" | "under_review" | "awaiting_txn" | "matched" | "approved" | "rejected" | "cancelled";
export type GroupStatus = "draft" | "pending_approval" | "approved" | "partially_cancelled" | "cancelled" | "reversed";
export type ConnectionState = "disabled" | "configured" | "active" | "error";

/** Bank-neutral transaction shape every adapter must produce before ingest. Amounts are decimal strings (never floats). */
export interface NormalizedTxn {
  source: TxnSource;
  sourceKey?: string;
  bankTxnId?: string;
  bankRef?: string;
  extraRefs?: string[];
  direction: TxnDirection;
  amount: string;
  currency: string;
  occurredAt?: string;
  bookingDate?: string;
  valueDate?: string;
  payerName?: string;
  payerAccountMasked?: string;
  payerAccountHash?: string;
  description?: string;
  reversalOfBankTxnId?: string;
  raw: Record<string, unknown>;
}

export interface FetchWindow { accountRef: string; from: string; to: string; cursor?: string }
export interface FetchResult { txns: NormalizedTxn[]; nextCursor?: string }
export type AdapterErrorCode = "not_configured" | "auth_failed" | "unavailable" | "rate_limited" | "invalid_payload" | "unsupported";
export class BankAdapterError extends Error {
  constructor(readonly code: AdapterErrorCode, readonly retryable: boolean, message?: string) { super(message ?? code); }
}

/** Contract for SNB, Al Rajhi, mock and file adapters. Real bank adapters are written only from official bank documentation (phases 9–10). */
export interface BankAdapter {
  readonly bank: BankCode;
  readonly kind: "api" | "file" | "mock";
  fetchTransactions(window: FetchWindow): Promise<FetchResult>;
  /** Parses a bank notification body after signature verification by the caller's transport. */
  parseNotification?(body: unknown): NormalizedTxn[];
}
