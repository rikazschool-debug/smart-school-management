/** Exact-cent preview. The existing sf_collect validates the selected remaining amounts again. */
export type AllocationDue = {
  id: string;
  kind: string;
  remaining: string | number;
  carried: boolean;
};
export function cents(value: string | number): bigint {
  const text = String(value);
  if (!/^\d+(\.\d{1,2})?$/.test(text)) throw new Error("أدخل مبلغًا صحيحًا حتى منزلتين عشريتين");
  const [whole = "0", fraction = ""] = text.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
export function amountText(value: bigint) {
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}
export function distributeCollection(value: string, dues: AllocationDue[], allowCredit = false) {
  let available = cents(value);
  const rank = (due: AllocationDue) =>
    due.carried ? 0 : due.kind === "transport" ? 1 : due.kind === "tuition" ? 2 : 3;
  const unique = dues.filter(
    (due, index) => dues.findIndex((other) => other.id === due.id) === index,
  );
  const rows = unique
    .map((due, index) => ({ due, index }))
    .sort((a, b) => rank(a.due) - rank(b.due) || a.index - b.index)
    .map(({ due }) => {
      const remaining = cents(due.remaining),
        allocated = available < remaining ? available : remaining;
      available -= allocated;
      return {
        ...due,
        allocated: amountText(allocated),
        after: amountText(remaining - allocated),
      };
    });
  return {
    rows,
    excess: amountText(available),
    allocated: amountText(cents(value) - available),
    received: amountText(cents(value)),
    canConfirm: (available === 0n || allowCredit) && cents(value) > 0n,
  };
}
