import { describe, expect, it } from "vitest";
import { proveInvoiceIdentity } from "../lib/wafeq/reconciliation";
const payload = {
  external_id: "rikaz:obligation:one",
  currency: "SAR",
  status: "DRAFT",
  contact: "student-one",
  branch: "girls",
  invoice_number: "RZ-one",
  tax_amount_type: "TAX_INCLUSIVE",
  line_items: [{ account: "revenue", quantity: 1, unit_amount: 250, tax_rate: "vat15" }],
  custom_fields: { guardian: "test guardian" },
};
const document = {
  ...payload,
  id: "inv_existing",
  organization_id: "org_demo",
  _kind: "invoice",
  amount: 250,
  tax_amount: 32.61,
  balance: 250,
  custom_fields: {},
};
describe("read-only invoice identity reconciliation", () => {
  it("links a unique existing draft while preserving missing custom fields as a review difference", () => {
    expect(proveInvoiceIdentity(payload, "org_demo", true, [document])).toMatchObject({
      documentId: "inv_existing",
      providerStatus: "DRAFT",
      fullyMatched: false,
      differences: ["custom_fields.guardian"],
    });
  });
  it("refuses duplicate or incomplete searches", () => {
    expect(() => proveInvoiceIdentity(payload, "org_demo", false, [document])).toThrow(
      "unique_invoice_not_proven",
    );
    expect(() => proveInvoiceIdentity(payload, "org_demo", true, [document, document])).toThrow(
      "unique_invoice_not_proven",
    );
  });
  it("refuses another reference or organization", () => {
    expect(() => proveInvoiceIdentity(payload, "another", true, [document])).toThrow(
      "invoice_identity_mismatch",
    );
    expect(() =>
      proveInvoiceIdentity(payload, "org_demo", true, [{ ...document, external_id: "other" }]),
    ).toThrow("invoice_identity_mismatch");
  });
  it("never tolerates different amounts, tax references, contacts or branches", () => {
    for (const changed of [
      { contact: "other" },
      { branch: "boys" },
      { line_items: [{ ...payload.line_items[0], unit_amount: 251 }] },
      { line_items: [{ ...payload.line_items[0], tax_rate: "zero" }] },
    ]) {
      expect(() =>
        proveInvoiceIdentity(payload, "org_demo", true, [{ ...document, ...changed }]),
      ).toThrow("accounting_document_mismatch");
    }
  });
  it("only declares full matching when all requested fields exist", () => {
    expect(
      proveInvoiceIdentity(payload, "org_demo", true, [
        { ...document, custom_fields: payload.custom_fields },
      ]).fullyMatched,
    ).toBe(true);
  });
});
