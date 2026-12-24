import { num, type Balance } from "@/lib/student-finance/labels";

/** One carried item as returned by sf_previous_detail / sf_family_previous (balances are the server's). */
export type PrevItem = {
  carry_id: string;
  student_id: string;
  student: string;
  guardian: string | null;
  school: string;
  year: string;
  kind: "tuition" | "transport";
  term: number;
  direction: string;
  obligation_id: string;
  balance: Balance;
  payments: {
    collection_id: string;
    paid_at: string;
    amount: number;
    method: string;
    status: string;
    receipt: Record<string, unknown> | null;
  }[];
};
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Sum of server balances of the shown items; a credit is kept apart and never reduces what is owed. */
export function prevTotals(items: PrevItem[]) {
  return {
    remaining: r2(items.reduce((s, i) => s + num(i.balance.remaining), 0)),
    credit: r2(items.reduce((s, i) => s + num(i.balance.credit), 0)),
  };
}

/** Split by student: each student once, with the share of the total and the linked guardian (null = not linked). Largest debt first. */
export function prevGroups(items: PrevItem[]) {
  const by = new Map<
    string,
    {
      id: string;
      name: string;
      guardian: string | null;
      remaining: number;
      credit: number;
      count: number;
    }
  >();
  for (const i of items) {
    const g = by.get(i.student_id) ?? {
      id: i.student_id,
      name: i.student,
      guardian: i.guardian,
      remaining: 0,
      credit: 0,
      count: 0,
    };
    g.remaining = r2(g.remaining + num(i.balance.remaining));
    g.credit = r2(g.credit + num(i.balance.credit));
    g.count += 1;
    by.set(i.student_id, g);
  }
  return [...by.values()].sort(
    (a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name, "ar"),
  );
}
