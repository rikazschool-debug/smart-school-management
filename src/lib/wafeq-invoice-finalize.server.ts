import { testDatabaseOrigin } from "./test-backend-pin";
import type { WafeqInvoiceClaim } from "./wafeq/rpc-results";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { wafeqSecret } from "./wafeq.server";
import { API_BASE, authHeaders } from "./wafeq";
import { createWafeqHttpProvider } from "./wafeq-transport.server";
import { money, type JsonRow } from "./wafeq/financial";
import {
  approvedConnection,
  approvedInvoiceId,
  approvedInvoiceOperation,
  approvedOrganization,
  approvedPaymentOperation,
  isIssuedInvoice,
  proveApprovedInvoice,
  requireNoInvoicePayment,
} from "./wafeq/approved-invoice";

async function rpc<T = unknown>(name: string, args: JsonRow): Promise<T> {
  const result = await supabaseAdmin.rpc(name as never, args as never);
  if (result.error) throw new Error("تعذر اعتماد الفاتورة ضمن الصلاحية المحددة");
  return result.data as T;
}

/** Owner-authenticated caller only. A interrupted PATCH is recovered by reading the same invoice. */
export async function finalizeApprovedWafeqInvoice(
  actor: string,
  org: string,
  connection: string,
  id: string,
  transport: typeof fetch = fetch,
) {
  if (
    process.env["SUPABASE_URL"] !== testDatabaseOrigin ||
    connection !== approvedConnection ||
    id !== approvedInvoiceOperation
  )
    throw new Error("approved_invoice_scope_required");
  const claim = await rpc<WafeqInvoiceClaim>("_wf_invoice_finalize_claim", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _id: id,
  });
  if (claim.document_id !== approvedInvoiceId || claim.organization !== approvedOrganization)
    throw new Error("approved_invoice_scope_required");
  const secret = await wafeqSecret(connection);
  const auth =
    secret["auth_method"] === "oauth"
      ? { kind: "bearer" as const, value: String(secret["access_token"]) }
      : { kind: "apiKey" as const, value: String(secret["api_key"]) };
  const authorize = async () =>
    (await rpc("_wf_invoice_finalize_authorize", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _id: id,
      _fence: claim.fence,
      _revision: claim.revision,
    })) === true;
  const provider = createWafeqHttpProvider(auth, authorize, transport);
  const raw = Object.fromEntries(
    Object.entries(claim.request as JsonRow).filter(([key]) => !key.startsWith("_")),
  );
  const found = await provider.search("invoice", String(raw["external_id"]), claim.organization);
  if (
    !found.complete ||
    found.documents.length !== 1 ||
    found.documents[0]?.["id"] !== approvedInvoiceId
  )
    throw new Error("unique_existing_invoice_required");
  const original = await provider.retrieve("invoice", approvedInvoiceId, claim.organization);
  if (!original) throw new Error("invoice_readback_required");
  proveApprovedInvoice(raw, original);
  const payment = await supabaseAdmin
    .from("wf_operations")
    .select("request_payload")
    .eq("id", approvedPaymentOperation)
    .eq("connection_id", connection)
    .single();
  if (payment.error || !payment.data) throw new Error("saved_payment_required");
  const payments = await provider.search("payment", "", claim.organization);
  requireNoInvoicePayment(
    payments.complete,
    payments.documents,
    String((payment.data.request_payload as JsonRow)["external_id"]),
  );
  const changed = original["status"] === "DRAFT";
  if (changed) {
    if (!(await authorize())) throw new Error("finalize_authority_changed");
    const headers = authHeaders(auth, claim.organization);
    headers.set("Content-Type", "application/json");
    headers.set("X-Wafeq-Idempotency-Key", approvedInvoiceOperation);
    const response = await transport(`${API_BASE}/invoices/${approvedInvoiceId}/`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "FINALIZED" }),
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    console.info("[wafeq-invoice-finalize]", {
      stage: "patch_response",
      status: response.status,
      operation: id,
    });
    if (!response.ok)
      throw new Error("لم تؤكد وافق اعتماد الفاتورة؛ أعد قراءة حالتها قبل أي محاولة أخرى");
  }
  const current = await provider.retrieve("invoice", approvedInvoiceId, claim.organization);
  if (!current) throw new Error("finalized_readback_required");
  console.info("[wafeq-invoice-finalize]", {
    stage: "readback",
    status: current["status"],
    operation: id,
  });
  const proof = proveApprovedInvoice(raw, current);
  if (!isIssuedInvoice(current)) throw new Error("finalized_journal_required");
  const journalId = String(current["journal"]);
  const lines: JsonRow[] = [];
  let url: string | null =
    `${API_BASE}/journal-line-items/?journal=${encodeURIComponent(journalId)}&limit=100`;
  const visited = new Set<string>();
  while (url) {
    if (visited.has(url) || visited.size >= 100 || !(await authorize()))
      throw new Error("complete_authorized_journal_required");
    visited.add(url);
    const response = await transport(url, {
      method: "GET",
      headers: authHeaders(auth, claim.organization),
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    console.info("[wafeq-invoice-finalize]", {
      stage: "journal_response",
      status: response.status,
      operation: id,
    });
    if (!response.ok) throw new Error("journal_readback_required");
    const page = (await response.json()) as JsonRow;
    if (!Array.isArray(page["results"])) throw new Error("complete_journal_required");
    lines.push(...(page["results"] as JsonRow[]));
    if (lines.length > 10000) throw new Error("journal_limit");
    if (page["next"] == null || page["next"] === "") {
      url = null;
      continue;
    }
    if (typeof page["next"] !== "string") throw new Error("unsafe_journal_page");
    const next: URL = new URL(page["next"], url);
    if (
      next.origin !== new URL(API_BASE).origin ||
      next.pathname !== "/v1/journal-line-items/" ||
      next.username ||
      next.password ||
      next.searchParams.get("journal") !== current["journal"]
    )
      throw new Error("unsafe_journal_page");
    url = next.href;
  }
  if (
    lines.length < 2 ||
    lines.some((l) => l["journal"] !== current["journal"]) ||
    lines.reduce((sum, l) => sum + money(l["amount_to_bcy"]), 0n) !== 0n
  )
    throw new Error("balanced_journal_required");
  await rpc("_wf_invoice_finalize_finish", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _id: id,
    _fence: claim.fence,
    _revision: claim.revision,
    _document: current,
  });
  return {
    documentId: approvedInvoiceId,
    status: proof.providerStatus,
    amount: 250,
    tax: 32.61,
    balance: 250,
    journalId,
    journalBalanced: true,
    changed,
    paymentSent: false,
    generalPostingEnabled: false,
    printingFinallyAccepted: false,
  };
}
