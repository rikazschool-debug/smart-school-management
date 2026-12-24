import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { norm } from "@/lib/hr-fields";
import { useT } from "@/i18n";

/** One direct-manager candidate. v: "e:<employee>" · "o:<owner account>" · "b:<row in this batch>". */
export type MgrOpt = {
  v: string;
  name: string;
  role: string;
  branch: string;
  no: string;
  emp?: string | undefined;
  batch?: number | undefined;
};

/** Searchable direct-manager choice for one import row. "hr" = HR default (no named manager). */
export function ManagerPick({
  row,
  value,
  opts,
  onChange,
}: {
  row: number;
  value: string | undefined;
  opts: MgrOpt[];
  onChange: (v: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false),
    [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) {
        setOpen(false);
        setQ("");
      }
    };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  const cur = opts.find((o) => o.v === value);
  const list = useMemo(() => {
    const n = norm(q);
    return (
      n
        ? opts.filter(
            (o) => norm(o.name).includes(n) || norm(o.no).includes(n) || norm(o.role).includes(n),
          )
        : opts
    ).slice(0, 60);
  }, [opts, q]);
  const label = (o: MgrOpt) => `${o.name}${o.role ? ` — ${o.role}` : ""}`;
  return (
    <div ref={box} className={"relative w-56" + (open ? " z-40" : "")}>
      <button
        type="button"
        aria-label={t("hr.mgr.ariaDirect", { row })}
        aria-expanded={open}
        onClick={() => setOpen((x) => !x)}
        className="flex w-full items-center gap-1 rounded-md border bg-background px-2 py-1 text-start"
      >
        <span className="flex-1 truncate">
          {value === "hr" ? t("hr.mgr.hrDefault") : cur ? label(cur) : t("hr.mgr.pick")}
        </span>
        {cur?.batch != null && (
          <span className="rounded bg-primary/10 px-1 text-[10px] text-primary">
            {t("hr.mgr.inBatch")}
          </span>
        )}
        <ChevronDown className="size-3 shrink-0" />
      </button>
      {open && (
        <>
          <div className="absolute z-20 mt-1 w-72 rounded-md border bg-popover p-1 shadow-lg">
            <div className="flex items-center gap-1 border-b px-1 pb-1">
              <Search className="size-3 text-muted-foreground" />
              <input
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setOpen(false);
                    setQ("");
                  }
                }}
                aria-label={t("hr.mgr.ariaSearch", { row })}
                placeholder={t("hr.mgr.searchPh")}
                className="w-full bg-transparent py-1 text-sm outline-none"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <ul
              role="listbox"
              aria-label={t("hr.mgr.ariaResults", { row })}
              className="max-h-60 overflow-auto py-1"
            >
              <li
                role="option"
                aria-selected={value === "hr"}
                className="cursor-pointer rounded px-2 py-1 hover:bg-accent"
                onClick={() => {
                  onChange("hr");
                  setOpen(false);
                }}
              >
                {t("hr.mgr.hrDefault")}
              </li>
              {list.map((o) => (
                <li
                  key={o.v}
                  role="option"
                  aria-selected={o.v === value}
                  className={
                    "cursor-pointer rounded px-2 py-1 hover:bg-accent " +
                    (o.v === value ? "bg-accent" : "")
                  }
                  onClick={() => {
                    onChange(o.v);
                    setOpen(false);
                    setQ("");
                  }}
                >
                  <span className="block font-medium">
                    {label(o)}
                    {o.batch != null && (
                      <span className="ms-1 rounded bg-primary/10 px-1 text-[10px] text-primary">
                        {t("hr.mgr.inBatch")}
                      </span>
                    )}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    {[
                      o.branch,
                      o.no && t("hr.mgr.no", { no: o.no }),
                      o.batch != null && t("hr.mgr.row", { batch: o.batch }),
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </span>
                </li>
              ))}
              {!list.length && (
                <li className="px-2 py-1 text-muted-foreground">{t("hr.c.noResults")}</li>
              )}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
