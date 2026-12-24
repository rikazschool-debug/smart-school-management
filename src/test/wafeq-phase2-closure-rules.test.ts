import { expect, it } from "vitest";
import { matchStudent, studentContactPayload, studentReferenceEvidence } from "@/lib/wafeq-phase2";
import { readableStudentPayment, serviceCoverage } from "@/lib/wafeq-phase2-services";
import { validateContract } from "@/lib/wafeq/financial";
import { combinePhase2Previews, phase2CreditPreview } from "@/lib/wafeq-phase2-invoice.server";

const student = {
  student_number: "000158",
  name: "طالب اصطناعي",
  national_id: "1000000001",
  address: "عنوان اصطناعي",
  guardian_name: "ولي أمر اصطناعي",
  guardian_national_id: "1000000002",
  phone: "0500000000",
};
const field = {
  id: "cf_student",
  name_ar: "رقم الطالب",
  apply_to: ["CONTACTS"],
  config: { field_type: "TEXT" },
};
const contact = { ...studentContactPayload(student, field), id: "contact" };
it("an exact dual reference does not hide a second contact with the same student identity", () => {
  expect(
    matchStudent(
      student,
      [contact, { ...contact, id: "legacy", external_id: "other" }],
      true,
      field,
    ).state,
  ).toBe("conflict");
  expect(
    matchStudent(
      student,
      [contact, { id: "sibling", phone: student.phone, name: student.name }],
      true,
      field,
    ).state,
  ).toBe("ready");
});
it("canonical C-Smart requires a saved identical reference and never supplies an invented address", () => {
  expect(studentReferenceEvidence({ csmart_no: "000158" }, {})).toMatchObject({
    student_number: "",
    address: "",
    csmartAvailable: true,
  });
  expect(
    studentReferenceEvidence(
      { csmart_no: "158" },
      { student_number: "000158", address: "عنوان محفوظ" },
    ),
  ).toMatchObject({
    student_number: "",
    address: "عنوان محفوظ",
    referenceConflict: true,
  });
});
const invoice = {
  id: "issued",
  status: "SENT",
  contact: "contact",
  branch: "historic",
  amount: "100",
  currency: "SAR",
  tax_amount_type: "TAX_EXCLUSIVE",
  line_items: [
    {
      description: "رسوم",
      quantity: 1,
      unit_amount: "100",
      item: "item",
      tax_rate: "tax",
    },
  ],
};
const payment = {
  id: "payment",
  contact: "contact",
  journal: "journal",
  invoice_payments: [{ invoice: "issued", amount: "20" }],
};
it("a direct Wafeq payment is readable only through invoices already authorized for the student", () => {
  expect(readableStudentPayment(payment, "contact", [invoice], true, "org")).toBe(true);
  expect(readableStudentPayment(payment, "contact", [], true, "org")).toBe(false);
  expect(
    readableStudentPayment({ ...payment, contact: "sibling" }, "contact", [invoice], true, "org"),
  ).toBe(false);
});
it("mixed-party payment allocations and private expense/advance blocks never leak to a guardian", () => {
  for (const changed of [
    { invoice_payments: [{ invoice: "issued" }, { invoice: "sibling" }] },
    { bill_payments: [{ bill: "private" }] },
    { credit_notes: [{ amount: "20" }] },
    { journal: null },
    { organization: "other" },
    { organization_id: "other" },
  ]) {
    expect(
      readableStudentPayment({ ...payment, ...changed }, "contact", [invoice], true, "org"),
    ).toBe(false);
  }
});
it("unposted payments remain visible only to authorized staff, not family", () => {
  expect(
    readableStudentPayment({ ...payment, journal: null }, "contact", [invoice], false, "org"),
  ).toBe(true);
  expect(
    readableStudentPayment({ ...payment, journal: null }, "contact", [invoice], true, "org"),
  ).toBe(false);
});
it("issued customer advances are readable for their exact student without inventing an invoice", () => {
  const advance = {
    id: "advance-payment",
    payment_type: "CUSTOMER_ADVANCE",
    contact: "contact",
    organization_id: "org",
    journal: "actual-journal",
    amount: "150",
    currency: "SAR",
    credit_notes: [{ amount: "150" }],
  };
  expect(readableStudentPayment(advance, "contact", [], true, "org")).toBe(true);
  for (const changed of [
    { contact: "sibling" },
    { organization_id: "other" },
    { journal: null },
    { payment_type: "SUPPLIER_ADVANCE" },
    { amount: "250" },
    { bill_payments: [{ bill: "private" }] },
  ])
    expect(readableStudentPayment({ ...advance, ...changed }, "contact", [], true, "org")).toBe(
      false,
    );
});
const payload = {
  contact: "contact",
  currency: "SAR",
  invoice_date: "2026-12-15",
  invoice_due_date: "2026-12-31",
  invoice_number: "SYN",
  status: "DRAFT",
  line_items: invoice.line_items,
};
it("official invoice validation preserves a numeric line percentage instead of silently losing the discount", () => {
  const result = validateContract("invoice", {
    ...payload,
    line_items: [{ ...invoice.line_items[0], discount: 12.3456789, student_id: "private" }],
  });
  expect(result["line_items"]).toEqual([expect.objectContaining({ discount: 12.3456789 })]);
  expect((result["line_items"] as Record<string, unknown>[])[0]).not.toHaveProperty("student_id");
});
it("outbound invoice discounts reject invalid percentages before transport", () => {
  for (const discount of [-1, 101, Infinity, NaN, "10"])
    expect(() =>
      validateContract("invoice", {
        ...payload,
        line_items: [{ ...invoice.line_items[0], discount }],
      }),
    ).toThrow("invalid_line_discount");
});
it("line discounts do not widen another resource contract", () => {
  const result = validateContract("credit", {
    ...payload,
    credit_note_date: "2026-12-15",
    credit_note_number: "SYN-CN",
    line_items: [{ ...invoice.line_items[0], discount: 10 }],
  });
  expect((result["line_items"] as Record<string, unknown>[])[0]).not.toHaveProperty("discount");
});
it("a later credit with an unproven original header allocation is blocked rather than overstating the eligible line", () => {
  expect(() =>
    phase2CreditPreview(
      { ...invoice, discount_amount: "20" },
      "90",
      "سبب اصطناعي",
      "2026-12-15",
      "SYN-CN",
    ),
  ).toThrow("original_header_discount_review_required");
  expect(
    phase2CreditPreview(invoice, "20", "سبب اصطناعي", "2026-12-15", "SYN-CN").payload["branch"],
  ).toBe("historic");
});
it("native mixed-tax discounts survive the actual contract and retain a disabled financial-send gate", () => {
  const previews = ["zero", "sales"].map((tax, n) => ({
    source: {
      id: `source${n}`,
      student_id: "student",
      school_id: "historic",
      year_id: "year",
      term: 1,
      approved_gross: "100",
    },
    payload: {
      ...payload,
      branch: "historic",
      tax_amount_type: "TAX_EXCLUSIVE",
      discount_account: "revenue",
      line_items: [
        {
          ...invoice.line_items[0],
          account: "revenue",
          tax_rate: tax,
          ...(tax === "zero" ? { tax_exemption_reason: "VATEX-SA-EDU" } : {}),
        },
      ],
    },
    blockers: [],
  }));
  const preview = combinePhase2Previews(previews, [], { kind: "fixed", value: "20" }, [
    { id: "zero", rate: 0, tax_type: "SALES" },
    { id: "sales", rate: 15, tax_type: "SALES" },
  ]);
  const outbound = validateContract("invoice", preview.payload);
  expect((outbound["line_items"] as Record<string, unknown>[]).map((l) => l["discount"])).toEqual([
    10, 10,
  ]);
  expect(preview.totals).toMatchObject({ tax: "13.50", total: "193.50" });
  expect(outbound).not.toHaveProperty("discount_amount");
  expect(preview.realSendAllowed).toBe(false);
});
const grade = { id: "grade", stage_id: "stage", name: "صف اصطناعي" },
  binding = {
    school_id: "school",
    year_id: "year",
    kind: "tuition",
    stage_id: "stage",
    grade_id: "grade",
    sku: "sku",
    wafeq_item_id: "item",
    approved: true,
    wafeq_organization_id: "org",
    connection_revision: 1,
  },
  item = { sku: "sku", itemId: "item", state: "verified" };
it("service coverage reports offered unlinked grades and only recorded transport options without name inference", () => {
  const coverage = serviceCoverage(
    "school",
    "year",
    [grade],
    ["outbound", "outbound"],
    [],
    "org",
    1,
    [item],
  );
  expect(coverage.map((c) => c.state)).toEqual(["unlinked", "unlinked"]);
  expect(
    coverage.filter((c) => c.kind === "transport").map((c) => c.source_transport_type),
  ).toEqual(["outbound"]);
});
it("multiple service links or stale item identities are conflicts, not usable approvals", () => {
  expect(
    serviceCoverage("school", "year", [grade], [], [binding, binding], "org", 1, [item])[0]?.state,
  ).toBe("conflict");
  expect(
    serviceCoverage("school", "year", [grade], [], [binding], "org", 2, [item])[0]?.state,
  ).toBe("conflict");
});
it("a saved service draft stays unusable until exact current item and explicit local approval agree", () => {
  expect(
    serviceCoverage("school", "year", [grade], [], [{ ...binding, approved: false }], "org", 1, [
      item,
    ])[0]?.state,
  ).toBe("draft");
  expect(
    serviceCoverage("school", "year", [grade], [], [binding], "org", 1, [item])[0]?.state,
  ).toBe("verified");
});
it("multi-line preview preserves deferred fields without changing draft or financial approval gates", () => {
  const previews = ["one", "two"].map((id) => ({
    source: {
      id,
      student_id: "student",
      school_id: "historic",
      year_id: "year",
      term: 1,
      approved_gross: "100",
    },
    payload: {
      ...payload,
      branch: "historic",
      tax_amount_type: "TAX_EXCLUSIVE",
    },
    blockers: [],
    deferredFields: ["العام الدراسي"],
  }));
  const result = combinePhase2Previews(previews, [], undefined, [
    { id: "tax", rate: 15, tax_type: "SALES" },
  ]);
  expect(result.deferredFields).toEqual(["العام الدراسي"]);
  expect(result.blockers).toEqual([]);
  expect(result.payload.status).toBe("DRAFT");
  expect(result.realSendAllowed).toBe(false);
  expect(result.totals).toMatchObject({ tax: "30.00", total: "230.00" });
});
