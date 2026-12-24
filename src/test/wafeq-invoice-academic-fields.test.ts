import { expect, it } from "vitest";
import { invoiceAcademicFields } from "@/lib/wafeq/invoice-academic-fields";
import { buildSourcePreview, validateContract, type JsonRow } from "@/lib/wafeq/financial";
const field = (id: string, name_ar: string, type: string, line = false) => ({
  id,
  name_ar,
  is_active: true,
  is_line_item_field: line,
  apply_to: ["SALES"],
  config: {
    field_type: type,
    metadata: {
      choices: [
        { label: "الأول", value: "first" },
        { label: "الثاني", value: "second" },
      ],
    },
  },
});
const preview = (): JsonRow => ({
  contact: "contact",
  currency: "SAR",
  invoice_date: "2026-12-17",
  invoice_due_date: "2026-12-17",
  invoice_number: "test",
  custom_fields: { cf_guardian: "Guardian" },
  line_items: [
    {
      description: "Tuition",
      quantity: 1,
      unit_amount: "1000",
      custom_fields: { cf_existing: "retain" },
    },
    { description: "Transport", quantity: 1, unit_amount: "200" },
  ],
});
it("fills full original year and calendar term in separate document fields without losing guardian data", () => {
  const p = preview();
  expect(
    invoiceAcademicFields(
      p,
      [field("cf_year", "العام الدراسي", "TEXT"), field("cf_term", "الفصل الدراسي", "SELECT")],
      "2027/2028",
      2,
      [1, 2],
    ).blockers,
  ).toEqual([]);
  expect(p["custom_fields"]).toEqual({
    cf_guardian: "Guardian",
    cf_year: "2027/2028",
    cf_term: "second",
  });
});
it("fills each line field independently alongside the existing document term", () => {
  const p = preview();
  invoiceAcademicFields(
    p,
    [
      field("cf_year", "العام الدراسي", "TEXT", true),
      field("cf_line_term", "الفصل الدراسي", "TEXT", true),
      field("cf_term", "الفصل الدراسي", "SELECT"),
    ],
    "2027/2028",
    2,
    [1, 2],
  );
  expect(p["custom_fields"]).toEqual({
    cf_guardian: "Guardian",
    cf_term: "second",
  });
  expect(p["line_items"]).toEqual([
    expect.objectContaining({
      unit_amount: "1000",
      custom_fields: {
        cf_existing: "retain",
        cf_year: "2027/2028",
        cf_line_term: "الثاني",
      },
    }),
    expect.objectContaining({
      unit_amount: "200",
      custom_fields: { cf_year: "2027/2028", cf_line_term: "الثاني" },
    }),
  ]);
  expect(validateContract("invoice", p)["line_items"]).toEqual(p["line_items"]);
});
it("the actual numeric line year is blocked rather than silently shortened or sent as invalid text", () => {
  const p = preview();
  const result = invoiceAcademicFields(
    p,
    [
      field("cf_year", "العام الدراسي", "NUMBER", true),
      field("cf_line_term", "الفصل الدراسي", "TEXT", true),
    ],
    "2027/2028",
    1,
    [1, 2],
  );
  expect(result.blockers).toContain("تعريف حقل العام الدراسي مكرر أو غير متوافق");
  expect((p["line_items"] as JsonRow[])[0]?.["custom_fields"]).toEqual({
    cf_existing: "retain",
    cf_line_term: "الأول",
  });
});
it("a provider choice never enables an unavailable third term", () => {
  const p = preview();
  expect(
    invoiceAcademicFields(
      p,
      [field("cf_term", "الفصل الدراسي", "TEXT", true)],
      "2027/2028",
      3,
      [1, 2],
    ).blockers,
  ).toContain("يلزم حقل الفصل الدراسي وخيار مطابق لتقويم العام");
  expect((p["line_items"] as JsonRow[])[0]?.["custom_fields"]).toEqual({
    cf_existing: "retain",
  });
});
it("duplicate fields in the same scope cannot be selected arbitrarily", () => {
  const p = preview();
  expect(
    invoiceAcademicFields(
      p,
      [field("cf_year1", "العام الدراسي", "TEXT"), field("cf_year2", "العام الدراسي", "TEXT")],
      "2027/2028",
      1,
      [1],
    ).blockers,
  ).toContain("تعريف حقل العام الدراسي مكرر أو غير متوافق");
  expect(p["custom_fields"]).toEqual({ cf_guardian: "Guardian" });
});
it("invoice contract rejects malformed line custom values and does not widen other document contracts", () => {
  const p = preview();
  p["line_items"] = [
    {
      description: "Tuition",
      quantity: 1,
      unit_amount: "1000",
      custom_fields: { guardian_id: { private: "no" } },
    },
  ];
  expect(() => validateContract("invoice", p)).toThrow("invalid_line_custom_fields");
});
it("source invoices carry guardian fields independently and no longer duplicate them into notes", () => {
  const p = buildSourcePreview(
    {
      id: "obligation",
      source_type: "sf_obligations",
      school_id: "school",
      student_id: "student",
      amount: "1000",
      kind: "tuition",
      date: "2026-12-17",
      guardian_name: "Guardian",
      guardian_national_id: "001234",
    },
    {},
  );
  expect(p.payload["custom_fields"]).toEqual({
    "اسم ولي الأمر": "Guardian",
    "رقم هوية ولي الأمر": "001234",
  });
  expect(p.payload).not.toHaveProperty("notes");
});
