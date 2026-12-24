import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { JsonRow } from "./wafeq/financial";
import type { FinancialProvider, DispatchRequest } from "./wafeq/worker";
import { dispatchFinancial, recoverFinancial } from "./wafeq/worker";
import { isIssuedInvoice } from "./wafeq/approved-invoice";
import { ensurePaymentInvoicesIssued } from "./wafeq/payment-invoice-approval";
async function rpc(name: string, args: JsonRow): Promise<JsonRow> {
  const r = await supabaseAdmin.rpc(name as never, args as never);
  if (r.error) throw new Error("invoice_finalize_unknown");
  return r.data as JsonRow;
}
/** One source+connection finalization record, independent from any individual partial payment. */
export async function finalizePaymentOriginals(
  actor: string,
  org: string,
  connection: string,
  provider: FinancialProvider,
  payload: JsonRow,
  organization: string,
  contact: string,
  source: JsonRow,
) {
  await ensurePaymentInvoicesIssued(provider, payload, organization, contact, async (invoice) => {
    const allocations = Array.isArray(source["allocations"])
      ? (source["allocations"] as JsonRow[])
      : [];
    const allocation = allocations.find((a) => a["wafeq_id"] === invoice["id"]);
    if (!allocation) throw new Error("payment_original_invoice_required");
    const sourceId = String(allocation["obligation_id"]);
    const operation = "journey.invoice_finalize.update";
    const prior = await supabaseAdmin
      .from("wf_operations")
      .select("id,state,attempts")
      .eq("connection_id", connection)
      .eq("source_type", "sf_obligations")
      .eq("source_id", sourceId)
      .eq("operation", operation)
      .maybeSingle();
    if (prior.error) throw new Error("invoice_finalize_unknown");
    let id = prior.data?.id;
    if (!id) {
      const projection = await rpc("_wf_source_projection", {
        _actor: actor,
        _org: org,
        _connection: connection,
        _type: "sf_obligations",
        _id: sourceId,
      });
      const saved = await rpc("_wf_stage_journey", {
        _actor: actor,
        _org: org,
        _connection: connection,
        _event: null,
        _nodes: [
          {
            key: "finalize",
            source_type: "sf_obligations",
            source_id: sourceId,
            source_hash: projection["source_hash"],
            operation,
            request: {
              status: "FINALIZED",
              _document_kind: "invoice",
              _original_document_id: invoice["id"],
              _simulation_blockers: [],
            },
            mapping: projection["mapping_snapshot"],
            dependencies: [],
            bindings: [],
          },
        ],
      });
      id = String(saved["finalize"]);
    }
    const recovering = prior.data?.state === "unknown";
    // A processing/uncertain prior write never receives another PATCH.
    if (
      prior.data &&
      !recovering &&
      (prior.data.state === "processing" ||
        prior.data.state === "succeeded" ||
        Number(prior.data.attempts) > 0)
    )
      throw new Error("invoice_finalize_unknown");
    if (!recovering)
      await rpc("_wf_fin_resolve", {
        _actor: actor,
        _org: org,
        _connection: connection,
        _id: id,
      });
    const claim = await rpc(recovering ? "_wf_fin_recovery_claim" : "_wf_fin_claim", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _id: id,
    });
    const request: DispatchRequest = {
      kind: "invoice",
      method: "PATCH",
      documentId: String(invoice["id"]),
      payload: { status: "FINALIZED" },
      organization,
      idempotencyKey: String(claim["idempotency_key"]),
    };
    const outcome = recovering
      ? await recoverFinancial(provider, request)
      : await dispatchFinancial(provider, request);
    if (outcome.outcome === "succeeded") {
      const current = await provider.retrieve("invoice", String(invoice["id"]), organization);
      if (!current || !isIssuedInvoice(current)) throw new Error("invoice_finalize_unknown");
    }
    await rpc("_wf_fin_finish", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _id: id,
      _revision: claim["revision"],
      _fence: claim["fence"],
      _outcome: outcome.outcome,
      _document: outcome.result["documentId"] ?? null,
      _retry_seconds: outcome.retrySeconds,
    });
    if (outcome.outcome !== "succeeded") throw new Error("invoice_finalize_unknown");
  });
}
