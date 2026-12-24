import { useState } from "react";
import { t as tx, useT } from "@/i18n";

/** Multi-row selection for finance tables: exports use the selected rows when any are ticked, otherwise all shown rows. */
export function useRowSelect(count: number) {
  const tx = useT();
  const [sel, setSel] = useState<Set<number>>(new Set());
  const valid = [...sel].filter((i) => i < count);
  const all = count > 0 && valid.length === count;
  const toggle = (i: number) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  const toggleAll = () =>
    setSel(all ? new Set() : new Set(Array.from({ length: count }, (_, i) => i)));
  const pick = <T,>(rows: T[]) => (valid.length ? rows.filter((_, i) => sel.has(i)) : rows);
  const head = (
    <input type="checkbox" aria-label={tx("sf.043")} checked={all} onChange={toggleAll} />
  );
  const cell = (i: number) => (
    <input
      type="checkbox"
      aria-label={tx("sf.527")}
      checked={sel.has(i)}
      onChange={() => toggle(i)}
      onClick={(e) => e.stopPropagation()}
    />
  );
  const note = valid.length ? (
    <span className="text-xs font-semibold text-primary">
      {tx("sf.m10", { p0: valid.length })}{" "}
      <button type="button" className="underline" onClick={() => setSel(new Set())}>
        {tx("sf.528")}
      </button>
    </span>
  ) : null;
  return { pick, head, cell, note, reset: () => setSel(new Set()) };
}
