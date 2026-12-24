import { money, type JsonRow } from "./financial";
import { isIssuedInvoice } from "./approved-invoice";
import type { FinancialProvider } from "./worker";
const identity = (value: unknown): string =>
  typeof value === "string" ? value : String((value as JsonRow | null)?.["id"] ?? "");
/** Check every original before changing any invoice. The callback must use the durable operation engine. */
export async function ensurePaymentInvoicesIssued(
  provider: FinancialProvider,
  payload: JsonRow,
  organization: string,
  contact: string,
  finalize: (invoice: JsonRow) => Promise<void>,
) {
  const allocations = Array.isArray(payload["invoice_payments"])
    ? (payload["invoice_payments"] as JsonRow[])
    : [];
  const amounts = new Map<string, bigint>();
  for (const allocation of allocations) {
    const id = identity(allocation["invoice"]);
    if (!id) throw new Error("payment_original_invoice_required");
    amounts.set(id, (amounts.get(id) ?? 0n) + money(allocation["amount"]));
  }
  const originals: JsonRow[] = [];
  for (const [id, amount] of amounts) {
    const invoice = await provider.retrieve("invoice", id, organization);
    if (
      !invoice ||
      invoice["organization_id"] !== organization ||
      identity(invoice["contact"]) !== contact
    )
      throw new Error("payment_contact_mismatch");
    if (invoice["currency"] !== payload["currency"]) throw new Error("payment_currency_mismatch");
    if (invoice["balance"] == null || money(invoice["balance"]) < amount)
      throw new Error("payment_exceeds_invoice_balance");
    if (invoice["status"] !== "DRAFT" && !isIssuedInvoice(invoice))
      throw new Error("payment_issued_invoice_required");
    originals.push(invoice);
  }
  for (const invoice of originals)
    if (invoice["status"] === "DRAFT") {
      await finalize(invoice);
      const current = await provider.retrieve("invoice", String(invoice["id"]), organization);
      if (
        !current ||
        !isIssuedInvoice(current) ||
        identity(current["contact"]) !== contact ||
        current["currency"] !== payload["currency"] ||
        money(current["amount"]) !== money(invoice["amount"]) ||
        money(current["tax_amount"]) !== money(invoice["tax_amount"])
      )
        throw new Error("invoice_finalize_unknown");
    }
}
