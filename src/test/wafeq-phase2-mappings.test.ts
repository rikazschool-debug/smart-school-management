import { describe, expect, it } from "vitest";
import { MAPPING_FIELDS } from "../lib/wafeq-model";
import {
  compatibleMappingOptions,
  mappingCategory,
  mappingFields,
  mappingValues,
  mappingKindOf,
  mappingSourceLabel,
} from "../lib/wafeq-setup";

const account = (id: string, accountType: string) => ({
  external_id: id,
  payload: {
    account_type: accountType,
    classification: "ASSET",
    is_posting: true,
  },
});

describe("phase 2 mapping fields", () => {
  it("general extra revenue saves the account without carrying a generic tax", () => {
    expect(mappingFields("revenue", "revenue.extra").map((field) => field.key)).toEqual([
      "account_id",
      "item_id",
    ]);
    expect(
      mappingValues("revenue", "revenue.extra", {
        account_id: "415",
        tax_rate_id: "wrong-generic-tax",
        general_exemption_reason: "old",
      }),
    ).toEqual({ account_id: "415" });
    expect(mappingFields("revenue", "revenue.extra.uniform").map((field) => field.key)).toContain(
      "tax_rate_id",
    );
    expect(mappingValues("tax", "tax.extra.uniform", { tax_rate_id: "type-tax" })).toEqual({
      tax_rate_id: "type-tax",
    });
  });
  it("uses the existing revenue mapping for the general extra-fee fallback", () => {
    expect(mappingSourceLabel({ category: "revenue", key: "revenue.extra" })).toBe(
      "الرسوم الإضافية — التعيين العام",
    );
    expect(mappingCategory("revenue")).toBe("revenue");
  });

  it("stores opening receivables in their own category and accepts only accounts-receivable references", () => {
    expect(mappingCategory("receivable")).toBe("receivable");
    expect(mappingKindOf({ category: "receivable", key: "receivable.opening" })).toBe("receivable");
    expect(mappingSourceLabel({ category: "receivable", key: "receivable.opening" })).toBe(
      "ذمم الأرصدة الافتتاحية",
    );
    const options = compatibleMappingOptions(MAPPING_FIELDS.receivable[0]!, [
      account("112", "ACCOUNTS_RECEIVABLE"),
      account("116", "OTHER_CURRENT_ASSETS"),
    ]);
    expect(options.map((row) => row["external_id"])).toEqual(["112"]);
  });

  it("keeps POS commission purchase tax in the existing expense mapping editor", () => {
    expect(
      mappingSourceLabel({
        category: "expense",
        key: "expense.pos_commission",
      }),
    ).toBe("عمولة نقاط البيع وضريبة مشترياتها");
    expect(MAPPING_FIELDS.expense.find((field) => field.key === "tax_rate_id")?.taxTypes).toContain(
      "PURCHASES",
    );
  });
});
