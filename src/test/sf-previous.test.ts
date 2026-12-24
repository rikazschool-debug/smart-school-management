import { describe, expect, it } from "vitest";
import { prevGroups, prevTotals, type PrevItem } from "@/lib/student-finance/previous";

const item = (
  student_id: string,
  student: string,
  kind: "tuition" | "transport",
  remaining: number,
  credit = 0,
  guardian: string | null = "ولي أمر",
): PrevItem => ({
  carry_id: `${student_id}-${kind}`,
  student_id,
  student,
  guardian,
  school: "مدرسة",
  year: "1447/1448",
  kind,
  term: 1,
  direction: credit ? "credit" : "debit",
  obligation_id: "o",
  balance: {
    gross: remaining + credit,
    discount: 0,
    net: remaining,
    recorded: 0,
    remaining,
    credit,
  },
  payments: [],
});

describe("previous balance breakdown", () => {
  const rows = [
    item("a", "الابن الأول", "tuition", 1000),
    item("b", "الابن الثاني", "transport", 500),
  ];
  it("family of two: 1,000 tuition + 500 transport = 1,500, each child listed once with his own share", () => {
    expect(prevTotals(rows).remaining).toBe(1500);
    expect(prevGroups(rows).map((g) => [g.id, g.remaining])).toEqual([
      ["a", 1000],
      ["b", 500],
    ]);
  });
  it("after 400 is paid on the first child: 600 + 500 = 1,100 and the sibling stays 500", () => {
    const after = [item("a", "الابن الأول", "tuition", 600), rows[1]!];
    expect(prevTotals(after).remaining).toBe(1100);
    expect(prevGroups(after).find((g) => g.id === "b")?.remaining).toBe(500);
  });
  it("a credit balance is shown apart and never reduces the amount owed", () => {
    const t = prevTotals([...rows, item("a", "الابن الأول", "tuition", 0, 300)]);
    expect(t).toEqual({ remaining: 1500, credit: 300 });
  });
  it("a student without a linked guardian keeps a null guardian (shown as «غير مرتبط»)", () => {
    expect(prevGroups([item("c", "طالب", "tuition", 200, 0, null)])[0]?.guardian).toBeNull();
  });
});
