import { expect, it } from "vitest";
import {
  PHASE2_ACADEMIC_YEAR_FIELD,
  PHASE2_CONTACT_FIELD_SPECS,
  contactPayloadMatches,
  phase2ContactFieldsReady,
  phase2TextField,
  studentContactPayload,
  studentContactPlan,
  type P2Row,
  type Phase2FieldSpec,
} from "@/lib/wafeq-phase2";
import { phase2InvoicePreview } from "@/lib/wafeq-phase2-invoice.server";

const textField = (spec: Phase2FieldSpec): P2Row => ({
  id: `cf_${spec.key}`,
  name: spec.name,
  name_ar: spec.label,
  apply_to: [spec.applyTo],
  is_active: true,
  is_line_item_field: false,
  config: { field_type: "TEXT", metadata: {} },
});
const contactFields = PHASE2_CONTACT_FIELD_SPECS.map(textField);
const salesGuardianFields = [
  {
    id: "cf_sales_guardian",
    name_ar: "اسم ولي الأمر",
    apply_to: ["SALES"],
    is_active: true,
    is_line_item_field: false,
    config: { field_type: "TEXT" },
  },
  {
    id: "cf_sales_guardian_id",
    name_ar: "رقم هوية ولي الأمر",
    apply_to: ["SALES"],
    is_active: true,
    is_line_item_field: false,
    config: { field_type: "TEXT" },
  },
];
const termField = {
  id: "cf_term",
  name_ar: "الفصل الدراسي",
  apply_to: ["SALES"],
  is_active: true,
  is_line_item_field: false,
  config: {
    field_type: "SELECT",
    metadata: {
      choices: [
        { value: "first", label: "الأول" },
        { value: "second", label: "الثاني" },
        { value: "third", label: "الثالث" },
      ],
    },
  },
};
const student: P2Row = {
  id: "student-one",
  student_number: "000158",
  rikaz_number: "0002",
  name: "طالبة اصطناعية",
  national_id: "1000000001",
  address: "عنوان اصطناعي",
  school: "مدرسة اصطناعية",
  academic_year: "2026/2027",
  stage: "الابتدائية",
  grade: "الأول",
  section: "أ",
  birth_date: "2018-01-01",
  gender: "female",
  guardian_name: "ولي أمر اصطناعي",
  guardian_national_id: "1000000002",
  guardian_email: "guardian@example.test",
  guardian_relationship: "father",
  phone: "0500000000",
};

it("uses every approved CONTACTS definition once and carries the independent Rikaz number and academic source", () => {
  const payload = studentContactPayload(student, contactFields[0]!, contactFields);
  expect(phase2ContactFieldsReady(contactFields)).toBe(true);
  expect(payload).toMatchObject({
    code: "000158",
    external_id: "000158",
    phone: "0500000000",
    email: "guardian@example.test",
  });
  expect(payload["custom_fields"]).toMatchObject({
    cf_student_number: "000158",
    cf_rikaz_number: "0002",
    cf_guardian_name: "ولي أمر اصطناعي",
    cf_guardian_national_id: "1000000002",
    cf_school: "مدرسة اصطناعية",
    cf_academic_year: "2026/2027",
    cf_stage: "الابتدائية",
    cf_grade: "الأول",
    cf_section: "أ",
    cf_guardian_relationship: "father",
    cf_birth_date: "2018-01-01",
    cf_gender: "female",
  });
  expect(contactPayloadMatches({ ...payload, id: "co_one" }, payload)).toBe(true);
});

it("updates the same linked contact after guardian or promotion changes and preserves unrelated provider fields", () => {
  const original = studentContactPayload(student, contactFields[0]!, contactFields);
  const current = {
    ...original,
    id: "co_same",
    custom_fields: {
      ...(original["custom_fields"] as P2Row),
      cf_other: "preserved",
    },
  };
  expect(
    studentContactPlan(student, [current], true, contactFields[0], "co_same", contactFields).action,
  ).toBe("reuse");
  const promoted = {
    ...student,
    academic_year: "2027/2028",
    grade: "الثاني",
    guardian_name: "ولي أمر محدث",
  };
  const plan = studentContactPlan(
    promoted,
    [current],
    true,
    contactFields[0],
    "co_same",
    contactFields,
  );
  expect(plan).toMatchObject({ action: "update", contactId: "co_same" });
  expect(plan.payload).toMatchObject({
    custom_fields: {
      cf_other: "preserved",
      cf_academic_year: "2027/2028",
      cf_grade: "الثاني",
      cf_guardian_name: "ولي أمر محدث",
    },
  });
  expect(contactPayloadMatches({ ...current, ...plan.payload }, plan.payload!)).toBe(true);
});

it("keeps siblings as separate student customers even when all guardian fields match", () => {
  const firstContact = {
    ...studentContactPayload(student, contactFields[0]!, contactFields),
    id: "co_first",
  };
  const sibling = {
    ...student,
    id: "student-two",
    student_number: "000159",
    rikaz_number: "0003",
    national_id: "1000000003",
    name: "شقيقة اصطناعية",
  };
  const plan = studentContactPlan(
    sibling,
    [firstContact],
    true,
    contactFields[0],
    undefined,
    contactFields,
  );
  expect(plan.action).toBe("create");
  expect(plan.payload).toMatchObject({
    code: "000159",
    external_id: "000159",
    custom_fields: {
      cf_student_number: "000159",
      cf_guardian_national_id: "1000000002",
    },
  });
});

it("refuses duplicate or incompatible custom definitions instead of creating another field", () => {
  expect(
    phase2ContactFieldsReady([...contactFields, textField(PHASE2_CONTACT_FIELD_SPECS[2]!)]),
  ).toBe(false);
  expect(
    phase2TextField(
      [
        {
          ...textField(PHASE2_ACADEMIC_YEAR_FIELD),
          config: { field_type: "NUMBER" },
        },
      ],
      PHASE2_ACADEMIC_YEAR_FIELD,
    ),
  ).toBeUndefined();
});

it.each(["tuition", "transport"])(
  "prepares %s invoice year, term and guardian fields from the obligation without a provider write",
  (kind) => {
    const fields = [...salesGuardianFields, textField(PHASE2_ACADEMIC_YEAR_FIELD), termField];
    const source = {
      source_type: "sf_obligations",
      id: `source-${kind}`,
      student_id: "student-one",
      school_id: "school",
      year_id: "year-original",
      kind,
      term: 2,
      amount: "100",
      approved_gross: "100",
      status: "approved",
      date: "2027-02-01",
    };
    const preview = phase2InvoicePreview(
      source,
      { mappings: [] },
      student,
      fields,
      [1, 2],
      "2026/2027",
    );
    expect(preview.payload["custom_fields"]).toEqual({
      cf_sales_guardian: "ولي أمر اصطناعي",
      cf_sales_guardian_id: "1000000002",
      cf_academic_year: "2026/2027",
      cf_term: "second",
    });
    expect(preview.payload["status"]).toBe("DRAFT");
    expect(preview).toMatchObject({
      simulationOnly: true,
      realPostingEnabled: false,
    });
    const missingYear = phase2InvoicePreview(
      source,
      { mappings: [] },
      student,
      fields.filter((field) => field["id"] !== "cf_academic_year"),
      [1, 2],
      "2026/2027",
    );
    expect(missingYear.deferredFields).toContain("العام الدراسي");
    expect(missingYear.blockers).toEqual(preview.blockers);
    expect(missingYear.academicYear).toBe("2026/2027");
    expect(missingYear.payload["custom_fields"]).not.toHaveProperty("cf_academic_year");
  },
);

it("defers unavailable Premium fields without changing amounts, tax, draft policy or trusted source checks", () => {
  const source = {
    source_type: "sf_obligations",
    id: "source",
    student_id: "student-one",
    school_id: "school",
    kind: "transport",
    term: 2,
    amount: "100",
    approved_gross: "100",
    status: "approved",
    date: "2027-02-01",
  };
  const baseline = phase2InvoicePreview(
    source,
    { mappings: [] },
    student,
    [termField, textField(PHASE2_ACADEMIC_YEAR_FIELD)],
    [1, 2],
    "2026/2027",
  );
  const limited = phase2InvoicePreview(source, { mappings: [] }, student, [], [1, 2], "2026/2027");
  expect(limited.deferredFields).toEqual(
    expect.arrayContaining([
      "العام الدراسي",
      "الفصل الدراسي",
      "اسم ولي الأمر",
      "رقم هوية ولي الأمر",
    ]),
  );
  expect(limited.blockers).toEqual(baseline.blockers);
  expect(limited.payload["status"]).toBe("DRAFT");
  expect(limited.payload["custom_fields"]).toEqual({});
  expect(limited.payload["line_items"]).toEqual(baseline.payload["line_items"]);
  expect(limited).toMatchObject({
    simulationOnly: true,
    realPostingEnabled: false,
  });
});
it("missing authoritative year and unavailable calendar term still block, even without Premium fields", () => {
  const source = {
    source_type: "sf_obligations",
    id: "source",
    student_id: "student-one",
    school_id: "school",
    kind: "transport",
    term: 3,
    amount: "100",
    approved_gross: "100",
    status: "approved",
    date: "2027-02-01",
  };
  const limited = phase2InvoicePreview(source, { mappings: [] }, student, [], [1, 2], "");
  expect(limited.blockers).toContain("يلزم اسم العام الدراسي من الاستحقاق الأصلي");
  expect(limited.blockers).toContain("يلزم حقل الفصل الدراسي وخيار مطابق لتقويم العام");
});
it("ambiguous or incompatible existing SALES year definitions are not silently deferred", () => {
  const source = {
    source_type: "sf_obligations",
    id: "source",
    student_id: "student-one",
    school_id: "school",
    kind: "transport",
    term: 2,
    amount: "100",
    approved_gross: "100",
    status: "approved",
    date: "2027-02-01",
  };
  const year = textField(PHASE2_ACADEMIC_YEAR_FIELD);
  for (const definitions of [[year, year], [{ ...year, config: { field_type: "NUMBER" } }]]) {
    const result = phase2InvoicePreview(
      source,
      { mappings: [] },
      student,
      [termField, ...definitions],
      [1, 2],
      "2026/2027",
    );
    expect(result.blockers).toContain("تعريف حقل العام الدراسي مكرر أو غير متوافق");
    expect(result.deferredFields).not.toContain("العام الدراسي");
  }
});
