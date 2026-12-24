/** Resource dispatch shared by the isolated worker and future authorized transport.
 * No global fetch, credentials, timers, queues, or accounting writes. */
import { resourcePayload } from "./writable-fields";
import {
  FINANCIAL_CONTRACTS,
  money,
  validateContract,
  requestHash,
  type DocumentKind,
  type JsonRow,
} from "./financial";
import { sameAccountingDocument } from "./accounting-normalize";
import { preflightPrepaymentDeductions } from "./prepayment-proof";
import { isIssuedInvoice } from "./approved-invoice";

export interface DispatchRequest {
  kind: DocumentKind;
  method: "POST" | "PATCH";
  documentId?: string;
  payload: JsonRow;
  idempotencyKey: string;
  organization: string;
}
export type DispatchResponse = {
  status: number;
  document?: JsonRow;
  retryAfterSeconds?: number;
};
export interface FinancialProvider {
  readonly mode: "isolated" | "external";
  authorize?: () => Promise<boolean>;
  request(request: DispatchRequest & { path: string }): Promise<DispatchResponse>;
  retrieve(kind: DocumentKind, id: string, organization: string): Promise<JsonRow | null>;
  availablePrepayments?(input: {
    organization: string;
    contact?: string;
    invoice?: string;
    branch?: string;
    project?: string;
    placeOfSupply?: string;
  }): Promise<{ complete: boolean; documents: JsonRow[] }>;
  search(
    kind: DocumentKind,
    externalId: string,
    organization: string,
  ): Promise<{ complete: boolean; documents: JsonRow[] }>;
}
export type WorkerOutcome = {
  outcome: "succeeded" | "retry" | "unknown" | "needs_review" | "dead_letter";
  retrySeconds: number;
  result: JsonRow;
};
const review = (code: string): WorkerOutcome => ({
  outcome: "needs_review",
  retrySeconds: 0,
  result: { synthetic: true, code, noExternalRequest: true },
});
export async function dispatchFinancial(
  provider: FinancialProvider,
  request: DispatchRequest,
  blockers: string[] = [],
  attempt = 1,
): Promise<WorkerOutcome> {
  if (
    provider.mode !== "isolated" &&
    (provider.mode !== "external" || !(await provider.authorize?.()))
  )
    throw new Error("external_posting_disabled");
  if (blockers.length)
    return {
      ...review("policy_or_dependency_missing"),
      result: { synthetic: true, blockers, noExternalRequest: true },
    };
  if (/__wf_dependency__|\[\[wafeq:|"\$wf_dependency"/.test(JSON.stringify(request.payload)))
    return review("dependency_official_id_missing");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      request.idempotencyKey,
    )
  )
    return review("invalid_idempotency_key");
  if (!request.organization || (request.method === "PATCH" && !request.documentId))
    return review("official_identity_required");
  let payload: JsonRow;
  try {
    payload = validateContract(
      request.kind,
      resourcePayload(request.kind, request.payload),
      request.method,
    );
  } catch {
    return review("invalid_contract");
  }
  if (
    request.kind === "invoice" &&
    Array.isArray(payload["prepayments"]) &&
    payload["prepayments"].length
  ) {
    try {
      await preflightPrepaymentDeductions(provider, { ...request, payload });
    } catch (error) {
      const code =
        error instanceof Error && /^[a-z_]+$/.test(error.message)
          ? error.message
          : "prepayment_preflight_failed";
      return review(code);
    }
  }
  const path =
    FINANCIAL_CONTRACTS[request.kind].path +
    (request.method === "PATCH" ? `${encodeURIComponent(request.documentId!)}/` : "");
  try {
    const response = await provider.request({ ...request, payload, path });
    if (response.status === 429)
      return {
        outcome: attempt >= 5 ? "dead_letter" : "retry",
        retrySeconds: Math.max(1, response.retryAfterSeconds ?? 60, Math.min(3600, 2 ** attempt)),
        result: { synthetic: true, code: "rate_limited" },
      };
    // A write can have committed before a 5xx or a lost response. Never blindly retry.
    if (response.status >= 500)
      return {
        outcome: "unknown",
        retrySeconds: 0,
        result: { synthetic: true, code: "ambiguous_write" },
      };
    if (response.status === 409) return review("document_conflict");
    if (response.status < 200 || response.status >= 300)
      return {
        outcome: "dead_letter",
        retrySeconds: 0,
        result: {
          synthetic: true,
          code: "provider_rejected",
          status: response.status,
        },
      };
    if (!response.document?.["id"])
      return {
        outcome: "unknown",
        retrySeconds: 0,
        result: { synthetic: true, code: "missing_document_identity" },
      };
    if (provider.mode === "external") {
      const current = await provider.retrieve(
        request.kind,
        String(response.document["id"]),
        request.organization,
      );
      if (
        !current ||
        !sameDocument(
          { ...request, payload, documentId: String(response.document["id"]) },
          current,
        ) ||
        (request.kind === "payment" && !officialPaymentPosted(current))
      )
        return {
          outcome: "unknown",
          retrySeconds: 0,
          result: { synthetic: false, code: "readback_not_proven" },
        };
      return {
        outcome: "succeeded",
        retrySeconds: 0,
        result: {
          synthetic: false,
          documentId: String(current["id"]),
          kind: request.kind,
          requestHash: requestHash(payload),
          providerAcceptance: true,
          readbackVerified: true,
        },
      };
    }
    return {
      outcome: "succeeded",
      retrySeconds: 0,
      result: {
        synthetic: true,
        documentId: String(response.document["id"]),
        kind: request.kind,
        requestHash: requestHash(payload),
        providerAcceptance: false,
        noExternalRequest: true,
      },
    };
  } catch {
    return {
      outcome: "unknown",
      retrySeconds: 0,
      result: { synthetic: true, code: "response_lost" },
    };
  }
}
/** Strict proof includes resource, canonical organization, official ID, all request fields,
 * including lines/contact/branch/allocations. An incomplete search never establishes uniqueness. */
export function sameDocument(expected: DispatchRequest, actual: JsonRow): boolean {
  if (
    !actual["id"] ||
    actual["organization_id"] !== expected.organization ||
    actual["_kind"] !== expected.kind
  )
    return false;
  if (expected.documentId && String(actual["id"]) !== expected.documentId) return false;
  // Wafeq maps an issued FINALIZED invoice to SENT, or PARTIALLY_PAID after
  // an exact prepayment deduction. The journal and balance equation must prove it.
  const requestedDeductions = Array.isArray(expected.payload["prepayments"])
    ? (expected.payload["prepayments"] as JsonRow[])
    : [];
  const actualDeductions = Array.isArray(actual["prepayments"])
    ? (actual["prepayments"] as JsonRow[])
    : [];
  const partialDeduction =
    expected.kind === "invoice" &&
    actual["status"] === "PARTIALLY_PAID" &&
    requestedDeductions.length > 0 &&
    actualDeductions.length === requestedDeductions.length &&
    actualDeductions.every(
      (row) =>
        money(row["total"]) ===
        money(row["amount"]) + money(row["tax_amount"]) + money(row["rounding_amount"]),
    ) &&
    money(actual["amount"]) - money(actual["balance"]) ===
      actualDeductions.reduce((sum, row) => sum + money(row["total"]), 0n) &&
    money(actual["balance"]) > 0n;
  const comparable =
    expected.kind === "invoice" &&
    expected.payload["status"] === "FINALIZED" &&
    (actual["status"] === "SENT" || partialDeduction) &&
    isIssuedInvoice(actual)
      ? { ...actual, status: "FINALIZED" }
      : actual;
  const projection = Object.fromEntries(
    Object.keys(expected.payload).map((k) => [k, comparable[k]]),
  );
  return sameAccountingDocument(expected.payload, projection);
}
function officialPaymentPosted(document: JsonRow) {
  const journal = document["journal"];
  return typeof journal === "string"
    ? journal.length > 0
    : !!journal && typeof journal === "object" && typeof (journal as JsonRow)["id"] === "string";
}
export async function recoverFinancial(
  provider: FinancialProvider,
  request: DispatchRequest,
): Promise<WorkerOutcome> {
  if (
    provider.mode !== "isolated" &&
    (provider.mode !== "external" || !(await provider.authorize?.()))
  )
    throw new Error("external_posting_disabled");
  const found = request.documentId
    ? {
        complete: true,
        documents: [
          await provider.retrieve(request.kind, request.documentId, request.organization),
        ].filter((x): x is JsonRow => x !== null),
      }
    : await provider.search(
        request.kind,
        String(request.payload["external_id"] ?? ""),
        request.organization,
      );
  const candidates = found.complete
    ? found.documents.filter(
        (document) =>
          sameDocument(request, document) &&
          (provider.mode !== "external" ||
            request.kind !== "payment" ||
            officialPaymentPosted(document)),
      )
    : [];
  if (
    !found.complete ||
    (request.payload["external_id"] != null && found.documents.length !== 1) ||
    candidates.length !== 1 ||
    !candidates[0]
  )
    return review("recovery_not_proven");
  return {
    outcome: "succeeded",
    retrySeconds: 0,
    result: {
      synthetic: provider.mode === "isolated",
      recovered: true,
      documentId: String(candidates[0]["id"]),
      providerAcceptance: provider.mode === "external",
      noExternalRequest: provider.mode === "isolated",
    },
  };
}
export interface AccountingEvent {
  id: string;
  eventType: string;
  organization: string | null;
  payload: JsonRow;
}
const eventKinds: Record<string, DocumentKind> = {
  invoice: "invoice",
  simplified_invoice: "simplified",
  payment: "payment",
  credit_note: "credit",
  debit_note: "debit",
  bill: "bill",
  expense: "expense",
  purchase_order: "purchaseOrder",
  manual_journal: "journal",
  contact: "contact",
  item: "item",
};
export async function inspectAccountingEvent(
  provider: FinancialProvider,
  event: AccountingEvent,
  expected?: DispatchRequest,
): Promise<{
  state: "processed" | "ignored" | "needs_review";
  result: JsonRow;
}> {
  if (
    provider.mode !== "isolated" &&
    (provider.mode !== "external" || !(await provider.authorize?.()))
  )
    throw new Error("external_posting_disabled");
  if (event.eventType === "webhook.test")
    return {
      state: "ignored",
      result: { testEvent: true, noBalanceChanges: true },
    };
  const kind = eventKinds[event.eventType.split(".")[0] ?? ""];
  if (
    !kind ||
    !event.organization ||
    !event.payload["id"] ||
    !expected ||
    expected.organization !== event.organization ||
    expected.kind !== kind
  )
    return {
      state: "needs_review",
      result: { code: "unresolved_event_identity", noBalanceChanges: true },
    };
  // Always retrieve current state; event occurrence time must not overwrite newer state.
  const current = await provider.retrieve(kind, String(event.payload["id"]), event.organization);
  const matched =
    !!current && sameDocument({ ...expected, documentId: String(event.payload["id"]) }, current);
  return {
    state: matched ? "processed" : "needs_review",
    result: {
      code: matched ? "current_document_matches" : "current_document_differs",
      noBalanceChanges: true,
      synthetic: true,
    },
  };
}
