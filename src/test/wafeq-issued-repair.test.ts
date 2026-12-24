import { expect, it } from "vitest";
import {
  issuedRepairFields,
  proveIssuedRepair,
  issuedRepairInvoice,
} from "@/lib/wafeq/issued-repair";
const request = {
  status: "DRAFT",
  external_id: "original",
  contact: "student",
  currency: "SAR",
  branch: "branch",
  line_items: [
    {
      quantity: "1",
      unit_amount: "1000",
      account: "revenue",
      item: "item",
      tax_rate: "zero",
      tax_exemption_reason: "VATEX-SA-EDU",
    },
  ],
  custom_fields: {
    "اسم ولي الأمر": "Guardian",
    "رقم هوية ولي الأمر": "SyntheticID",
  },
};
const definitions = ["اسم ولي الأمر", "رقم هوية ولي الأمر"].map((name_ar, i) => ({
  id: `cf_sales${i}`,
  name_ar,
  is_active: true,
  apply_to: ["SALES"],
  config: { field_type: "TEXT" },
}));
const document = {
  ...request,
  id: issuedRepairInvoice,
  organization_id: "org",
  _kind: "invoice",
  status: "SENT",
  journal: "jou_original",
  amount: "1000",
  tax_amount: "0",
  balance: "1000",
  custom_fields: { cf_sales0: "Guardian", cf_sales1: "SyntheticID" },
};
it("uses unique SALES definitions rather than similarly named CONTACTS fields", () => {
  const mapped = issuedRepairFields(
    [...definitions, { ...definitions[0], id: "cf_contact", apply_to: ["CONTACTS"] }],
    request,
  );
  expect(mapped.values).toEqual(document.custom_fields);
  expect(mapped.fields["اسم ولي الأمر"]).toBe("cf_sales0");
});
it("accepts the existing manually issued1000 with the original accounting fields and both translated values", () => {
  expect(
    proveIssuedRepair(request, document, "org", issuedRepairFields(definitions, request).values),
  ).toEqual({ differences: [], journal: "jou_original" });
});
it("does not mark missing guardian fields verified", () => {
  expect(() =>
    proveIssuedRepair(
      request,
      { ...document, custom_fields: {} },
      "org",
      issuedRepairFields(definitions, request).values,
    ),
  ).toThrow("issued_invoice_mismatch");
});
it.each([
  { id: "another_invoice" },
  { organization_id: "other" },
  { contact: "other_student" },
  { branch: "other_branch" },
  { amount: "999" },
  { balance: "500" },
  { status: "DRAFT" },
  { journal: null },
  { line_items: [{ ...request.line_items[0], item: "another_item" }] },
])("refuses altered original evidence %j", (change) => {
  expect(() =>
    proveIssuedRepair(
      request,
      { ...document, ...change },
      "org",
      issuedRepairFields(definitions, request).values,
    ),
  ).toThrow("issued_invoice_mismatch");
});
it("rejects ambiguous field definitions instead of guessing", () => {
  expect(() =>
    issuedRepairFields([...definitions, { ...definitions[0], id: "cf_duplicate" }], request),
  ).toThrow("verified_fields_required");
});
