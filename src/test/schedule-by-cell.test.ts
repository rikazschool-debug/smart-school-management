import { describe, expect, it } from "vitest";
import type { Row } from "@/components/crud-page";
import { byCell } from "@/lib/schedule";

const slot = (id: string, day: number, period: string): Row => ({
  id,
  day,
  period_id: period,
});

describe("schedule cell index", () => {
  it("groups slots by day and period without changing their order", () => {
    const first = slot("a", 0, "p1");
    const second = slot("b", 0, "p1");
    const other = slot("c", 1, "p1");
    const slots = [first, second, other];
    const cells = byCell(slots);
    expect(cells.get("0|p1")).toEqual([first, second]);
    expect(cells.get("1|p1")).toEqual([other]);
    expect(cells.get("0|p2")).toBeUndefined();
    expect(slots).toEqual([first, second, other]);
  });
});
