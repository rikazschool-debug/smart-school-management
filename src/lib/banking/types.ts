// Rikaz Banking Gateway — shared contracts (phase 02: types only, no external calls).
// A bank transaction is never a payment: payments are created only by the existing sf_collect flow after accountant approval.
export type BankCode = "SNB" | "RJHI" | "MOCK" | (string & {});
export type TxnSource = "api" | "statement" | "mock";
export type TxnDirection = "in" | "out" | "reversal" | "return";
export type TxnStatus = "received" | "verifying" | "confirmed" | "reversed" | "returned";
export type MatchStatus =
  "unmatched" | "possible" | "confirmed" | "pending_approval" | "approved" | "rejected";
export type ClaimStatus =
  "submitted" | "under_review" | "awaiting_txn" | "matched" | "approved" | "rejected" | "cancelled";
export type GroupStatus =
  "draft" | "pending_approval" | "approved" | "partially_cancelled" | "cancelled" | "reversed";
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
  /** Account the bank says the transaction belongs to; resolved on the server inside the connection's own group only. */
  account?: { iban?: string | undefined; accountNumber?: string | undefined };
  raw: Record<string, unknown>;
}

export interface FetchWindow {
  accountRef: string;
  from: string;
  to: string;
  cursor?: string;
  signal?: AbortSignal;
}
export interface FetchResult {
  txns: NormalizedTxn[];
  nextCursor?: string;
}
export type AdapterErrorCode =
  | "not_configured"
  | "auth_failed"
  | "unavailable"
  | "rate_limited"
  | "invalid_payload"
  | "unsupported";
export class BankAdapterError extends Error {
  constructor(
    readonly code: AdapterErrorCode,
    readonly retryable: boolean,
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** Contract for SNB, Al Rajhi, mock and file adapters. Real bank adapters are written only from official bank documentation (phases 9–10). */
export interface BankAdapter {
  readonly bank: BankCode;
  readonly kind: "api" | "file" | "mock";
  fetchTransactions(window: FetchWindow, runtime?: ConnectionRuntime): Promise<FetchResult>;
  /** Parses a bank notification body after signature verification by the caller's transport. */
  parseNotification?(body: unknown): NormalizedTxn[];
}

// ── Phase 8.5: bank-neutral connection contract ─────────────────────────────
// Rikaz never invents a bank's protocol: these shapes describe what the owner configures; each bank's adapter
// (written only from that bank's official documents) decides how to use them. The database decides completeness.
export type AuthMethod =
  | "oauth2_client_credentials"
  | "api_key"
  | "hmac_signature"
  | "basic"
  | "sftp_key"
  | "file_only"
  | "snb_rsa_mtls";
export type SecretKind =
  | "client_id"
  | "client_secret"
  | "api_key"
  | "hmac_key"
  | "basic_password"
  | "sftp_key"
  | "certificate"
  | "private_key"
  | "ca_bundle"
  | "notify_key"
  | "signing_certificate"
  | "signing_private_key"
  | "bank_client_certificate"
  | "transport_key";
export const SECRET_KINDS: readonly SecretKind[] = [
  "client_id",
  "client_secret",
  "api_key",
  "hmac_key",
  "basic_password",
  "sftp_key",
  "certificate",
  "private_key",
  "ca_bundle",
  "notify_key",
  "signing_certificate",
  "signing_private_key",
  "bank_client_certificate",
];
export type ConnectionStatus =
  "awaiting_bank" | "configured" | "verified" | "active" | "error" | "suspended" | "disabled";

/** Decrypted runtime view handed to an adapter on the server only (never returned to the browser). */
export interface ConnectionRuntime {
  connectionId: string;
  bankCode: BankCode;
  kind: "api" | "sftp" | "file" | "mock";
  environment: "test" | "production";
  authMethod: AuthMethod;
  mtlsRequired: boolean;
  apiUrl: string | null;
  tokenUrl: string | null;
  sftpHost: string | null;
  sftpPort: number | null;
  scopes: string | null;
  certExpiresAt: string | null;
  missing: string[];
  secrets: Partial<Record<SecretKind, string>>;
  protocolConfig?: unknown;
  configRevision?: number;
  notifyToken?: string;
  accounts?: { accountNumber: string; iban: string; currency: string }[];
}
export interface ConnectionTestOptions {
  scenario?: "ok" | "auth_failed" | "unavailable" | "certificate_rejected";
}
export interface ConnectionTestResult {
  ok: boolean;
  code: string;
  detail: string;
}
export interface NotificationInput {
  headers: Headers;
  raw: string;
  key: string;
  now: number;
  verifiedClientCertificate?: string;
}
export interface VerifiedNotification {
  deliveryId: string;
  txns: NormalizedTxn[];
  ackSequence?: string;
}
export type NotificationFormat = "json" | "xml";

export interface ConnectionAdapter extends BankAdapter {
  testConnection(
    rt: ConnectionRuntime,
    opts?: ConnectionTestOptions,
  ): Promise<ConnectionTestResult>;
  /** Body formats this adapter accepts; anything else is refused before verification. Empty = notifications unsupported (fail closed). */
  readonly notificationFormats: readonly NotificationFormat[];
  verifyNotification(input: NotificationInput): Promise<VerifiedNotification>;
  /** Bank-specific ACK only after the shared atomic ingest succeeds. */
  notificationAck?(verified: VerifiedNotification): Response;
}
