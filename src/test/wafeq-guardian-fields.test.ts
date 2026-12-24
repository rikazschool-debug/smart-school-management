import { beforeEach, expect, it, vi } from "vitest";
const read = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock("@/lib/wafeq-phase2.server", () => ({ phase2Read: read }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from },
}));
import { applyInvoiceGuardianFields } from "@/lib/wafeq-guardian-fields.server";
const definitions = ["اسم ولي الأمر", "رقم هوية ولي الأمر"].map((name_ar, i) => ({
  id: `cf_sales${i}`,
  name_ar,
  is_active: true,
  apply_to: ["SALES"],
  config: { field_type: "TEXT" },
}));
beforeEach(() => {
  read.mockReset();
  read.mockResolvedValue(definitions);
  from.mockReset();
});
function preview() {
  return {
    operation: "invoice.create",
    source: { student_id: "student" },
    payload: {
      custom_fields: {
        "اسم ولي الأمر": "Guardian",
        "رقم هوية ولي الأمر": "SyntheticID",
        cf_other: "retain",
      },
    },
    blockers: [] as string[],
  };
}
it("worker invoices use actual SALES IDs and preserve unrelated fields", async () => {
  const p = preview();
  await applyInvoiceGuardianFields("owner", "org", "connection", p);
  expect(p.payload.custom_fields).toEqual({
    cf_sales0: "Guardian",
    cf_sales1: "SyntheticID",
    cf_other: "retain",
  });
  expect(p.blockers).toEqual([]);
  expect(read).toHaveBeenCalledWith(
    "owner",
    "org",
    "connection",
    "custom-fields",
    "customers",
    {},
    undefined,
    { student: "student", action: "preview" },
  );
});
it("missing or unverified definitions block instead of sending labels Wafeq will drop", async () => {
  read.mockResolvedValue([]);
  const p = preview();
  await applyInvoiceGuardianFields("owner", "org", "connection", p);
  expect(p.blockers).toEqual(["guardian_sales_fields_unverified"]);
  expect(p.payload.custom_fields["اسم ولي الأمر"]).toBe("Guardian");
});
it("reference read failures also fail closed", async () => {
  read.mockRejectedValue(Error("offline"));
  const p = preview();
  await applyInvoiceGuardianFields("owner", "org", "connection", p);
  expect(p.blockers).toEqual(["guardian_sales_fields_unverified"]);
});
it("a payment never reads or changes invoice custom fields", async () => {
  const p = { ...preview(), operation: "payment.create" };
  await applyInvoiceGuardianFields("owner", "org", "connection", p);
  expect(read).not.toHaveBeenCalled();
  expect(p.payload.custom_fields["اسم ولي الأمر"]).toBe("Guardian");
});
it("the ordinary worker resolves original school/year/calendar and fills document and line fields", async () => {
  read.mockResolvedValue([
    ...definitions,
    {
      id: "cf_year",
      name_ar: "العام الدراسي",
      apply_to: ["SALES"],
      is_active: true,
      is_line_item_field: true,
      config: { field_type: "TEXT" },
    },
    {
      id: "cf_term",
      name_ar: "الفصل الدراسي",
      apply_to: ["SALES"],
      is_active: true,
      config: {
        field_type: "SELECT",
        metadata: { choices: [{ label: "الثاني", value: "second" }] },
      },
    },
  ]);
  const calls: unknown[][] = [];
  from.mockImplementation((table: string) => {
    const q = {
      select: () => q,
      eq: (...a: unknown[]) => {
        calls.push([table, ...a]);
        return q;
      },
      single: async () => ({ data: { name: "2027/2028" }, error: null }),
      order: (key: string) =>
        key === "name"
          ? Promise.resolve({
              data: [{ available: true }, { available: true }],
              error: null,
            })
          : q,
    };
    return q;
  });
  const p = {
    ...preview(),
    source: {
      student_id: "student",
      school_id: "school-original",
      year_id: "year-original",
      term: 2,
    },
    payload: {
      ...preview().payload,
      line_items: [{ description: "Tuition", quantity: 1, unit_amount: "1000" }],
    },
  };
  await applyInvoiceGuardianFields("owner", "org", "connection", p);
  expect(p.blockers).toEqual([]);
  expect(p.payload.custom_fields).toEqual({
    cf_sales0: "Guardian",
    cf_sales1: "SyntheticID",
    cf_other: "retain",
    cf_term: "second",
  });
  expect(p.payload.line_items).toEqual([
    expect.objectContaining({ custom_fields: { cf_year: "2027/2028" } }),
  ]);
  expect(calls).toContainEqual(["academic_years", "id", "year-original"]);
  expect(calls).toContainEqual(["terms", "school_id", "school-original"]);
});
