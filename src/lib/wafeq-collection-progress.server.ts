import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { collectionProgress } from "./wafeq/collection-progress";
/** Caller access is proved by the server function (sf_get) before this service read. */
export async function collectionWafeqProgress(org: string, collectionId: string) {
  const c = await supabaseAdmin
    .from("sf_collections")
    .select("id,status,method,wafeq_id,accounting_confirmed")
    .eq("id", collectionId)
    .eq("org_id", org)
    .single();
  if (c.error) throw new Error("السداد غير متاح");
  const allocations = await supabaseAdmin
    .from("sf_allocations")
    .select("obligation_id")
    .eq("collection_id", collectionId);
  if (allocations.error) throw new Error("تعذر قراءة تخصيصات السداد");
  const ids = [...new Set(allocations.data.map((a) => String(a.obligation_id)))];
  const dues = ids.length
    ? await supabaseAdmin.from("sf_obligations").select("id,wafeq_id").in("id", ids)
    : { data: [], error: null };
  const ops = ids.length
    ? await supabaseAdmin
        .from("wf_operations")
        .select("source_id,operation,state,wafeq_id")
        .eq("source_type", "sf_obligations")
        .in("source_id", ids)
        .in("operation", ["invoice.create", "journey.invoice_finalize.update"])
    : { data: [], error: null };
  const pay = await supabaseAdmin
    .from("wf_operations")
    .select("state")
    .eq("source_type", "sf_collections")
    .eq("source_id", collectionId)
    .eq("operation", "payment.create")
    .maybeSingle();
  const transfer =
    c.data.method === "bank"
      ? await supabaseAdmin
          .from("sf_pending_transfers")
          .select("status")
          .eq("collection_id", collectionId)
          .maybeSingle()
      : null;
  if (dues.error || ops.error || pay.error || transfer?.error)
    throw new Error("تعذر قراءة حالة الربط");
  // A school connection alone does not put historical/local payments in a Wafeq journey.
  // Require a saved official identity or an actual tracked operation, including blocked attempts.
  if (!c.data.wafeq_id && !dues.data.some((d) => !!d.wafeq_id) && !ops.data.length && !pay.data)
    return null;
  return collectionProgress({
    collection: {
      status: String(c.data.status),
      method: String(c.data.method),
      wafeq_id: c.data.wafeq_id as string | null,
      accounting_confirmed: c.data.accounting_confirmed === true,
    },
    transferApproved: transfer ? transfer.data?.status === "approved" : null,
    invoices: ids.map((id) => ({
      obligationId: id,
      invoiceId:
        (dues.data.find((d) => d.id === id)?.wafeq_id as string | null) ??
        (ops.data.find(
          (o) => o.source_id === id && o.operation === "invoice.create" && o.state === "succeeded",
        )?.wafeq_id as string | null) ??
        null,
      finalizeState:
        (ops.data.find(
          (o) => o.source_id === id && o.operation === "journey.invoice_finalize.update",
        )?.state as string | null) ?? null,
    })),
    paymentState: (pay.data?.state as string | null) ?? null,
  });
}
