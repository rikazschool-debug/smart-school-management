/** Approved existing draft only: GET-only proof and persisted reconciliation readback. */
import { createClient } from "@supabase/supabase-js";
import { createWafeqHttpProvider } from "../src/lib/wafeq-transport.server";
import { proveInvoiceIdentity } from "../src/lib/wafeq/reconciliation";
const url = process.env["SUPABASE_URL"];
if (url !== "https://czoaudsfbinpkwqsmhrd.supabase.co") throw new Error("test_backend_required");
const db = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
  id = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e";
const c = await db
  .from("wf_connections")
  .select("name,environment,status,financial_posting_enabled,wafeq_organization_id")
  .eq("id", connection)
  .single();
if (
  c.error ||
  c.data.name !== "اختبار" ||
  c.data.environment !== "demo" ||
  c.data.status !== "connected" ||
  c.data.financial_posting_enabled ||
  c.data.wafeq_organization_id !== "org_jCBmR86vFM3esU"
)
  throw new Error("isolated_connection_required");
const op = await db
  .from("wf_operations")
  .select("request_payload,wafeq_id,state,attempts")
  .eq("id", id)
  .eq("connection_id", connection)
  .single();
if (op.error) throw new Error("operation_unavailable");
const secret = await db.rpc("_wf_secret", { _connection: connection });
if (secret.error) throw new Error("credentials_unavailable");
let reads = 0;
const provider = createWafeqHttpProvider(
  { kind: "bearer", value: secret.data.access_token },
  async () => true,
  async (input, init) => {
    if (init?.method !== "GET") throw new Error("provider_writes_forbidden");
    reads++;
    return fetch(input, init);
  },
);
const raw = op.data.request_payload;
const found = await provider.search("invoice", raw.external_id, c.data.wafeq_organization_id);
if (!found.complete || found.documents.length !== 1) throw new Error("unique_invoice_not_proven");
const full = await provider.retrieve(
  "invoice",
  String(found.documents[0]?.["id"]),
  c.data.wafeq_organization_id,
);
const proof = proveInvoiceIdentity(
  Object.fromEntries(Object.entries(raw).filter(([key]) => !key.startsWith("_"))),
  c.data.wafeq_organization_id,
  true,
  full ? [full] : [],
);
if (
  proof.documentId !== op.data.wafeq_id ||
  proof.providerStatus !== "DRAFT" ||
  proof.fullyMatched ||
  op.data.state !== "needs_review" ||
  Number(full?.["amount"]) !== 250 ||
  Number(full?.["tax_amount"]) !== 32.61 ||
  Number(full?.["balance"]) !== 250 ||
  full?.["journal"] !== null
)
  throw new Error("saved_evidence_differs");
const payment = await db
  .from("wf_operations")
  .select("state,attempts,wafeq_id")
  .eq("id", "d286920e-72be-4245-b6cb-578a10c6b7a1")
  .single();
if (
  payment.error ||
  payment.data.state !== "blocked" ||
  payment.data.attempts !== 0 ||
  payment.data.wafeq_id !== null
)
  throw new Error("payment_changed");
console.log(
  JSON.stringify({
    documentId: proof.documentId,
    status: proof.providerStatus,
    amount: 250,
    tax: 32.61,
    balance: 250,
    differences: proof.differences,
    providerReads: reads,
    providerWrites: 0,
    paymentAttempts: 0,
    postingEnabled: false,
  }),
);
