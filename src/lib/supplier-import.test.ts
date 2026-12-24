import { describe, expect, it } from "vitest";
import { fixPhone, parseSupplierSheet } from "./supplier-import";

describe("supplier import", () => {
  it("keeps the leading zero of contact numbers and codes", () => {
    const { rows } = parseSupplierSheet([
      ["ركاز"],
      ["الموردون"],
      [],
      ["رقم المورد", "اسم المورد", "الرقم الضريبي", "النشاط", "رقم التواصل ١"],
      ["007", "مورد", "300000000000003", "قرطاسية", "0501112222"],
    ]);
    expect(rows).toEqual([
      {
        code: "007",
        name: "مورد",
        vat_no: "300000000000003",
        activity: "قرطاسية",
        phone1: "0501112222",
      },
    ]);
  });
  it("restores a zero Excel dropped from a mobile number", () => {
    expect(fixPhone("551234567")).toBe("0551234567");
    expect(fixPhone("0112223333")).toBe("0112223333");
  });
  it("reports a file without the supplier name column", () => {
    expect(parseSupplierSheet([["a", "b"]]).error).toBeTruthy();
  });
  it("skips blank rows", () => {
    expect(parseSupplierSheet([["اسم المورد"], [""], ["مورد"]]).rows).toEqual([{ name: "مورد" }]);
  });
});
