import { createClient } from "@supabase/supabase-js";
import { buildSourcePreview } from "../src/lib/wafeq/financial";
const url = process.env["SUPABASE_URL"];
if (url !== "https://czoaudsfbinpkwqsmhrd.supabase.co")
  throw new Error("Authorized test backend required");
const native = globalThis.fetch.bind(globalThis);
let outside = 0;
globalThis.fetch = async (input, init) => {
  const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (new URL(target).origin !== url) {
    outside++;
    throw new Error("External requests forbidden");
  }
  return native(input, init);
};
const db = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
  school = "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427",
  org = "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074";
async function must<T>(p: PromiseLike<{ data: T; error: unknown }>) {
  const r = await p;
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
}
let count = 0;
function check(ok: unknown, label: string) {
  if (!ok) throw new Error(label);
  console.log("PASS", ++count, label);
}
const collections = await must(
  db
    .from("sf_collections")
    .select("id,student_id,request_key,amount,pos_tariff,ref")
    .eq("school_id", school)
    .like("ref", "SYN-PHASE2-WORK-%")
    .order("ref"),
);
check(collections?.length === 3, "three existing collections retained");
const before = JSON.stringify(
  await must(
    db
      .from("wf_operations")
      .select("id,state,attempts,request_payload")
      .eq("connection_id", connection)
      .order("id"),
  ),
);
const pos = collections!.find((c) => c.ref === "SYN-PHASE2-WORK-POS-1");
if (!pos) throw new Error("Existing POS source missing");
const p = await must<unknown>(
  db.rpc("_sf_post_payload", { _collection: pos.id, _connection: connection }),
);
check(Number(pos.amount) === 250, "existing payment is 250 SAR");
check(
  pos.pos_tariff.pct === 0.8 &&
    pos.pos_tariff.vat_pct === 15 &&
    pos.pos_tariff.fee === 2 &&
    pos.pos_tariff.fee_vat === 0.3,
  "Mada 0.8% and fee VAT 15% preserved; net 247.70",
);
const allocations = await must(
  db.from("sf_allocations").select("amount,obligation_id").eq("collection_id", pos.id),
);
check(
  allocations?.reduce((n, a) => n + Number(a.amount), 0) === 250,
  "allocations retain full student payment without subtracting fees",
);
const receipts = await must(
  db.from("sf_receipts").select("id,number,snapshot").eq("collection_id", pos.id),
);
check(
  receipts?.length === 1 && Number(receipts[0]?.snapshot.amount) === 250,
  "one original 250 receipt remains unchanged",
);
const allreceipts = await must(
  db
    .from("sf_receipts")
    .select("id,collection_id")
    .in(
      "collection_id",
      collections!.map((c) => c.id),
    ),
);
check(
  allreceipts?.length === 3 && new Set(allreceipts.map((r) => r.collection_id)).size === 3,
  "no duplicate receipts",
);
const projection = await must<unknown>(
  db.rpc("_wf_source_projection", {
    _actor: "ff319c62-8349-4a22-b9d6-7d42dda7e1c6",
    _org: org,
    _connection: connection,
    _type: "sf_collections",
    _id: pos.id,
  }),
);
const paymentPreview = buildSourcePreview(projection.source, projection.mapping_snapshot);
const obligation = allocations?.[0]?.obligation_id;
if (!obligation) throw new Error("Original obligation missing");
const invoiceProjection = await must<unknown>(
  db.rpc("_wf_source_projection", {
    _actor: "ff319c62-8349-4a22-b9d6-7d42dda7e1c6",
    _org: org,
    _connection: connection,
    _type: "sf_obligations",
    _id: obligation,
  }),
);
const invoicePreview = buildSourcePreview(
  invoiceProjection.source,
  invoiceProjection.mapping_snapshot,
);
check(
  invoicePreview.payload["tax_amount_type"] === "TAX_INCLUSIVE",
  "approved 250 inclusive tax policy preserved",
);
check(invoicePreview.payload["status"] === "DRAFT", "invoice remains draft only");
check(
  invoicePreview.blockers.length === 0,
  "fresh invoice preview has no source or mapping blocker",
);
const balance = await must<unknown>(db.rpc("_sf_balance", { _ob: obligation }));
check(
  Number(balance.recorded) === 250 && Number(balance.remaining) === 0,
  "original obligation 250 paid and zero remaining",
);
const taxId = (invoicePreview.payload["line_items"] as unknown[])[0]?.tax_rate;
const tax = await must(
  db
    .from("wf_reference")
    .select("payload")
    .eq("connection_id", connection)
    .eq("resource", "tax_rates")
    .eq("external_id", taxId)
    .single(),
);
check(Number(tax?.payload?.rate) === 0.15, "actual synced sales VAT reference is 15 percent");
const invoiceTotal = Number((invoicePreview.payload["line_items"] as unknown[])[0]?.unit_amount);
const invoiceNet = Math.round((invoiceTotal * 100) / (1 + Number(tax?.payload?.rate))) / 100;
check(
  invoiceNet === 217.39 && Math.round((invoiceTotal - invoiceNet) * 100) / 100 === 32.61,
  "actual inclusive invoice splits into 217.39 net and 32.61 VAT",
);
console.log("BALANCE", JSON.stringify(balance));
check(
  p.commission.debit_fee_amount === 2.3 && p.commission.input_vat === 0,
  "commission journal balances 2.30 and claims no unsupported input VAT",
);
console.log(
  "CURRENT_PREVIEW",
  JSON.stringify({
    accounting: p,
    invoice: {
      payload: invoicePreview.payload,
      blockers: invoicePreview.blockers,
    },
    payment: {
      payload: paymentPreview.payload,
      blockers: paymentPreview.blockers,
    },
  }),
);
const current = await must(
  db.from("wf_connections").select("financial_posting_enabled").eq("id", connection).single(),
);
check(current?.financial_posting_enabled === false, "general posting stays off");
check(
  before ===
    JSON.stringify(
      await must(
        db
          .from("wf_operations")
          .select("id,state,attempts,request_payload")
          .eq("connection_id", connection)
          .order("id"),
      ),
    ),
  "preview creates or changes no staged operation",
);
const token = process.env["LOVABLE_BROWSER_SUPABASE_ACCESS_TOKEN"];
if (token) {
  const caller = createClient(url, process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const who = await caller.auth.getUser(token);
  if (!who.error) {
    const caps = await caller.rpc("bank_financial_capabilities", {
      _school: school,
    });
    console.log("SESSION_CAPABILITIES", JSON.stringify(caps.data));
  } else console.log("SESSION_UNAVAILABLE");
}
const noIdentity = await must<unknown>(db.rpc("bank_financial_capabilities", { _school: school }));
check(
  Object.values(noIdentity).every((v) => v === false),
  "hosted capabilities reject service call without a signed-in owner identity",
);
check(outside === 0, "no external request or Wafeq send");
console.log(
  `${count}/${count} current-source checks passed; read-only, no new collection or invoice.`,
);
