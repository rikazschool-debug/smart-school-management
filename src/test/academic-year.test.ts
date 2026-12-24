import { describe, expect, it } from "vitest";
import {
  academicYearOptions,
  formatAcademicYear,
  selectedAcademicYearId,
} from "@/lib/academic-year";

describe("academic year format", () => {
  it("unifies the stored variants of the same year", () => {
    expect(formatAcademicYear("1448")).toBe("2026/2027 م");
    expect(formatAcademicYear("1448 هـ")).toBe("2026/2027 م");
    expect(formatAcademicYear("العام الدراسي 1448/1449")).toBe("2026/2027 م");
    expect(formatAcademicYear("2026-2027")).toBe("2026/2027 م");
  });
  it("defaults to the current year, then offers the following years", () => {
    expect(academicYearOptions("1448")).toEqual(["2026/2027 م", "2027/2028 م", "2028/2029 م"]);
  });
  it("keeps a name without a year as is", () => {
    expect(formatAcademicYear("غير محدد")).toBe("غير محدد");
  });
});

describe("assignment year selection", () => {
  const preparing = { id: "preparing-year", is_current: false };
  const current = { id: "current-year", is_current: true };
  it("does not display a preparing year as selected while validation holds an empty value", () => {
    expect(selectedAcademicYearId([preparing])).toBe("");
  });
  it("accepts an explicit preparing year without approving or changing it", () => {
    expect(selectedAcademicYearId([preparing, current], preparing.id)).toBe(preparing.id);
    expect(preparing.is_current).toBe(false);
  });
  it("defaults to the actual current year", () => {
    expect(selectedAcademicYearId([preparing, current])).toBe(current.id);
  });
  it("drops a selection absent from the new school list", () => {
    expect(selectedAcademicYearId([preparing], "other-school-year")).toBe("");
    expect(selectedAcademicYearId([current], "other-school-year")).toBe(current.id);
    expect(selectedAcademicYearId([], current.id)).toBe("");
  });
});
