import { expect, it } from "vitest";
import {
  matchStudent,
  studentNumberField,
  studentContactPayload,
  studentContactPlan,
  contactPayloadMatches,
  studentMissing,
  supplierContactPayload,
  verifyPhase2Items,
  phase2Term,
  type P2Row,
} from "@/lib/wafeq-phase2";
import { WAFEQ_PHASE2_ITEMS } from "@/lib/wafeq-phase2-map";
import { distributeDiscount, phase2CreditPreview } from "@/lib/wafeq-phase2-invoice.server";
import { simulatePhase2Acceptance } from "@/lib/wafeq-phase2-simulation.server";
const student = {
  student_number: "000158",
  name: "طالب اختبار",
  national_id: "1000000001",
  address: "عنوان اختبار",
  guardian_name: "ولي أمر",
  guardian_national_id: "1000000002",
  phone: "0500000000",
};
const field = {
  id: "cf_student",
  name_ar: "رقم الطالب",
  apply_to: ["CONTACTS"],
  config: { field_type: "TEXT" },
};
const contact: P2Row = {
  ...studentContactPayload(student, field),
  id: "co_student",
};
it("uses the same text 000158 in billing code and both references without using identity as tax registration", () => {
  expect(contact["code"]).toBe("000158");
  expect(contact["external_id"]).toBe("000158");
  expect(contact["custom_fields"]).toEqual({ cf_student: "000158" });
  expect(contact).not.toHaveProperty("tax_registration_number");
  expect(contact).not.toHaveProperty("tax_identification_number");
});
it("uses an individual customer on create and verifies the party type before reusing a contact", () => {
  const plan = studentContactPlan(student, [], true, field);
  expect(plan).toMatchObject({
    action: "create",
    payload: { party_type: "individual", is_customer: true },
  });
  const business = { ...contact, party_type: "business" };
  expect(contactPayloadMatches(business, studentContactPayload(student, field))).toBe(false);
  expect(studentContactPlan(student, [business], true, field, "co_student")).toMatchObject({
    action: "update",
    contactId: "co_student",
    payload: { party_type: "individual" },
  });
  expect(studentContactPlan(student, [contact], true, field, "co_student")).toMatchObject({
    action: "reuse",
  });
});

it("requires review before changing the party type of a contact that is also a supplier", () => {
  const supplier = { ...contact, party_type: "business", is_supplier: true };
  expect(studentContactPlan(student, [supplier], true, field, "co_student")).toMatchObject({
    action: "blocked",
    match: { state: "review" },
  });
  const legacySupplier = { ...supplier, external_id: "", code: "" };
  expect(studentContactPlan(student, [legacySupplier], true, field)).toMatchObject({
    action: "blocked",
    match: { state: "review" },
  });
});

it("requires one active CONTACTS text field and never uses SALES term fields or NUMBER types", () => {
  expect(studentNumberField([field])).toEqual(field);
  for (const changed of [
    { apply_to: ["SALES"] },
    { config: { field_type: "NUMBER" } },
    { is_active: false },
    { is_line_item_field: true },
  ])
    expect(studentNumberField([{ ...field, ...changed }])).toBeUndefined();
  expect(studentNumberField([field, field])).toBeUndefined();
});
it("official invoice creation does not require an address, and address is not a customer-link identifier", () => {
  expect(studentMissing({ ...student, address: "" })).toEqual([]);
  expect(studentContactPayload({ ...student, address: "" }, field)).not.toHaveProperty("address");
  expect(matchStudent({ ...student, address: "" }, [], true, field).state).toBe("missing");
  for (const key of [
    "student_number",
    "name",
    "national_id",
    "guardian_name",
    "guardian_national_id",
    "phone",
  ]) {
    const s = { ...student, [key]: "" };
    expect(() => studentContactPayload(s, field)).toThrow("student_contact_not_ready");
  }
});
it("accepts exact reference/identity/field but blocks conflicts, stale links and ambiguous searches", () => {
  expect(matchStudent(student, [contact], true, field)).toMatchObject({
    state: "ready",
    contactId: "co_student",
  });
  expect(matchStudent(student, [contact], true, field, "co_student").state).toBe("linked");
  for (const c of [
    { ...contact, company_identification: [] },
    { ...contact, custom_fields: { cf_student: "158" } },
  ])
    expect(matchStudent(student, [c], true, field).state).toBe("conflict");
  expect(matchStudent(student, [contact, contact], true, field).state).toBe("conflict");
  expect(matchStudent(student, [], false, field).state).toBe("review");
  expect(matchStudent(student, [], true, field, "co_missing").state).toBe("review");
  expect(matchStudent(student, [{ ...contact, external_id: "other" }], true, field).state).toBe(
    "conflict",
  );
  expect(matchStudent(student, [{ ...contact, external_id: "" }], true, field).state).toBe(
    "review",
  );
  expect(matchStudent(student, [{ ...contact, code: "" }], true, field).state).toBe("review");
  expect(matchStudent(student, [{ ...contact, code: "other" }], true, field).state).toBe(
    "conflict",
  );
  expect(
    matchStudent(
      student,
      [{ id: "same-name", name: student.name, phone: student.phone }],
      true,
      field,
    ).state,
  ).toBe("missing");
});
it("keeps each sibling independent and the student account across school/year/guardian changes", () => {
  expect(
    matchStudent(
      { ...student, school: "new", year: "next", guardian_name: "آخر" },
      [contact],
      true,
      field,
      "co_student",
    ).state,
  ).toBe("linked");
  expect(
    matchStudent(
      { ...student, student_number: "000159", national_id: "1000000003" },
      [contact],
      true,
      field,
    ).state,
  ).toBe("missing");
});
it("supplier model never requires guardian/student fields", () =>
  expect(supplierContactPayload("مورد")).toEqual({
    name: "مورد",
    is_supplier: true,
  }));
it("checks all64 by exact ID and SKU, and rejects same-name/id conflicts", () => {
  expect(WAFEQ_PHASE2_ITEMS).toHaveLength(64);
  expect(new Set(WAFEQ_PHASE2_ITEMS.map((i) => i.sku)).size).toBe(64);
  const valid = WAFEQ_PHASE2_ITEMS.map((i) => ({
    id: i.wafeq_item_id,
    sku: i.sku,
  }));
  expect(verifyPhase2Items(valid).filter((i) => i.state === "verified")).toHaveLength(64);
  expect(
    verifyPhase2Items(valid.map((i) => ({ ...i, id: "different" }))).every(
      (i) => i.state === "conflict" && i.itemId === null,
    ),
  ).toBe(true);
  expect(verifyPhase2Items([]).every((i) => i.state === "missing")).toBe(true);
});
it("does not enable third term automatically and requires the actual SELECT choice", () => {
  const f = {
    id: "cf_term",
    apply_to: ["SALES"],
    config: {
      field_type: "SELECT",
      metadata: {
        choices: [{ value: "fohqc" }, { value: "4gji7" }, { value: "dh301" }],
      },
    },
  };
  expect(phase2Term(f, 1, [1, 2])).toEqual({ cf_term: "fohqc" });
  expect(phase2Term(f, 3, [1, 2])).toBeUndefined();
  expect(phase2Term(f, 3, [1, 2, 3])).toEqual({ cf_term: "dh301" });
});
it("allocates fixed/percentage discounts to eligible lines without cent loss or excessive discount", () => {
  expect(distributeDiscount(["100.00", "100.00"], { kind: "percent", value: "10" })).toEqual([
    "10.00",
    "10.00",
  ]);
  expect(
    distributeDiscount(["1.00", "1.00", "1.00"], {
      kind: "fixed",
      value: "0.01",
    }),
  ).toEqual(["0.01", "0.00", "0.00"]);
  expect(() => distributeDiscount(["10"], { kind: "fixed", value: "11" })).toThrow(
    "invalid_discount",
  );
});
it("credit notes retain original service, branch and exemption without editing the issued invoice", () => {
  const original = {
    id: "inv_original",
    status: "SENT",
    contact: "co_student",
    branch: "br_original",
    currency: "SAR",
    amount: "100",
    tax_amount_type: "TAX_EXCLUSIVE",
    line_items: [
      {
        item: "itm_original",
        tax_rate: "tax0",
        tax_exemption_reason: "VATEX-SA-EDU",
        unit_amount: "100",
        quantity: 1,
        description: "رسوم",
      },
    ],
  };
  const copy = structuredClone(original),
    note = phase2CreditPreview(original, "10", "خصم لاحق", "2026-12-15", "CN-1");
  expect(note.originalInvoiceId).toBe("inv_original");
  expect(note.payload["branch"]).toBe("br_original");
  expect(note.payload["line_items"]).toEqual([
    expect.objectContaining({
      item: "itm_original",
      tax_rate: "tax0",
      tax_exemption_reason: "VATEX-SA-EDU",
      unit_amount: "10",
    }),
  ]);
  expect(original).toEqual(copy);
  expect(() =>
    phase2CreditPreview({ ...original, status: "DRAFT" }, "10", "خصم", "2026-12-15", "CN-2"),
  ).toThrow("issued_original_required");
});
it("passes the end-to-end isolated acceptance scenarios without provider writes", async () => {
  const result = await simulatePhase2Acceptance();
  expect(result.results).toHaveLength(18);
  expect(result.results.filter((r) => !r.passed)).toEqual([]);
  expect(result.providerWrites).toBe(0);
  expect(result.realProviderAcceptance).toBe(false);
});
