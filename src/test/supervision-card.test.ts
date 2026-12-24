import { describe, expect, it } from "vitest";
import {
  indicatorTotal,
  missingFields,
  type SvField,
  type SvSpec,
} from "@/components/supervision/model";
import { isSupportSection, supportHasData } from "@/components/supervision/support-details";

const ev: SvField = {
  key: "ev",
  label: "التقويم",
  type: "indicators",
  required: true,
  total: true,
  levels: ["5", "4", "3", "2", "1"],
  items: [
    { code: "a", label: "أ", weight: 2 },
    { code: "b", label: "ب" },
    { code: "c", label: "ج" },
  ],
};
const spec: SvSpec = {
  sections: [
    {
      title: "س",
      fields: [
        ev,
        {
          key: "ch",
          label: "الغرض",
          type: "checks",
          required: true,
          options: ["x"],
          other: true,
        },
        {
          key: "pp",
          label: "المشاركات",
          type: "participation",
          required: true,
          rows: 2,
          cols: 2,
        },
        { key: "sg", label: "المعلم", type: "signature", required: true },
        {
          key: "tb",
          label: "جدول",
          type: "table",
          required: true,
          columns: ["ع"],
        },
      ],
    },
  ],
};

describe("visit card: 1–5 ratings with weights", () => {
  it("support section opens on saved values but private notes do not count in the teacher copy", () => {
    const section = {
      title: "الدعم",
      fields: [
        { key: "teacher_request", label: "طلب", type: "textarea" as const },
        { key: "pre_meeting", label: "لقاء", type: "select" as const },
        {
          key: "sup_notes",
          label: "داخلي",
          type: "textarea" as const,
          private: true,
        },
      ],
    };
    expect(isSupportSection(section)).toBe(true);
    expect(supportHasData(section, { teacher_request: " " })).toBe(false);
    expect(supportHasData(section, { teacher_request: "إدارة الصف" })).toBe(true);
    expect(supportHasData(section, { sup_notes: "ملاحظة داخلية" }, true)).toBe(false);
    expect(supportHasData(section, { sup_notes: "ملاحظة داخلية" })).toBe(true);
  });
  it("weighted total skips «لم يُلاحظ» and unrated items", () => {
    expect(
      indicatorTotal(ev, {
        a: { level: "4" },
        b: { level: "3" },
        c: { state: "nl" },
      }),
    ).toEqual({ got: 11, max: 15, rated: 2 });
  });
  it("professional evaluation sums direct points against the 100-point reference", () => {
    const items = Array.from({ length: 18 }, (_, i) => ({
      code: `p${i + 1}`,
      label: `م${i + 1}`,
      weight: i === 14 ? 15 : 5,
    }));
    const field: SvField = {
      key: "professional",
      label: "التقييم المهني",
      type: "indicators",
      total: true,
      score_mode: "points",
      levels: ["0"],
      items,
    };
    const values = Object.fromEntries(
      items.map((it, i) => [it.code, { level: String(i === 14 ? 12 : 4) }]),
    );
    expect(indicatorTotal(field, values)).toEqual({
      got: 80,
      max: 100,
      rated: 18,
    });
    expect(indicatorTotal(field, { p1: { level: "5" }, p15: { level: "15" } })).toEqual({
      got: 20,
      max: 20,
      rated: 2,
    });
  });
  it("required new field types are missing until filled", () => {
    expect(missingFields(spec, {})).toEqual([
      "التقويم: أ",
      "التقويم: ب",
      "التقويم: ج",
      "الغرض",
      "المشاركات",
      "المعلم",
      "جدول",
    ]);
    const full = {
      ev: { a: { level: "5" }, b: { level: "1" }, c: { state: "nl" } },
      ch: { picked: [], other: "زيارة" },
      pp: { cells: [0, 2, 0, 0] },
      sg: { name: "س" },
      tb: [{ c0: "1" }],
    };
    expect(missingFields(spec, full)).toEqual([]);
    expect(
      missingFields(spec, {
        ...full,
        pp: { cells: [0, 0, 0, 0] },
        sg: { name: " " },
      }),
    ).toEqual(["المشاركات", "المعلم"]);
  });
});
