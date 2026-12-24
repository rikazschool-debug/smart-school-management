import {
  BankAdapterError,
  type FetchWindow,
  type NormalizedTxn,
  type NotificationInput,
} from "./types";
import { SnbBankAdapter, type IsolatedSnbProtocol } from "./snb";
import {
  decodeSnbNotification,
  selectSnbStatementEnvelope,
  type SnbNotificationPolicy,
  type SnbResponseSchema,
} from "./snb-isd";
import { snbStatementRequest, signSnbRequest, snbHttpHeaders, snbHttpError } from "./snb-requests";
import { decodeSnbStatements, type SnbStatementService } from "./snb-services";
import { swiftTransactions, type SwiftEntry } from "./snb-swift";
import { sha256Hex } from "./connection-crypto";

export interface IsolatedIsdContract {
  mode: "isolated";
  notification: SnbNotificationPolicy;
  verify(raw: string, input: NotificationInput): Promise<boolean>;
  ackHeader: Record<string, string>;
  service: SnbStatementService;
  schema: SnbResponseSchema;
  corporateId: string;
  clientId: string;
  clientSecret: string;
  identifier?: string;
  /** Explicit test contract; this is NOT an inferred SNB retention/window policy. */
  maxDays: number;
  account: string;
  iban: string;
  currency: string;
  signingPart: "root-value" | "root-member";
  sign(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>>;
  reference(): string;
  identify(entry: SwiftEntry): Pick<NormalizedTxn, "bankTxnId" | "bankRef" | "reversalOfBankTxnId">;
  /** No endpoint or network implementation is accepted here, only the isolated transport boundary. */
  post(
    bytes: Uint8Array<ArrayBuffer>,
    headers: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<{ status: number; body: unknown; errorCode?: string }>;
  probe: { from: string; to: string };
  /** Local batches over a documented complete response; never an invented bank pagination parameter. */
  localBatching?: boolean;
  requireStatement?: boolean;
}

/** Fully wired documented codecs; never registered by adapterFor or used by the live gateway. */
export function createIsolatedIsdAdapter(c: IsolatedIsdContract): SnbBankAdapter {
  if (
    c.mode !== "isolated" ||
    !Number.isSafeInteger(c.maxDays) ||
    c.maxDays < 1 ||
    !c.notification.accounts.has(c.account)
  )
    throw new BankAdapterError("not_configured", false);
  const fetch = async (window: FetchWindow) => {
    if (window.accountRef !== c.iban || (window.cursor !== undefined && !c.localBatching))
      throw new BankAdapterError("invalid_payload", false);
    let cursor: { v: number; offset: number; digest: string; window: string } | undefined;
    if (window.cursor) {
      try {
        cursor = JSON.parse(atob(window.cursor));
      } catch {
        throw new BankAdapterError("invalid_payload", false);
      }
      if (
        !cursor ||
        cursor.v !== 1 ||
        !Number.isSafeInteger(cursor.offset) ||
        cursor.offset < 500 ||
        cursor.offset > 10000 ||
        cursor.offset % 500 ||
        !/^[a-f0-9]{64}$/.test(cursor.digest) ||
        cursor.window !== (await sha256Hex(`${window.accountRef}|${window.from}|${window.to}`))
      )
        throw new BankAdapterError("invalid_payload", false);
    }
    if (window.signal?.aborted) throw new BankAdapterError("unavailable", true);
    const request = snbStatementRequest(c.service, {
      corporateId: c.corporateId,
      reference: c.reference(),
      account: c.account,
      from: window.from,
      to: window.to,
      ...(c.identifier ? { identifier: c.identifier } : {}),
    });
    const span = (Date.parse(window.to) - Date.parse(window.from)) / 86400000 + 1;
    if (!Number.isSafeInteger(span) || span < 1 || span > c.maxDays)
      throw new BankAdapterError("invalid_payload", false);
    const wire = await signSnbRequest(request, c.signingPart, c.sign);
    const response = await c.post(
      wire.bytes,
      snbHttpHeaders(c.clientId, c.clientSecret),
      window.signal,
    );
    if (response.status !== 200) throw snbHttpError(response.status, response.errorCode);
    const statements = await decodeSnbStatements(
      response.body,
      c.service,
      c.account,
      c.currency,
      (body) => selectSnbStatementEnvelope(body, c.service, c.schema),
    );
    if (!statements.length && c.requireStatement) throw new BankAdapterError("unavailable", true);
    const txns = statements.flatMap((s) =>
      swiftTransactions(s, c.identify).map((t) => ({
        ...t,
        account: { accountNumber: s.account, iban: c.iban },
      })),
    );
    if (txns.length > (c.localBatching ? 10000 : 500))
      throw new BankAdapterError("invalid_payload", false);
    if (c.localBatching) {
      const digest = await sha256Hex(JSON.stringify(txns));
      // A changed intra-day source restarts a local batch; existing immutable IDs de-duplicate already saved rows.
      const offset = cursor?.digest === digest ? cursor.offset : 0;
      return {
        txns: txns.slice(offset, offset + 500),
        ...(offset + 500 < txns.length
          ? {
              nextCursor: btoa(
                JSON.stringify({
                  v: 1,
                  offset: offset + 500,
                  digest,
                  window: await sha256Hex(`${window.accountRef}|${window.from}|${window.to}`),
                }),
              ),
            }
          : {}),
      };
    }
    // Completeness remains a separate evidence decision; never certify Postgres coverage here.
    return { txns };
  };
  const protocol: IsolatedSnbProtocol = {
    mode: "isolated",
    verify: c.verify,
    decode: (tree) => decodeSnbNotification(tree, c.notification),
    ackHeader: c.ackHeader,
    fetch,
    test: async () => {
      await fetch({ accountRef: c.iban, from: c.probe.from, to: c.probe.to });
      return true;
    },
  };
  return new SnbBankAdapter(protocol);
}
