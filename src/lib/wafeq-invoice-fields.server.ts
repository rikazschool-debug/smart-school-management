import { testDatabaseOrigin } from "./test-backend-pin";
import type { WafeqInvoiceClaim } from "./wafeq/rpc-results";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { API_BASE, authHeaders } from "./wafeq";
import { wafeqSecret } from "./wafeq.server";
import { proveInvoiceIdentity } from "./wafeq/reconciliation";
import { createWafeqHttpProvider } from "./wafeq-transport.server";
import type { JsonRow } from "./wafeq/financial";

const target = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e";
const connectionTarget = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const labels: Record<string, string> = {
  "اسم ولي الأمر": "Guardian name",
  "رقم هوية ولي الأمر": "Guardian national ID",
};
async function rpc<T = unknown>(name: string, args: JsonRow): Promise<T> {
  const result = await supabaseAdmin.rpc(name as never, args as never);
  if (result.error) throw new Error("تعذر تصحيح حقول الفاتورة ضمن الصلاحية");
  return result.data as T;
}

/** Only the saved approved draft; field definitions may be reused after an interrupted request. */
export async function correctApprovedInvoiceFields(
  actor: string,
  org: string,
  connection: string,
  id: string,
  transport: typeof fetch = fetch,
) {
  if (
    process.env["SUPABASE_URL"] !== testDatabaseOrigin ||
    id !== target ||
    connection !== connectionTarget
  )
    throw new Error("approved_invoice_scope_required");
  const claim = await rpc<WafeqInvoiceClaim>("_wf_invoice_fields_claim", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _id: id,
  });
  const secret = await wafeqSecret(connection);
  const authorize = async () => {
    if (
      (await rpc("_wf_invoice_fields_authorize", {
        _actor: actor,
        _org: org,
        _connection: connection,
        _id: id,
        _fence: claim.fence,
        _revision: claim.revision,
      })) !== true
    )
      return false;
    const current = await supabaseAdmin
      .from("wf_connections")
      .select("revision,status,environment,financial_posting_enabled,wafeq_organization_id")
      .eq("id", connection)
      .single();
    return (
      !current.error &&
      current.data.revision === claim.revision &&
      current.data.status === "connected" &&
      current.data.environment === "demo" &&
      !current.data.financial_posting_enabled &&
      current.data.wafeq_organization_id === claim.organization
    );
  };
  const auth =
    secret["auth_method"] === "oauth"
      ? { kind: "bearer" as const, value: String(secret["access_token"]) }
      : { kind: "apiKey" as const, value: String(secret["api_key"]) };
  const provider = createWafeqHttpProvider(auth, authorize, transport);
  const payload = Object.fromEntries(
    Object.entries(claim.request as JsonRow).filter(([key]) => !key.startsWith("_")),
  );
  const found = await provider.search(
    "invoice",
    String(payload["external_id"]),
    claim.organization,
  );
  const proof = proveInvoiceIdentity(payload, claim.organization, found.complete, found.documents);
  if (
    proof.documentId !== claim.document_id ||
    proof.providerStatus !== "DRAFT" ||
    Number(proof.document["amount"]) !== 250 ||
    Number(proof.document["tax_amount"]) !== 32.61 ||
    Number(proof.document["balance"]) !== 250 ||
    proof.document["journal"] != null
  )
    throw new Error("existing_draft_changed");
  const send = async (url: string, method: "GET" | "PATCH", body?: JsonRow) => {
    if (!(await authorize())) throw new Error("correction_authority_changed");
    const headers = authHeaders(auth, claim.organization);
    if (body) headers.set("Content-Type", "application/json");
    const response = await transport(url, {
      method,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok)
      throw new Error(
        "تعذر حفظ الحقول في وافق؛ تحقق من الصلاحية وإتاحة الحقول المخصصة قبل إعادة المحاولة",
      );
    const text = await response.text();
    if (text.length > 1000000) throw new Error("response_too_large");
    return JSON.parse(text || "{}") as JsonRow;
  };
  let url: string | null = `${API_BASE}/custom-fields/?limit=100`;
  const definitions: JsonRow[] = [],
    visited = new Set<string>();
  while (url) {
    if (visited.has(url) || visited.size >= 100) throw new Error("complete_field_search_required");
    visited.add(url);
    const page = await send(url, "GET");
    if (!Array.isArray(page["results"])) throw new Error("complete_field_search_required");
    definitions.push(...(page["results"] as JsonRow[]));
    if (definitions.length > 10000) throw new Error("field_search_limit");
    const next = page["next"];
    if (next == null || next === "") {
      url = null;
      continue;
    }
    if (typeof next !== "string") throw new Error("unsafe_field_page");
    const parsed: URL = new URL(next, url);
    if (
      parsed.origin !== new URL(API_BASE).origin ||
      parsed.pathname !== "/v1/custom-fields/" ||
      parsed.username ||
      parsed.password
    )
      throw new Error("unsafe_field_page");
    url = parsed.href;
  }
  const fieldIds: JsonRow = {},
    values: JsonRow = {
      ...((proof.document["custom_fields"] as JsonRow) ?? {}),
    };
  const expected = payload["custom_fields"] as JsonRow;
  if (
    !expected ||
    Object.keys(expected).length !== 2 ||
    Object.keys(expected).some((key) => !labels[key])
  )
    throw new Error("approved_guardian_fields_required");
  for (const [label, english] of Object.entries(labels)) {
    const matches = definitions.filter(
      (field) => field["name_ar"] === label || field["name"] === english,
    );
    if (matches.length > 1) throw new Error("ambiguous_field_definition");
    const field = matches[0];
    if (!field) throw new Error("sales_fields_deferred_existing_definitions_only");
    const config = field["config"] as JsonRow | undefined;
    if (
      !/^cf_[A-Za-z0-9]+$/.test(String(field["id"])) ||
      field["is_active"] !== true ||
      field["is_line_item_field"] === true ||
      !Array.isArray(field["apply_to"]) ||
      !field["apply_to"].includes("SALES") ||
      (config?.["field_type"] ?? field["field_type"]) !== "TEXT"
    )
      throw new Error("compatible_sales_text_field_required");
    fieldIds[label] = field["id"];
    values[String(field["id"])] = expected[label];
  }
  const currentValues = (proof.document["custom_fields"] as JsonRow) ?? {};
  const changed = Object.entries(values).some(([key, value]) => currentValues[key] !== value);
  if (changed)
    await send(`${API_BASE}/invoices/${encodeURIComponent(claim.document_id)}/`, "PATCH", {
      custom_fields: values,
    });
  const current = await provider.retrieve("invoice", claim.document_id, claim.organization);
  const mappedPayload = {
    ...payload,
    custom_fields: Object.fromEntries(
      Object.entries(fieldIds).map(([key, fieldId]) => [String(fieldId), expected[key]]),
    ),
  };
  const verified = proveInvoiceIdentity(
    mappedPayload,
    claim.organization,
    true,
    current ? [current] : [],
  );
  if (
    !verified.fullyMatched ||
    verified.providerStatus !== "DRAFT" ||
    Number(current?.["amount"]) !== 250 ||
    Number(current?.["tax_amount"]) !== 32.61 ||
    Number(current?.["balance"]) !== 250 ||
    current?.["journal"] != null
  )
    throw new Error("corrected_fields_readback_not_proven");
  await rpc("_wf_invoice_fields_finish", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _id: id,
    _revision: claim.revision,
    _fence: claim.fence,
    _document: current,
    _fields: fieldIds,
  });
  return {
    documentId: verified.documentId,
    status: verified.providerStatus,
    amount: 250,
    tax: 32.61,
    balance: 250,
    changed,
    paymentSent: false,
    invoicePosted: false,
    generalPostingEnabled: false,
  };
}
