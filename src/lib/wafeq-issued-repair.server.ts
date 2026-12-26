import { testDatabaseOrigin } from "./test-backend-pin";
import type { WafeqInvoiceClaim } from "./wafeq/rpc-results";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { API_BASE, authHeaders } from "./wafeq";
import { wafeqSecret } from "./wafeq.server";
import { createWafeqHttpProvider } from "./wafeq-transport.server";
import {
  issuedRepairOperation,
  issuedRepairInvoice,
  issuedRepairCollection,
  issuedRepairStudent,
  issuedRepairConnection,
  issuedRepairFields,
  proveIssuedRepair,
} from "./wafeq/issued-repair";
import { money, type JsonRow } from "./wafeq/financial";
import {
  stageWafeqSourceJourney,
  inspectExistingWafeqPayment,
  runApprovedWafeqTestOperation,
} from "./wafeq-financial.server";

async function repairRpc<T = unknown>(
  actor: string,
  org: string,
  action: string,
  fence?: number,
  revision?: number,
  document?: JsonRow,
  fields?: JsonRow,
): Promise<T> {
  const r = await supabaseAdmin.rpc(
    "_wf_issued_invoice_repair" as never,
    {
      _actor: actor,
      _org: org,
      _connection: issuedRepairConnection,
      _id: issuedRepairOperation,
      _action: action,
      ...(fence !== undefined ? { _fence: fence } : {}),
      ...(revision !== undefined ? { _revision: revision } : {}),
      ...(document ? { _document: document } : {}),
      ...(fields ? { _fields: fields } : {}),
    } as never,
  );
  if (r.error) throw Error("تعذر تصحيح الفاتورة ضمن النطاق المعتمد");
  return r.data as T;
}

/** Correct only the two existing fields on the unique issued original; never POST an invoice. */
export async function repairIssuedTrialInvoice(
  actor: string,
  org: string,
  transport: typeof fetch = fetch,
) {
  if (process.env["SUPABASE_URL"] !== testDatabaseOrigin) throw Error("test_backend_required");
  const claim = await repairRpc<WafeqInvoiceClaim>(actor, org, "claim");
  const authorize = async () =>
    (await repairRpc(actor, org, "authorize", claim.fence, claim.revision)) === true;
  const secret = await wafeqSecret(issuedRepairConnection);
  const auth =
    secret["auth_method"] === "oauth"
      ? { kind: "bearer" as const, value: String(secret["access_token"]) }
      : { kind: "apiKey" as const, value: String(secret["api_key"]) };
  const provider = createWafeqHttpProvider(auth, authorize, transport);
  const request = Object.fromEntries(
    Object.entries(claim.request as JsonRow).filter(([k]) => !k.startsWith("_")),
  );
  const found = await provider.search(
    "invoice",
    String(request["external_id"]),
    claim.organization,
  );
  if (
    !found.complete ||
    found.documents.length !== 1 ||
    found.documents[0]?.["id"] !== issuedRepairInvoice
  )
    throw Error("unique_invoice_not_proven");
  const original = await provider.retrieve("invoice", issuedRepairInvoice, claim.organization);
  if (!original) throw Error("invoice_readback_required");
  proveIssuedRepair(request, original, claim.organization);
  const readPages = async (path: string, params: Record<string, string>) => {
    let url: string | null =
      `${API_BASE}/${path}/?${new URLSearchParams({ ...params, limit: "100" })}`;
    const rows: JsonRow[] = [],
      visited = new Set<string>();
    while (url) {
      if (visited.has(url) || visited.size >= 100 || !(await authorize()))
        throw Error("complete_authorized_read_required");
      visited.add(url);
      const response = await transport(url, {
        method: "GET",
        headers: authHeaders(auth, claim.organization),
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error("readback_required");
      const page = (await response.json()) as JsonRow;
      if (!Array.isArray(page["results"])) throw Error("complete_read_required");
      rows.push(...(page["results"] as JsonRow[]));
      if (rows.length > 10000) throw Error("read_limit");
      if (!page["next"]) {
        url = null;
        continue;
      }
      if (typeof page["next"] !== "string") throw Error("unsafe_read_page");
      const next: URL = new URL(page["next"], url);
      if (
        next.origin !== new URL(API_BASE).origin ||
        next.pathname !== `/v1/${path}/` ||
        next.username ||
        next.password ||
        Object.entries(params).some(([k, v]) => next.searchParams.get(k) !== v)
      )
        throw Error("unsafe_read_page");
      url = next.href;
    }
    return rows;
  };
  const { fields, values } = issuedRepairFields(await readPages("custom-fields", {}), request);
  const currentValues = original["custom_fields"] as JsonRow | undefined;
  if (Object.entries(values).some(([k, v]) => currentValues?.[k] !== v)) {
    if (!(await repairRpc(actor, org, "patch", claim.fence, claim.revision)))
      throw Error("تصحيح الحقول سبق إرساله؛ يلزم التحقق بالقراءة فقط");
    if (!(await authorize())) throw Error("repair_authority_changed");
    const headers = authHeaders(auth, claim.organization);
    headers.set("Content-Type", "application/json");
    const response = await transport(`${API_BASE}/invoices/${issuedRepairInvoice}/`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        custom_fields: { ...currentValues, ...values },
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("لم تؤكد وافق تصحيح الحقول؛ لا تُكرر الإرسال");
  }
  const current = await provider.retrieve("invoice", issuedRepairInvoice, claim.organization);
  if (!current) throw Error("invoice_readback_required");
  const proof = proveIssuedRepair(request, current, claim.organization, values);
  const lines = await readPages("journal-line-items", {
    journal: proof.journal,
  });
  if (
    lines.length < 2 ||
    lines.some((l) => l["journal"] !== proof.journal) ||
    lines.reduce((sum, l) => sum + money(l["amount_to_bcy"]), 0n) !== 0n
  )
    throw Error("balanced_journal_required");
  await repairRpc(actor, org, "finish", claim.fence, claim.revision, current, fields);
  return {
    documentId: issuedRepairInvoice,
    status: current["status"],
    journal: proof.journal,
    invoiceCreated: false,
  };
}

/** Explicit owner action: continue just the saved500, with duplicate-proof and original identity. */
export async function continueSavedTrialReceipt(actor: string, org: string) {
  if (process.env["SUPABASE_URL"] !== testDatabaseOrigin) throw Error("test_backend_required");
  const saved = await supabaseAdmin
    .from("sf_collections")
    .select("id,student_id,org_id,amount,status,wafeq_id,accounting_confirmed")
    .eq("id", issuedRepairCollection)
    .eq("org_id", org)
    .single();
  if (
    saved.error ||
    saved.data.student_id !== issuedRepairStudent ||
    Number(saved.data.amount) !== 500 ||
    saved.data.status === "reversed"
  )
    throw Error("saved_trial_collection_required");
  const permission = await supabaseAdmin.rpc(
    "_wf_connection_authorize" as never,
    {
      _actor: actor,
      _org: org,
      _connection: issuedRepairConnection,
      _action: "manage",
    } as never,
  );
  if (permission.error) throw Error("غير مصرح");
  if (saved.data.wafeq_id && saved.data.accounting_confirmed)
    return {
      outcome: "succeeded",
      documentId: saved.data.wafeq_id,
      replay: true,
    };
  const invoice = await supabaseAdmin
    .from("wf_operations")
    .select("state,wafeq_id")
    .eq("id", issuedRepairOperation)
    .single();
  if (invoice.error) throw Error("existing_invoice_required");
  if (invoice.data.state !== "succeeded" || invoice.data.wafeq_id !== issuedRepairInvoice)
    await repairIssuedTrialInvoice(actor, org);
  const staged = await stageWafeqSourceJourney(
    actor,
    org,
    issuedRepairConnection,
    "sf_collections",
    issuedRepairCollection,
  );
  if (!staged.id) throw Error("staged_payment_identity_required");
  const preview = await inspectExistingWafeqPayment(actor, org, issuedRepairConnection, staged.id);
  if (preview.blockers.length || !preview.noExistingReceipt)
    throw Error("السداد محفوظ؛ معاينة السند تتطلب المراجعة قبل الإرسال");
  return runApprovedWafeqTestOperation(actor, org, issuedRepairConnection, staged.id);
}
