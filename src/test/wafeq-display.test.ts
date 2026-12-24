import { describe, expect, it } from "vitest";
import { normalizeWafeqReference, wafeqNames } from "../lib/wafeq-display";

describe("Wafeq official resource names", () => {
  it("reads the real branch name.ar/name.en shape instead of the br_ identifier", () => {
    const row = {
      id: "br_EzCPeqNu7EVPLympkWD7WH",
      name: { ar: "مدارس الضاحية الاهلية", en: "Al Dhaiya Schools" },
    };
    expect(wafeqNames(row)).toEqual({
      arabic: "مدارس الضاحية الاهلية",
      english: "Al Dhaiya Schools",
      primary: "مدارس الضاحية الاهلية",
      secondary: "Al Dhaiya Schools",
    });
    expect(normalizeWafeqReference(row)).toMatchObject({
      id: row.id,
      name: row.name,
      name_ar: "مدارس الضاحية الاهلية",
      name_en: "Al Dhaiya Schools",
      display_name: "مدارس الضاحية الاهلية",
    });
  });
  it("keeps existing account Arabic and English names", () => {
    expect(
      wafeqNames({
        id: "acc_1",
        name_ar: "الخزينة",
        name_en: "Undeposited Funds",
      }),
    ).toMatchObject({ primary: "الخزينة", secondary: "Undeposited Funds" });
  });
  it.each([
    [{ id: "ba_1", name: "Petty Cash" }, "Petty Cash"],
    [{ id: "tax_1", name: "VAT on Purchases" }, "VAT on Purchases"],
    [{ id: "ct_1", full_name: "عميل فعلي" }, "عميل فعلي"],
    [{ id: "item_1", name: { ar: "رسوم دراسية", en: "Tuition" } }, "رسوم دراسية"],
    [{ id: "cc_1", name: { ar: "الفرع الرئيسي", en: "Main Branch" } }, "الفرع الرئيسي"],
  ])("uses the available official label for %j", (row, label) => {
    expect(wafeqNames(row as Record<string, unknown>).primary).toBe(label);
  });
  it("uses an English organization name when Arabic is empty", () => {
    expect(wafeqNames({ id: "org_1", name: { ar: "", en: "الراء" } }).primary).toBe("الراء");
  });
  it("does not invent a label when the provider supplies none", () => {
    expect(wafeqNames({ id: "acc_empty" }).primary).toBe("");
    expect(normalizeWafeqReference({ id: "acc_empty" })).toMatchObject({
      display_name: "",
      name_ar: "",
      name_en: "",
    });
  });
  it("never changes the external identifier used for mappings", () => {
    expect(
      normalizeWafeqReference({
        id: "br_1",
        external_id: "br_1",
        name: { ar: "فرع" },
      }),
    ).toMatchObject({ id: "br_1", external_id: "br_1" });
  });
});
