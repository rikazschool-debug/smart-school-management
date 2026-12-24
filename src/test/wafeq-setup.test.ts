import { describe, expect, it } from "vitest";
import { MAPPING_FIELDS } from "../lib/wafeq-model";
import {
  compatibleMappingOptions,
  mappingSourceLabel,
  mappingState,
  paymentAccountOptions,
} from "../lib/wafeq-setup";
import { normalizeWafeqReference, wafeqNames, wafeqTaxRate } from "../lib/wafeq-display";

const revenue = {
  external_id: "acc_4jk9zHBwUHGyipVVqo6jDm",
  name_ar: "رسوم أخرى",
  name_en: "Other Charges",
  classification: "REVENUE",
  is_posting: true,
  is_payment_enabled: false,
};
const expense = {
  external_id: "acc_7g8EDPVYAuBKdbfpcDxmZR",
  name_ar: "الرسوم الإضافية البنكية والمصاريف",
  name_en: "Bank Fees and Charges",
  classification: "EXPENSE",
  is_posting: true,
  is_payment_enabled: false,
};
const payment = {
  external_id: "acc_3WEesyrEj4VMykpkhJJLNt",
  name_ar: "حقوق ملكية المالك",
  classification: "EQUITY",
  is_posting: true,
  is_payment_enabled: true,
};

describe("actual Wafeq accounting compatibility", () => {
  it("offers only posting revenue accounts for fees", () => {
    const options = compatibleMappingOptions(MAPPING_FIELDS.revenue[0]!, [
      revenue,
      expense,
      payment,
    ]);
    expect(options.map((row) => row["external_id"])).toEqual([revenue.external_id]);
  });
  it("offers only posting expense accounts for expenses", () => {
    expect(
      compatibleMappingOptions(MAPPING_FIELDS.expense[0]!, [revenue, expense, payment]).map(
        (row) => row["external_id"],
      ),
    ).toEqual([expense.external_id]);
  });
  it("uses the provider payment-enabled marker instead of account classification", () => {
    expect(
      paymentAccountOptions([revenue, expense, payment]).map((row) => row["external_id"]),
    ).toEqual([payment.external_id]);
  });
  it("offers only the documented zero-rated domestic rate for citizen education", () => {
    const standard = {
      id: "tax-standard",
      name: "VAT on Sales",
      tax_type: "SALES",
      rate: 0.15,
    };
    const exempt = {
      id: "tax-exempt",
      name: "Exempt",
      tax_type: "SALES",
      rate: 0,
    };
    const education = {
      id: "tax-education",
      name: "Zero-Rated Domestic Sales",
      tax_type: "SALES",
      rate: 0,
    };
    expect(
      compatibleMappingOptions(MAPPING_FIELDS.revenue[3]!, [standard, exempt, education]).map(
        (row) => row["id"],
      ),
    ).toEqual(["tax-education"]);
  });
  it("filters sales and purchase taxes by the real provider tax type", () => {
    const sales = {
      id: "tax_Ykun2b5GEeMZFZTMpvBQ32",
      tax_type: "SALES",
      rate: 0.15,
    };
    const purchases = {
      id: "tax_MCZu3JqobqLpWJ3NCXYuv9",
      tax_type: "PURCHASES",
      rate: 0.15,
    };
    expect(compatibleMappingOptions(MAPPING_FIELDS.revenue[2]!, [sales, purchases])).toEqual([
      sales,
    ]);
    expect(compatibleMappingOptions(MAPPING_FIELDS.expense[1]!, [sales, purchases])).toEqual([
      purchases,
    ]);
  });
});

describe("actual Wafeq tax presentation", () => {
  it("translates VAT on Sales, preserves its official identity and formats 0.15 as 15%", () => {
    const original = {
      id: "tax_Ykun2b5GEeMZFZTMpvBQ32",
      name: "VAT on Sales",
      friendly_name: "15% - VAT on Sales",
      rate: 0.15,
      tax_type: "SALES",
    };
    const normalized = normalizeWafeqReference(original);
    expect(normalized.id).toBe(original.id);
    expect(normalized.name).toBe("VAT on Sales");
    expect(normalized.name_ar).toBe("ضريبة القيمة المضافة على المبيعات");
    expect(wafeqNames(normalized)).toMatchObject({
      primary: "ضريبة القيمة المضافة على المبيعات",
      secondary: "VAT on Sales",
    });
    expect(wafeqTaxRate(normalized)).toBe("15%");
  });
  it("keeps the original English tax name visible beside the Arabic label", () => {
    expect(
      wafeqNames(
        normalizeWafeqReference({
          id: "tax_3r9yeGCNsiQ9ZMu6NNvmdS",
          name: "Out of Scope",
          rate: 0,
          tax_type: "OUT_OF_SCOPE",
        }),
      ).secondary,
    ).toBe("Out of Scope");
  });
});

describe("mapping lifecycle display", () => {
  it("distinguishes approved, temporarily disabled and permanently cancelled rows", () => {
    expect(mappingState({ approved: true }).key).toBe("approved");
    expect(mappingState({ approved: true, disabled_at: "2026-12-14" }).key).toBe("disabled");
    expect(mappingState({ approved: true, cancelled_at: "2026-12-14" }).key).toBe("cancelled");
  });
  it("never falls back to exposing an internal source UUID", () => {
    expect(
      mappingSourceLabel({
        key: "customer.81ad74c5-84e1-4447-9a59-fb8d1fbde018",
      }),
    ).toBe("مصدر سابق محفوظ");
    expect(mappingSourceLabel({ key: "payment.cash" })).toBe("نقدي");
  });
});
