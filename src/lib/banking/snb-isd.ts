import { BankAdapterError, type NormalizedTxn, type VerifiedNotification } from "./types";
import type { SnbStatementEnvelope, SnbStatementService } from "./snb-services";

const invalid = (): never => {
  throw new BankAdapterError("invalid_payload", false);
};
export function isdObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown, max = 128): string {
  if (typeof value !== "string" || !value || value.length > max) return invalid();
  return value;
}
function optional(value: unknown, max = 2000): string | undefined {
  if (value === undefined || value === "") return undefined;
  return text(value, max);
}
function day(value: string): string {
  if (!/^\d{6}$/.test(value)) return invalid();
  const year = Number(value.slice(0, 2));
  const iso = `${year >= 70 ? 1900 + year : 2000 + year}-${value.slice(2, 4)}-${value.slice(4, 6)}`;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return invalid();
  return iso;
}

export interface SnbNotificationPolicy {
  sender: string;
  receiver: string;
  accounts: ReadonlySet<string>;
  /** ISD defines notification identity, not cross-source transaction identity. Never guess it. */
  identify(
    data: Readonly<Record<string, unknown>>,
  ): Pick<NormalizedTxn, "bankTxnId" | "bankRef" | "reversalOfBankTxnId">;
}

/** ISD pp22–27: exact case and singletons; no aliases, amount rounding or personal-data raw copy. */
export function decodeSnbNotification(
  tree: Record<string, unknown>,
  policy: SnbNotificationPolicy,
): VerifiedNotification {
  const message = isdObject(tree["Message"]),
    header = isdObject(message["Header"]);
  if (text(header["Sender"]) !== policy.sender || text(header["Receiver"]) !== policy.receiver)
    throw new BankAdapterError("auth_failed", false);
  const stamp = text(header["TimeStamp"], 32);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(stamp) ||
    Number.isNaN(Date.parse(`${stamp}Z`)) ||
    new Date(`${stamp}Z`).toISOString().slice(0, 19) !== stamp
  )
    return invalid();
  const transaction = isdObject(
    isdObject(isdObject(message["Body"])["CreditConfirmationResponse"])["Transaction"],
  );
  const sequence = text(transaction["SequenceNumber"], 64),
    data = isdObject(transaction["TransactionData2"]);
  const account = text(data["Account"], 14);
  if (!/^\d{14}$/.test(account) || !policy.accounts.has(account)) return invalid();
  text(data["TranType"], 32);
  const dateTime = text(data["DateTime"], 10);
  if (
    !/^\d{10}$/.test(dateTime) ||
    Number(dateTime.slice(6, 8)) > 23 ||
    Number(dateTime.slice(8)) > 59
  )
    return invalid();
  day(dateTime.slice(0, 6));
  const valueDate = day(text(data["ValueDate"], 6));
  const currency = text(data["Currency"], 3),
    amount = text(data["Amount"], 32);
  if (
    !/^[A-Z]{3}$/.test(currency) ||
    !/^\d{1,12}\.\d{2}$/.test(amount) ||
    BigInt(amount.replace(".", "")) <= 0n
  )
    return invalid();
  const kind = text(data["NotificationType"], 3);
  const directions = {
    CR: "in",
    DR: "out",
    RCR: "reversal",
    RDR: "return",
  } as const;
  if (!(kind in directions)) return invalid();
  const direction = directions[kind as keyof typeof directions];
  // Optional in the ISD, but no safe fallback identity is documented when absent.
  const code = optional(data["TransactionCode"], 16);
  if (!code) throw new BankAdapterError("not_configured", false);
  const identity = policy.identify(data);
  if ((direction === "return" || direction === "reversal") && !identity.reversalOfBankTxnId)
    return invalid();
  const description = [
    optional(data["PaymentDetails"]),
    optional(data["TransactionDescription"]),
    optional(data["TransactionDescription2"]),
  ]
    .filter(Boolean)
    .join("\n");
  const refs = [
    optional(data["TransactionReference"]),
    optional(data["UTIReferenceNo"]),
    optional(data["CorpRefNumber"], 36),
    optional(data["UniqueRefNo"]),
  ].filter((v): v is string => v !== undefined);
  const deliveryId = JSON.stringify([account, sequence, code]);
  if (deliveryId.length > 128) return invalid();
  return {
    deliveryId,
    ackSequence: sequence,
    txns: [
      {
        source: "api",
        ...identity,
        direction,
        amount,
        currency,
        valueDate,
        account: { accountNumber: account },
        ...(description ? { description } : {}),
        ...(refs.length ? { extraRefs: refs } : {}),
        raw: {},
      },
    ],
  };
}

export type SnbResponseSchema = "isd-table" | "isd-mt942-sample";
/** ISD pp60/62: choose the inconsistent MT942 table/sample schema explicitly. */
export function selectSnbStatementEnvelope(
  body: unknown,
  service: SnbStatementService,
  schema: SnbResponseSchema,
): SnbStatementEnvelope {
  if (schema === "isd-mt942-sample" && service !== "MT942") return invalid();
  const root = isdObject(isdObject(body)[`${service}StatementRs`]);
  if (root["Fault"] !== undefined) throw new BankAdapterError("unsupported", false);
  const success = isdObject(root["Success"]),
    count = success["TotalAccountStatements"];
  const n =
    typeof count === "number"
      ? count
      : typeof count === "string" && /^\d{1,3}$/.test(count)
        ? Number(count)
        : invalid();
  const parts = success["AccountStatements"];
  if (!Number.isSafeInteger(n) || n < 0 || n > 500 || !Array.isArray(parts) || parts.length !== n)
    return invalid();
  const keys =
    schema === "isd-table"
      ? ["StatusCode", "AccountNumber", "TransactionType", "TransactionData"]
      : ["statusCode", "accountId", "transactionType", "transactionData"];
  const [statusKey, accountKey, typeKey, dataKey] = keys;
  if (!statusKey || !accountKey || !typeKey || !dataKey) return invalid();
  return {
    count: n,
    statements: parts.map((p: unknown) => {
      const part = isdObject(p);
      if (text(part[statusKey], 4) !== "0") throw new BankAdapterError("unsupported", false);
      if (text(part[typeKey], 5) !== service) return invalid();
      return {
        account: text(part[accountKey], 32),
        transactionData: text(part[dataKey], 5 * 1024 * 1024),
      };
    }),
  };
}

export interface SnbDetails {
  processingDate: string;
  postingDate: string;
  postingTime: string;
  amount: string;
  currency: string;
  journalId: string;
  transactionCode: string;
  description: string;
}
/** ISD pp159–160 sample response. Enrichment only; no transaction/payment is created. */
export function decodeSnbDetails(body: unknown): SnbDetails {
  const root = isdObject(isdObject(body)["GetTransactionDetailsRes"]);
  if (root["Fault"] !== undefined) throw new BankAdapterError("unsupported", false);
  const t = isdObject(root["Transaction"]),
    a = isdObject(t["Amount"]);
  const amount = text(a["Amount"], 32),
    currency = text(a["Currency"], 3);
  if (!/^-?\d{1,12}\.\d{2}$/.test(amount) || !/^[A-Z]{3}$/.test(currency)) return invalid();
  return {
    processingDate: text(t["ProcessingDate"], 10),
    postingDate: text(t["PostingDate"], 10),
    postingTime: text(t["PostingTime"], 16),
    amount,
    currency,
    journalId: text(t["JournalId"]),
    transactionCode: text(t["TransactionCode"]),
    description: [
      optional(t["TransactionDescription"]),
      optional(t["TransactionExtraDescription"]),
      optional(t["TransactionDescription4"]),
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
