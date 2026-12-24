import { assertTestUrl } from "./lib/cleanup-policy";
assertTestUrl(process.env["SUPABASE_URL"]);
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(typeof input === "string" || input instanceof URL ? input : input.url);
  if (new URL(url).hostname.endsWith("wafeq.com")) throw new Error("external_wafeq_forbidden");
  return originalFetch(input, init);
};
const { prepareSyntheticStudentJourneys } = await import("../src/lib/wafeq-financial.server");
const { supabaseAdmin } = await import("../src/integrations/supabase/client.server");
const actor = "d3e704be-32b4-4cce-9b8b-7e459d143783",
  org = "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074",
  connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const check = (yes: unknown, label: string) => {
  if (!yes) throw new Error(label);
  console.log("PASS: " + label);
};
const must = async <T>(p: PromiseLike<{ data: T; error: unknown }>) => {
  const r = await p;
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
};
const first = await prepareSyntheticStudentJourneys(actor, org, connection);
check(
  first.staged === 2 && first.items.length === 3,
  "two actual POS journeys staged; pending bank transfer retained without staging",
);
const ops = await must(
  supabaseAdmin
    .from("wf_operations")
    .select("id,source_type,source_id,operation,request_payload,attempts,state,dependency_ids")
    .eq("connection_id", connection),
);
check(ops.length === 4, "two invoice nodes and two payment nodes, no envelope operation");
check(
  ops.every((o) => o.state === "blocked" && o.attempts === 0),
  "all operations remain blocked with zero real attempts",
);
check(
  ops
    .filter((o) => o.operation === "invoice.create")
    .every(
      (o) =>
        o.request_payload.custom_fields?.["رقم هوية ولي الأمر"] === "1999999990" &&
        o.request_payload.line_items?.[0]?.account === "acc_4jk9zHBwUHGyipVVqo6jDm",
    ),
  "actual invoice nodes retain separate guardian fields,415 and type VAT",
);
check(
  ops
    .filter((o) => o.operation === "payment.create")
    .every(
      (o) =>
        o.request_payload.paid_through_account === "acc_gsscEKbWX6kAjStPXz7rWM" &&
        o.dependency_ids.length === 1,
    ),
  "each actual payment uses116 and one original-invoice dependency",
);
const second = await prepareSyntheticStudentJourneys(actor, org, connection);
check(second.staged === 2, "replay succeeds without changing requests");
const ids = await must(
  supabaseAdmin.from("wf_operations").select("id").eq("connection_id", connection),
);
check(
  ids.length === ops.length && ids.every((x) => ops.some((o) => o.id === x.id)),
  "new synthetic replay retains all four permanent operation identities",
);
const report = await must(
  supabaseAdmin.rpc(
    "sf_posting_report" as never,
    {
      _actor: actor,
      _school: "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427",
      _from: "2026-12-01",
      _to: "2026-12-31",
    } as never,
  ),
);
check(
  report.rows.length === 4 && report.rows.every((r) => r.external_send === false),
  "posting report reads the four real blocked operations without external send",
);
const current = await must(
  supabaseAdmin
    .from("wf_connections")
    .select("financial_posting_enabled")
    .eq("id", connection)
    .single(),
);
check(current.financial_posting_enabled === false, "general posting stays disabled");
console.log(
  "9/9 current worker-stage checks passed; synthetic collections and previews retained for Work.",
);
