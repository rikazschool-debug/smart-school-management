import { accountingDifferences } from "./accounting-normalize";
import type { JsonRow } from "./financial";

/** Identity can be saved while explicitly retaining non-accounting field differences. */
export function proveInvoiceIdentity(
  payload: JsonRow,
  organization: string,
  complete: boolean,
  documents: JsonRow[],
) {
  if (!complete || documents.length !== 1) throw new Error("unique_invoice_not_proven");
  const document = documents[0];
  if (
    !document?.["id"] ||
    document["organization_id"] !== organization ||
    document["_kind"] !== "invoice" ||
    !payload["external_id"] ||
    document["external_id"] !== payload["external_id"]
  )
    throw new Error("invoice_identity_mismatch");
  const differences = accountingDifferences(payload, document);
  if (differences.some((path) => !path.startsWith("custom_fields.")))
    throw new Error("accounting_document_mismatch");
  return {
    documentId: String(document["id"]),
    providerStatus: String(document["status"]),
    differences,
    fullyMatched: differences.length === 0,
    document,
  };
}
