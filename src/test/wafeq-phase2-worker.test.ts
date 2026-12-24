import { describe, expect, it } from "vitest";
import { buildSourcePreview, validateContract, type JsonRow } from "../lib/wafeq/financial";

const source: JsonRow = {
  id: "ob",
  source_type: "sf_obligations",
  school_id: "school",
  student_id: "student",
  kind: "extra:fee",
  service_key: "revenue.extra.uniform",
  amount: "250.00",
  approved_gross: "250.00",
  status: "pending",
  date: "2026-12-14",
  tax_rules_required: true,
  guardian_name: "ولي أمر تجريبي",
  guardian_national_id: "1999999990",
  synthetic: true,
};
const map = (category: string, key: string, value: JsonRow) => ({
  category,
  key,
  value,
  school_id: "school",
  approved: true,
});
const snapshot = () => ({
  school_link: { approved: true, branch_id: "branch" },
  linked_student_customer: {
    student_id: "student",
    contact_id: "student-contact",
    status: "linked",
  },
  mappings: [
    ...["D04", "D18", "D03", "D05", "D17", "D06", "D08", "D21"].map((k) =>
      map(
        "policy",
        k,
        k === "D04"
          ? { currency: "SAR" }
          : k === "D18"
            ? { period_open: true }
            : k === "D03"
              ? { invoice_type: "standard" }
              : k === "D05"
                ? { tax_amount_type: "TAX_INCLUSIVE" }
                : k === "D17"
                  ? { invoice_prefix: "INV" }
                  : {},
      ),
    ),
    map("revenue", "revenue.extra", {
      account_id: "415",
      tax_schema_version: 2,
    }),
    map("tax", "tax.extra.uniform", { tax_rate_id: "sales15" }),
  ],
});
describe("phase 2 actual worker projection", () => {
  it("combines the independent student customer, general account and type tax in a valid invoice", () => {
    const p = buildSourcePreview(source, snapshot());
    expect(p.blockers).toEqual([]);
    expect(p.payload["contact"]).toBe("student-contact");
    expect(p.payload["line_items"]).toEqual([
      expect.objectContaining({
        account: "415",
        tax_rate: "sales15",
        unit_amount: "250.00",
      }),
    ]);
    expect(validateContract("invoice", p.payload)["custom_fields"]).toEqual({
      "اسم ولي الأمر": "ولي أمر تجريبي",
      "رقم هوية ولي الأمر": "1999999990",
    });
  });
  it("does not inherit a general tax when type approval is missing", () => {
    const s = snapshot();
    s.mappings = s.mappings.filter((m) => m.category !== "tax");
    s.mappings.find((m) => m.key === "revenue.extra")!.value["tax_rate_id"] = "wrong-general";
    const p = buildSourcePreview(source, s);
    expect(p.blockers).toContain("tax_mapping_missing:tax.extra.uniform");
    expect((p.payload["line_items"] as JsonRow[])[0]).not.toHaveProperty("tax_rate");
  });
  it("reuses an existing approved per-type uniform tax without creating a second mapping", () => {
    const s = snapshot();
    s.mappings = s.mappings.filter((m) => m.category !== "tax");
    s.mappings.push(
      map("revenue", "revenue.extra.uniform", {
        account_id: "415",
        tax_rate_id: "sales15",
        tax_schema_version: 2,
      }),
    );
    expect(buildSourcePreview(source, s).blockers).toEqual([]);
  });
  it("blocks an incomplete guardian identity and simplified invoice fields", () => {
    expect(
      buildSourcePreview({ ...source, guardian_national_id: "" }, snapshot()).blockers,
    ).toContain("guardian_invoice_fields_required");
    const s = snapshot();
    s.mappings.find((m) => m.key === "D03")!.value = {
      invoice_type: "simplified",
      payment_method: "mada",
    };
    expect(buildSourcePreview(source, s).blockers).toContain(
      "guardian_separate_fields_require_standard_invoice",
    );
  });
  it("preserves sibling discount account and same type VAT in the invoice", () => {
    const s = snapshot();
    s.mappings.push(map("revenue", "discount.sibling", { account_id: "approved-discount" }));
    const p = buildSourcePreview(
      {
        ...source,
        amount: "225.00",
        discounts: [{ discount_id: "sibling", amount: "25.00" }],
      },
      s,
    );
    expect(p.blockers).toEqual([]);
    expect(p.payload).toMatchObject({
      discount_account: "approved-discount",
      discount_amount: "25.00",
      discount_tax_rate: "sales15",
    });
    expect(
      buildSourcePreview(
        {
          ...source,
          amount: "225.00",
          discounts: [{ discount_id: "sibling", amount: "25.00" }],
        },
        snapshot(),
      ).blockers,
    ).toContain("discount_mapping_required");
  });
  it("keeps a carried obligation out of invoice creation", () => {
    const s = snapshot();
    s.mappings.push(map("receivable", "receivable.opening", { account_id: "112" }));
    const p = buildSourcePreview({ ...source, opening_balance: true }, s);
    expect(p.kind).toBeNull();
    expect(p.operation).toBe("opening.review");
    expect(p.payload).toMatchObject({
      account: "112",
      no_new_revenue: true,
      no_new_tax: true,
    });
  });
  it("never substitutes today for an obligation without a due date", () => {
    const p = buildSourcePreview({ ...source, date: null }, snapshot());
    expect(p.blockers).toContain("source_due_date_required");
    expect(p.payload["invoice_date"]).toBeNull();
    expect(p.payload["invoice_due_date"]).toBeNull();
  });
  it("uses the recorded outlet account for approved bank transfers but never skips approval", () => {
    const s = {
      ...snapshot(),
      collection_outlet: {
        id: "outlet",
        school_id: "school",
        active: true,
        account_valid: true,
        account_id: "approved-bank",
      },
    };
    const c = {
      id: "c",
      source_type: "sf_collections",
      school_id: "school",
      student_id: "student",
      amount: "100.00",
      method: "bank",
      status: "pending_accounting",
      date: "2026-12-14",
      outlet_id: "outlet",
      allocations: [{ school_id: "school", wafeq_id: "original-invoice", amount: "100.00" }],
    };
    expect(buildSourcePreview(c, s).blockers).toContain("accountant_approval_required");
    const p = buildSourcePreview({ ...c, transfer_approved: true }, s);
    expect(p.blockers).toEqual([]);
    expect(validateContract("payment", p.payload)["paid_through_account"]).toBe("approved-bank");
  });
  it("refuses an inactive or wrong-school outlet", () => {
    const s = {
      ...snapshot(),
      collection_outlet: {
        id: "outlet",
        school_id: "another",
        active: true,
        account_valid: true,
        account_id: "bank",
      },
    };
    expect(
      buildSourcePreview(
        {
          source_type: "sf_collections",
          school_id: "school",
          amount: "100.00",
          method: "mada",
          status: "pending_accounting",
          outlet_id: "outlet",
          allocations: [],
        },
        s,
      ).blockers,
    ).toContain("collection_outlet_not_ready");
  });
});
