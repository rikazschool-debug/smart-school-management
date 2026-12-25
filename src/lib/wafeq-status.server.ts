import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { API_BASE, createReferenceClient } from "./wafeq";
import { FINANCIAL_CONTRACTS, type DocumentKind, type JsonRow } from "./wafeq/financial";
import { sameDocument, type DispatchRequest } from "./wafeq/worker";
import {
  wafeqSecret,
  approvedRead,
  connectionRead,
  syncReferences,
  type SyncResource,
} from "./wafeq.server";
import { createWafeqAlternateFetch } from "./wafeq-alternate.server";
const kinds: Record<string, { kind: DocumentKind; resource: SyncResource }> = {
  invoice: { kind: "invoice", resource: "invoices" },
  simplified_invoice: { kind: "simplified", resource: "invoices" },
  payment: { kind: "payment", resource: "payments" },
  credit_note: { kind: "credit", resource: "creditNotes" },
  debit_note: { kind: "debit", resource: "debitNotes" },
  bill: { kind: "bill", resource: "bills" },
  expense: { kind: "expense", resource: "expenses" },
  purchase_order: { kind: "purchaseOrder", resource: "purchaseOrders" },
  manual_journal: { kind: "journal", resource: "journals" },
  contact: { kind: "contact", resource: "customers" },
  item: { kind: "item", resource: "items" },
};
async function rpc<T>(name: string, args: JsonRow): Promise<T> {
  const result = await supabaseAdmin.rpc(name as never, args as never);
  if (result.error) throw new Error("wafeq_sync_request_failed");
  return result.data as T;
}
/** Reads CURRENT external state; signed event payloads never overwrite balances or newer documents. */
export async function syncAccountingEvents(
  actor: string,
  org: string,
  connection: string,
  fetchImpl: typeof fetch = fetch,
) {
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "manage",
  });
  const read =
    process.env["RIKAZ_PAYMENT_RUNTIME"] === "production" ? connectionRead : approvedRead;
  const initial = await wafeqSecret(connection);
  const initialApproval = read(initial, connection, "organization");
  let processed = 0,
    needsReview = 0;
  for (let count = 0; count < 20; count += 1) {
    const event = await rpc<JsonRow | null>("_wf_event_claim", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _revision: initial["revision"],
      _approval_id: initialApproval.id,
    });
    if (!event) break;
    const contract = kinds[String(event["event_type"]).split(".")[0] ?? ""];
    const payload = event["payload"] as JsonRow;
    const nested = payload["payload"] as JsonRow | undefined;
    const documentId = String(nested?.["id"] ?? "");
    if (!contract || !/^[A-Za-z0-9_-]{1,200}$/.test(documentId)) {
      await rpc("_wf_event_read_finish_fenced", {
        _actor: actor,
        _org: org,
        _connection: connection,
        _revision: initial["revision"],
        _approval_id: initialApproval.id,
        _resource: "organization",
        _event_id: event["event_id"],
        _attempt: event["attempt"],
        _matched: false,
      });
      needsReview++;
      continue;
    }
    const secret: JsonRow = {
      ...(await wafeqSecret(connection)),
      connection_id: connection,
    };
    const transport = createWafeqAlternateFetch(secret) ?? fetchImpl;
    const approval = read(secret, connection, contract.resource);
    if (approval.organization !== event["organization_id"])
      throw new Error("event_organization_changed");
    const guardedFetch: typeof fetch = async (input, init) => {
      const current = await wafeqSecret(connection);
      const a = read(current, connection, contract.resource);
      if (a.id !== approval.id || current["revision"] !== secret["revision"])
        throw new Error("event_approval_changed");
      await rpc("_wf_read_check", {
        _actor: actor,
        _connection: connection,
        _revision: secret["revision"],
        _organization: approval.organization,
        _resource: contract.resource,
        _action: "manage",
      });
      return transport(input, init);
    };
    const client = createReferenceClient({
      fetch: guardedFetch,
      auth:
        secret["auth_method"] === "oauth"
          ? { kind: "bearer", value: String(secret["access_token"] ?? "") }
          : { kind: "apiKey", value: String(secret["api_key"] ?? "") },
      organization: approval.organization,
    });
    const current = (await client.getDocument(
      `${API_BASE}${FINANCIAL_CONTRACTS[contract.kind].path}${encodeURIComponent(documentId)}/`,
    )) as JsonRow;
    const operation = await supabaseAdmin
      .from("wf_operations")
      .select("request_payload,operation")
      .eq("connection_id", connection)
      .eq("wafeq_id", documentId)
      .limit(2);
    if (operation.error) throw new Error("event_operation_unavailable");
    const original = operation.data.length === 1 ? operation.data[0] : undefined;
    const expectedPayload = original?.request_payload as JsonRow | undefined;
    const request: DispatchRequest = {
      kind: contract.kind,
      method: "POST",
      payload: Object.fromEntries(
        Object.entries(expectedPayload ?? {}).filter(([key]) => !key.startsWith("_")),
      ),
      idempotencyKey: "",
      organization: approval.organization,
      documentId,
    };
    const matched =
      !!original &&
      sameDocument(request, {
        ...current,
        organization_id: approval.organization,
        _kind: contract.kind,
      });
    await rpc("_wf_event_read_finish_fenced", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _revision: secret["revision"],
      _approval_id: approval.id,
      _resource: contract.resource,
      _event_id: event["event_id"],
      _attempt: event["attempt"],
      _matched: matched,
    });
    if (matched) processed++;
    else needsReview++;
  }
  return { processed, needsReview, noBalanceChanges: true };
}
/** Initial, manual and incremental reads reuse the same authorized reference pipeline. */
export async function synchronizeAccounting(
  actor: string,
  org: string,
  connection: string,
  resources: SyncResource[],
  fetchImpl: typeof fetch = fetch,
  trigger = "manual",
) {
  const reference = resources.length
    ? await syncReferences(actor, connection, resources, fetchImpl, trigger)
    : { ok: true as const };
  if (!reference.ok)
    return {
      ok: false,
      processed: 0,
      needsReview: 0,
      noBalanceChanges: true,
      error: reference.error,
      retryAfterSeconds: reference.retryAfterSeconds,
    };
  const events = await syncAccountingEvents(actor, org, connection, fetchImpl);
  return { ok: true, ...events };
}
/** New-student contact automation reuses the owner-checked durable execution and never retries an unknown write blindly. */
export async function runWafeqContactAutoWorker(limit = 10) {
  let completed = 0,
    review = 0;
  for (let index = 0; index < Math.max(1, Math.min(limit, 20)); index += 1) {
    const claim = await rpc<JsonRow | null>("_wf_p2_contact_auto_claim", {});
    if (!claim) break;
    try {
      const { executePhase2Contact } = await import("./wafeq-phase2-contact.server");
      const result = await executePhase2Contact(
        String(claim["actor"]),
        String(claim["org"]),
        String(claim["connection"]),
        String(claim["student"]),
        true,
      );
      if (!result.persistenceVerified) throw new Error("contact_persistence_unverified");
      await rpc("_wf_p2_contact_auto_finish", {
        _id: claim["id"],
        _lease: claim["lease"],
        _state: "succeeded",
        _reason: "",
      });
      completed++;
    } catch {
      await rpc("_wf_p2_contact_auto_finish", {
        _id: claim["id"],
        _lease: claim["lease"],
        _state: "review",
        _reason: "contact_execution_review",
      });
      review++;
    }
  }
  return { completed, review, financialPostingEnabled: false };
}
/** Scheduler-only worker: read authority is re-derived from the live approval on every claim. */
export async function runWafeqSyncWorker(limit = 5) {
  let completed = 0,
    deferred = 0;
  for (let index = 0; index < Math.max(1, Math.min(limit, 20)); index += 1) {
    const claim = await rpc<JsonRow | null>("_wf_sync_claim", {});
    if (!claim) break;
    const connection = String(claim["connection"]);
    try {
      const resources = (Array.isArray(claim["resources"]) ? claim["resources"] : []).map(
        String,
      ) as SyncResource[];
      const result = await synchronizeAccounting(
        String(claim["actor"]),
        String(claim["org"]),
        connection,
        resources,
        fetch,
        "auto",
      );
      await rpc("_wf_sync_finish", {
        _connection: connection,
        _lease: claim["lease"],
        _ok: result.ok,
        _error: result.ok
          ? null
          : "retryAfterSeconds" in result && Number(result.retryAfterSeconds) > 0
            ? `retry_after:${Number(result.retryAfterSeconds)}`
            : "error" in result
              ? String(result.error).slice(0, 250)
              : "sync_deferred",
      });
      if (result.ok) completed++;
      else deferred++;
    } catch {
      try {
        await rpc("_wf_sync_finish", {
          _connection: connection,
          _lease: claim["lease"],
          _ok: false,
          _error: "sync_failed",
        });
      } catch {
        // A newer claim owns the queue row now; a stale reader must not crash the scheduler.
      }
      deferred++;
    }
  }
  return {
    completed,
    deferred,
    noBalanceChanges: true,
    financialPostingEnabled: false,
  };
}
