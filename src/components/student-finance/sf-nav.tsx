import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { t as tx, useT } from "@/i18n";
import { SF_GROUPS, SF_OWNER_VIEWS, type SfView } from "./finance-shell";
import { WafeqSidebarSections } from "@/components/integrations/wafeq-sidebar";

/** «حسابات الطلاب» side menu: accordion groups (opening one closes the other), items listed directly under their group. */
export function SfNav({
  current,
  onPick,
  itemCls,
  owner = true,
  wafeq = false,
  studentFinance = true,
  wafeqPanel,
}: {
  current: SfView | null;
  onPick: () => void;
  itemCls: string;
  owner?: boolean;
  wafeq?: boolean;
  studentFinance?: boolean;
  wafeqPanel?: string;
}) {
  const tx = useT();
  const here =
    SF_GROUPS.find((g) => g.items.some((i) => i[0] === (current === "bulk" ? "pending" : current)))
      ?.label ?? SF_GROUPS[0].label;
  const [open, setOpen] = useState<string | null>(here);
  useEffect(() => setOpen(here), [here]);
  return (
    <div className="space-y-0.5">
      {SF_GROUPS.map((g0) => ({
        ...g0,
        items: g0.items.filter((i) =>
          i[0] === "wafeq" ? wafeq : studentFinance && (owner || !SF_OWNER_VIEWS.includes(i[0])),
        ),
      }))
        .filter((g) => g.items.length > 0)
        .map((g) => {
          const on = open === g.label;
          return (
            <div key={g.label}>
              <button
                type="button"
                aria-expanded={on}
                onClick={() => setOpen(on ? null : g.label)}
                className="flex min-h-10 w-full items-center justify-between rounded-md px-3 text-sm font-semibold text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
              >
                {tx(g.label)}
                <ChevronDown
                  className={"size-4 opacity-60 transition-transform " + (on ? "rotate-180" : "")}
                />
              </button>
              {on && (
                <div className="ms-3 space-y-0.5 border-s border-sidebar-border ps-2">
                  {g.items.map(([t, label]) => (
                    <div key={t}>
                      <Link
                        to="/app/finance"
                        search={
                          ((p: Record<string, unknown>) => ({
                            ...Object.fromEntries(
                              Object.entries(p).filter(
                                ([k]) =>
                                  k.startsWith("wf_") || k.startsWith("ch_") || k === "dues_tab",
                              ),
                            ),
                            ...(typeof p["y"] === "string" ? { y: p["y"] } : {}),
                            ...(typeof p["b"] === "string" ? { b: p["b"] } : {}),
                            v: t,
                          })) as never
                        }
                        onClick={onPick}
                        className={
                          itemCls +
                          (current === t || (current === "bulk" && t === "pending")
                            ? " bg-sidebar-accent font-semibold text-sidebar-primary"
                            : "")
                        }
                      >
                        {tx(label)}
                      </Link>
                      {t === "wafeq" && (
                        <WafeqSidebarSections
                          current={current === "wafeq" ? wafeqPanel : undefined}
                          onPick={onPick}
                          itemCls={itemCls}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}
