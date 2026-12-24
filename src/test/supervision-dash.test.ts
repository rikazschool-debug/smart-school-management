import { describe, expect, it } from "vitest";
import {
  detailRows,
  indValue,
  rowLink,
  statusCell,
  summaryRows,
  type Dash,
  type Indicator,
  type IndRow,
} from "@/components/supervision/dash-model";

describe("supervision dashboard model", () => {
  it("never shows zero for no data or not measured", () => {
    expect(indValue({ state: "no_data", unit: "ratio", num: 0, den: 0 })).toBe("لا توجد بيانات");
    expect(indValue({ state: "not_measured", unit: "count", num: 0, den: null })).toBe("لم يُقس");
  });
  it("a real zero with a denominator is shown as zero of N", () => {
    expect(indValue({ state: "zero", unit: "ratio", num: 0, den: 4 })).toBe("0 من 4 (0٪)");
  });
  it("ratio shows numerator, denominator and percent; hours show unit", () => {
    expect(indValue({ state: "value", unit: "ratio", num: 10, den: 11 })).toBe("10 من 11 (91٪)");
    expect(indValue({ state: "value", unit: "hours", num: 2.5, den: null })).toBe("2.50 ساعة");
  });
  it("summary export carries the same value, numerator and denominator", () => {
    const d: Dash = {
      scope: "",
      from: "",
      to: "",
      generated_at: "",
      schools: [],
      indicators: [
        {
          key: "records",
          label: "س",
          definition: "ت",
          denominator_def: "م",
          unit: "ratio",
          num: 3,
          den: 4,
          count: 4,
          state: "value",
          last_update: null,
          rows: [],
          truncated: false,
        },
      ],
    };
    expect(summaryRows(d, () => "—")[0]!.slice(0, 4)).toEqual(["س", "3 من 4 (75٪)", 3, 4]);
  });
  it("hours rows link to the program, not to a person", () => {
    expect(rowLink("pd_hours", { id: "att", program_id: "g" })).toEqual({
      tab: "pd",
      pd: "programs",
      id: "g",
    });
  });
});

describe("the measured effect shown with its status", () => {
  const ind = (key: string, rows: IndRow[]): Indicator => ({
    key,
    label: "ل",
    definition: "ت",
    denominator_def: "م",
    unit: "ratio",
    num: 1,
    den: rows.length,
    count: rows.length,
    state: "value",
    last_update: null,
    rows,
    truncated: false,
  });
  const row = (over: Partial<IndRow>): IndRow => ({
    id: "a",
    title: "خطة",
    school: "فرع",
    date: "2026-11-20",
    status: "met",
    hit: true,
    upd: null,
    ...over,
  });
  const st = (s: string) => (s === "met" ? "تحقق" : s === "not_measured" ? "لم يٌقس" : s);
  it("an effect measured at +20 points reads «تحقق (+20 نقطة)»", () => {
    expect(statusCell(ind("impact", []), row({ diff: 20 }), st)).toBe("تحقق (+20 نقطة)");
  });
  it("a negative difference keeps its own sign, and no measurement adds nothing", () => {
    expect(statusCell(ind("impact", []), row({ diff: -5 }), st)).toBe("تحقق (-5 نقطة)");
    expect(statusCell(ind("impact", []), row({ diff: null }), st)).toBe("تحقق");
    expect(statusCell(ind("impact", []), row({}), st)).toBe("تحقق");
  });
  it("only the effect indicator shows a point difference", () => {
    expect(statusCell(ind("actions", []), row({ diff: 20 }), st)).toBe("تحقق");
  });
  it("the exported table and the screen cell are the same text", () => {
    const i = ind("impact", [
      row({ diff: 20 }),
      row({ status: "not_measured", hit: false, diff: null }),
    ]);
    expect(detailRows(i, st)).toEqual([
      ["خطة", "فرع", "2026-11-20", "تحقق (+20 نقطة)", "نعم"],
      ["خطة", "فرع", "2026-11-20", "لم يٌقس", "لا"],
    ]);
  });
});
