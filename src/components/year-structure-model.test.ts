import { describe, expect, it } from "vitest";
import { orderedStructure } from "./year-structure-model";
describe("school/year structure", () => {
  it("orders stages and grades academically, not by insertion", () => {
    const result = orderedStructure({
      stages: [
        { id: "secondary", name: "الثانوية", sort_order: 3 },
        { id: "primary", name: "الابتدائية", sort_order: 1 },
      ],
      grades: [
        { id: "second", name: "ثاني", stage_id: "primary", sort_order: 2 },
        { id: "first", name: "أول", stage_id: "primary", sort_order: 1 },
        {
          id: "senior",
          name: "أول ثانوي",
          stage_id: "secondary",
          sort_order: 1,
        },
      ],
    });
    expect(result.stages.map((s) => s.id)).toEqual(["primary", "secondary"]);
    expect(result.grades.map((g) => g.id)).toEqual(["first", "second", "senior"]);
  });
  it("does not invent rows for an unconfigured school/year", () => {
    expect(orderedStructure({ stages: [], grades: [] })).toEqual({
      stages: [],
      grades: [],
    });
  });
  it("does not expose grades without a configured stage", () => {
    expect(
      orderedStructure({
        stages: [],
        grades: [{ id: "outside", name: "أول", stage_id: "other", sort_order: 1 }],
      }).grades,
    ).toEqual([]);
  });
});
