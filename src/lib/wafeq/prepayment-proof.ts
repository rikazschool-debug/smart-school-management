import { isIssuedInvoice } from "./approved-invoice";
import { money, type JsonRow } from "./financial";
import type { DispatchRequest, FinancialProvider } from "./worker";

const rows = (value: unknown): JsonRow[] =>
  Array.isArray(value)
    ? value.filter(
        (entry): entry is JsonRow => !!entry && typeof entry === "object" && !Array.isArray(entry),
      )
    : [];
const identity = (value: unknown): string =>
  typeof value === "string" ? value : String((value as JsonRow | null)?.["id"] ?? "");
const bucketIdentity = (invoice: string, taxRate: unknown) =>
  `${invoice}\u0000${identity(taxRate)}`;

/** Official available-prepayments proof before any final-invoice write. */
export async function preflightPrepaymentDeductions(
  provider: FinancialProvider,
  request: Pick<DispatchRequest, "organization" | "payload" | "documentId">,
) {
  const deductions = rows(request.payload["prepayments"]);
  if (!deductions.length) return;
  if (request.payload["type"] === "PREPAYMENT")
    throw new Error("prepayment_cannot_deduct_prepayment");
  const original = request.documentId
    ? await provider.retrieve("invoice", request.documentId, request.organization)
    : null;
  if (request.documentId && (!original || original["prepayments_editable"] !== true))
    throw new Error("prepayment_target_not_editable");
  const value = (key: string) => request.payload[key] ?? original?.[key];
  const contact = identity(value("contact"));
  if (!contact) throw new Error("prepayment_contact_required");
  if (!provider.availablePrepayments) throw new Error("prepayment_availability_unverified");
  const branch = identity(value("branch")),
    project = identity(value("project"));
  const placeOfSupply = String(value("place_of_supply") ?? "");
  const available = await provider.availablePrepayments({
    organization: request.organization,
    ...(request.documentId ? { invoice: request.documentId } : { contact }),
    ...(branch ? { branch } : {}),
    ...(project ? { project } : {}),
    ...(placeOfSupply ? { placeOfSupply } : {}),
  });
  if (!available.complete) throw new Error("prepayment_availability_unverified");
  const seen = new Set<string>();
  for (const deduction of deductions) {
    const invoice = identity(deduction["prepayment_invoice"]);
    if (!invoice || !Object.hasOwn(deduction, "tax_rate")) throw new Error("invalid_prepayment");
    const taxRate = deduction["tax_rate"];
    if (taxRate !== null && typeof taxRate !== "string")
      throw new Error("invalid_prepayment_tax_rate");
    const key = bucketIdentity(invoice, taxRate);
    if (seen.has(key)) throw new Error("duplicate_prepayment_bucket");
    seen.add(key);
    const candidate = available.documents.find((document) => identity(document["id"]) === invoice);
    if (
      !candidate ||
      !Array.isArray(candidate["ineligibility_reasons"]) ||
      candidate["ineligibility_reasons"].length
    )
      throw new Error("prepayment_not_deductible");
    const bucket = rows(candidate["buckets"]).find(
      (entry) => identity(entry["tax_rate"]) === identity(taxRate),
    );
    if (
      !bucket ||
      bucket["deductible"] !== true ||
      money(bucket["remaining_net"]) < money(deduction["amount"])
    )
      throw new Error("prepayment_bucket_insufficient");
    const prepayment = await provider.retrieve("invoice", invoice, request.organization);
    if (
      !prepayment ||
      prepayment["type"] !== "PREPAYMENT" ||
      !isIssuedInvoice(prepayment) ||
      money(prepayment["balance"]) !== 0n
    )
      throw new Error("prepayment_not_fully_paid");
    if (identity(prepayment["contact"]) !== contact || prepayment["currency"] !== value("currency"))
      throw new Error("prepayment_scope_mismatch");
    for (const [key, expected] of [
      ["branch", branch],
      ["project", project],
    ] as const)
      if (identity(prepayment[key]) !== expected) throw new Error("prepayment_scope_mismatch");
    if (String(prepayment["place_of_supply"] ?? "") !== placeOfSupply)
      throw new Error("prepayment_scope_mismatch");
  }
}
