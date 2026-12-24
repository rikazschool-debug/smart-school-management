import { proveInvoiceIdentity } from "./reconciliation";
import type { JsonRow } from "./financial";

export const approvedInvoiceOperation = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e";
export const approvedPaymentOperation = "d286920e-72be-4245-b6cb-578a10c6b7a1";
export const approvedInvoiceId = "inv_YCQjau2YC8SJG9u8bz7Fs3";
export const approvedConnection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
export const approvedOrganization = "org_jCBmR86vFM3esU";
export function isIssuedInvoice(document: JsonRow) {
  return (
    ["FINALIZED", "SENT", "PAID", "PARTIALLY_PAID"].includes(String(document["status"])) &&
    typeof document["journal"] === "string" &&
    /^[A-Za-z0-9_-]+$/.test(document["journal"])
  );
}

const guardianFields: Record<string, string> = {
  "اسم ولي الأمر": "cf_JzfDwRUn9wjTa2cAs9UciC",
  "رقم هوية ولي الأمر": "cf_VkJGwfCJY666E95F87Rg2s",
};

/** This approval changes status only, never amounts, original references or guardian values. */
export function proveApprovedInvoice(request: JsonRow, document: JsonRow) {
  const fields = request["custom_fields"] as JsonRow;
  if (
    !fields ||
    Object.keys(fields).length !== 2 ||
    Object.keys(fields).some((k) => !guardianFields[k])
  )
    throw new Error("approved_guardian_fields_required");
  const expected = {
    ...request,
    status: document["status"],
    custom_fields: Object.fromEntries(
      Object.entries(guardianFields).map(([label, id]) => [id, fields[label]]),
    ),
  };
  const proof = proveInvoiceIdentity(expected, approvedOrganization, true, [document]);
  if (
    proof.documentId !== approvedInvoiceId ||
    !proof.fullyMatched ||
    !["DRAFT", "FINALIZED", "SENT"].includes(proof.providerStatus) ||
    document["currency"] !== "SAR" ||
    Number(document["amount"]) !== 250 ||
    Number(document["tax_amount"]) !== 32.61 ||
    Number(document["balance"]) !== 250
  )
    throw new Error("approved_invoice_changed");
  return proof;
}

export function requireNoInvoicePayment(complete: boolean, payments: JsonRow[], reference: string) {
  if (!complete) throw new Error("complete_payment_search_required");
  if (
    payments.some(
      (p) =>
        p["external_id"] === reference ||
        (Array.isArray(p["invoice_payments"]) &&
          (p["invoice_payments"] as JsonRow[]).some(
            (a) =>
              a["invoice"] === approvedInvoiceId ||
              (a["invoice"] as JsonRow | null)?.["id"] === approvedInvoiceId,
          )),
    )
  )
    throw new Error("existing_payment_requires_readonly_reconciliation");
}
