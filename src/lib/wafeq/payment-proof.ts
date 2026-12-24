import { buildSourcePreview, collectionEligibility, money, type JsonRow } from "./financial";
import { isIssuedInvoice } from "./approved-invoice";
import type { FinancialProvider } from "./worker";

const rows = (value: unknown): JsonRow[] => (Array.isArray(value) ? (value as JsonRow[]) : []);
const identity = (value: unknown): string =>
  typeof value === "string" ? value : String((value as JsonRow | null)?.["id"] ?? "");

/** Trusted SQL projection and same-connection dependencies, never fixed acceptance IDs. */
export function provePaymentSource(
  payload: JsonRow,
  source: JsonRow,
  snapshot: JsonRow,
  dependencies: JsonRow[],
) {
  const blockers = collectionEligibility(source);
  if (blockers.length) throw new Error(blockers[0]);
  if (
    payload["external_id"] !== `rikaz:sf_collections:${source["id"]}` ||
    money(payload["amount"]) !== money(source["amount"]) ||
    payload["date"] !== source["date"]
  )
    throw new Error("payment_source_mismatch");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(payload["date"])))
    throw new Error("payment_date_required");
  const preview = buildSourcePreview(source, snapshot);
  const required = preview.blockers.filter((code) => code !== "invoice_dependency_unresolved");
  if (required.length) throw new Error(required[0]);
  if (
    !preview.payload["paid_through_account"] ||
    payload["paid_through_account"] !== preview.payload["paid_through_account"]
  )
    throw new Error("payment_account_mismatch");
  if (payload["currency"] !== preview.payload["currency"])
    throw new Error("payment_currency_mismatch");
  const allocations = rows(payload["invoice_payments"]),
    actual = rows(source["allocations"]);
  if (allocations.length !== actual.length) throw new Error("payment_allocation_mismatch");
  const expected = new Map<string, bigint>(),
    sentTotals = new Map<string, bigint>();
  actual.forEach((allocation) => {
    const dependency = dependencies.find(
      (d) =>
        d["source_type"] === "sf_obligations" &&
        d["source_id"] === allocation["obligation_id"] &&
        d["state"] === "succeeded",
    );
    const invoice = allocation["wafeq_id"] ?? dependency?.["wafeq_id"];
    if (!invoice || allocation["school_id"] !== source["school_id"])
      throw new Error("payment_allocation_mismatch");
    expected.set(
      String(invoice),
      (expected.get(String(invoice)) ?? 0n) + money(allocation["amount"]),
    );
  });
  for (const allocation of allocations) {
    if (
      typeof allocation["invoice"] !== "string" ||
      money(allocation["amount"]) !== money(allocation["amount_to_pcy"])
    )
      throw new Error("payment_allocation_mismatch");
    sentTotals.set(
      allocation["invoice"],
      (sentTotals.get(allocation["invoice"]) ?? 0n) + money(allocation["amount"]),
    );
  }
  if (
    expected.size !== sentTotals.size ||
    [...expected].some(([id, amount]) => sentTotals.get(id) !== amount)
  )
    throw new Error("payment_allocation_mismatch");
  const customer = snapshot["linked_student_customer"] as JsonRow | undefined;
  const contact =
    customer?.["status"] === "linked" && customer["student_id"] === source["student_id"]
      ? identity(customer["contact_id"])
      : "";
  if (!contact || (payload["contact"] && payload["contact"] !== contact))
    throw new Error("payment_contact_mismatch");
  return { contact, allocations };
}

/** Complete GET-first check for every student payment, shared by scoped and enabled workers. */
export async function preflightStudentPayment(
  provider: FinancialProvider,
  payload: JsonRow,
  organization: string,
  contact: string,
) {
  const found = await provider.search("payment", "", organization);
  if (!found.complete) throw new Error("complete_payment_search_required");
  if (found.documents.some((p) => p["external_id"] === payload["external_id"]))
    throw new Error("existing_payment_requires_readonly_reconciliation");
  const allocations = rows(payload["invoice_payments"]);
  const grouped = new Map<string, bigint>();
  for (const allocation of allocations) {
    const id = identity(allocation["invoice"]);
    if (!id) throw new Error("dependencies_incomplete");
    grouped.set(id, (grouped.get(id) ?? 0n) + money(allocation["amount_to_pcy"]));
  }
  for (const [id, amount] of grouped) {
    const invoice = await provider.retrieve("invoice", id, organization);
    if (
      !invoice ||
      invoice["organization_id"] !== organization ||
      identity(invoice["contact"]) !== contact ||
      !isIssuedInvoice(invoice)
    )
      throw new Error("payment_issued_invoice_required");
    if (invoice["currency"] !== payload["currency"]) throw new Error("payment_currency_mismatch");
    if (money(invoice["balance"]) < amount) throw new Error("payment_exceeds_invoice_balance");
  }
  const allocated = [...grouped.values()].reduce((sum, value) => sum + value, 0n);
  const advance = rows(payload["credit_notes"]).reduce(
    (sum, value) => sum + money(value["amount"]),
    0n,
  );
  if (allocated + advance !== money(payload["amount"]))
    throw new Error("payment_allocation_mismatch");
  if (advance > 0n && payload["contact"] !== contact) throw new Error("payment_contact_mismatch");
}
