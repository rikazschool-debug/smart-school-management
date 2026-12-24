import { describe, expect, it } from "vitest";
import { gradesForStage, moveImage, primaryKey, type DraftImage } from "@/components/uniform/model";

describe("school uniform draft behavior", () => {
  it("shows only grades belonging to the selected stage", () => {
    const grades = [
      { id: "g1", stage_id: "s1" },
      { id: "g2", stage_id: "s2" },
      { id: "g3", stage_id: "s1" },
    ];
    expect(gradesForStage(grades, "s1").map((grade) => grade.id)).toEqual(["g1", "g3"]);
    expect(gradesForStage(grades, "s2").map((grade) => grade.id)).toEqual(["g2"]);
  });
  it("reorders images without losing either image", () => {
    const items: DraftImage[] = [
      { key: "front", name: "front.png" },
      { key: "back", name: "back.png" },
    ];
    expect(moveImage(items, "back", -1).map((image) => image.key)).toEqual(["back", "front"]);
    expect(moveImage(items, "front", -1)).toEqual(items);
  });
  it("keeps a valid primary image or falls back to the first remaining image", () => {
    const items: DraftImage[] = [
      { key: "front", name: "front.png" },
      { key: "back", name: "back.png" },
    ];
    expect(primaryKey(items, "back")).toBe("back");
    expect(primaryKey(items, "deleted")).toBe("front");
    expect(primaryKey([], "deleted")).toBeNull();
  });
});
