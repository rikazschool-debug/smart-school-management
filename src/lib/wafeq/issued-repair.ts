import { accountingDifferences } from "./accounting-normalize";
import { isIssuedInvoice } from "./approved-invoice";
import type { JsonRow } from "./financial";

export const issuedRepairOperation = "1a9aaaca-e6e3-4183-8a28-481ad5804b15";
export const issuedRepairInvoice = "inv_Akdvrb5e85muWvmRWDNArr";
export const issuedRepairCollection = "ad5d07a0-a096-4371-8884-db2de15aa440";
export const issuedRepairStudent = "1c885d90-4135-458c-a2b8-02c881114550";
export const issuedRepairConnection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const labels = ["اسم ولي الأمر", "رقم هوية ولي الأمر"];

/** Translate labels only using unique live SALES TEXT definitions, never CONTACTS definitions. */
export function issuedRepairFields(definitions: JsonRow[], request: JsonRow) {
  const fields: JsonRow = {},
    values: JsonRow = {};
  const original = request["custom_fields"] as JsonRow | undefined;
  if (
    !original ||
    Object.keys(original).length !== 2 ||
    Object.keys(original).some((k) => !labels.includes(k))
  )
    throw Error("approved_guardian_fields_required");
  for (const label of labels) {
    const matches = definitions.filter(
      (f) =>
        f["name_ar"] === label &&
        f["is_active"] === true &&
        f["is_line_item_field"] !== true &&
        Array.isArray(f["apply_to"]) &&
        f["apply_to"].includes("SALES") &&
        (f["config"] as JsonRow | undefined)?.["field_type"] === "TEXT",
    );
    const id = matches[0]?.["id"];
    if (matches.length !== 1 || typeof id !== "string" || !/^cf_[A-Za-z0-9]+$/.test(id))
      throw Error("verified_fields_required");
    fields[label] = id;
    values[id] = original[label];
  }
  return { fields, values };
}

/** The owner already issued this original in Wafeq. Status is its lifecycle, not a new request. */
export function proveIssuedRepair(
  request: JsonRow,
  document: JsonRow,
  organization: string,
  values?: JsonRow,
) {
  if (
    document["id"] !== issuedRepairInvoice ||
    document["organization_id"] !== organization ||
    document["_kind"] !== "invoice" ||
    !isIssuedInvoice(document) ||
    !["SENT", "FINALIZED"].includes(String(document["status"])) ||
    Number(document["amount"]) !== 1000 ||
    Number(document["tax_amount"]) !== 0 ||
    Number(document["balance"]) !== 1000 ||
    document["currency"] !== "SAR"
  )
    throw Error("issued_invoice_mismatch");
  const expected: JsonRow = { ...request, status: document["status"] };
  if (values) expected["custom_fields"] = values;
  const differences = accountingDifferences(expected, document);
  if (differences.some((p) => values || !p.startsWith("custom_fields.")))
    throw Error("issued_invoice_mismatch");
  return { differences, journal: String(document["journal"]) };
}
