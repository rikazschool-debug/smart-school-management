import { Link } from "@tanstack/react-router";
import { financePanel, WAFEQ_SIDEBAR_GROUPS, wafeqSidebarSearch } from "./wafeq-workspace-state";

/** Every accounting panel lives in the application's main sidebar; the page keeps no duplicate navigation. */
export function WafeqSidebarSections({
  current,
  onPick,
  itemCls,
}: {
  current?: string | undefined;
  onPick: () => void;
  itemCls: string;
}) {
  const active = financePanel(current);
  return (
    <nav
      aria-label="أقسام التكامل المحاسبي"
      className="ms-3 mt-1 space-y-2 border-s border-sidebar-border ps-2"
    >
      {WAFEQ_SIDEBAR_GROUPS.map((group) => (
        <div key={group.heading || group.items[0].value} className="space-y-0.5">
          {group.heading && (
            <h3 className="px-3 pb-1 pt-2 text-[11px] font-bold leading-5 text-muted-foreground">
              {group.heading}
            </h3>
          )}
          {group.items.map((item) => (
            <Link
              key={item.value}
              to="/app/finance"
              search={
                ((previous: Record<string, unknown>) =>
                  wafeqSidebarSearch(previous, item.value)) as never
              }
              onClick={onPick}
              aria-current={active === item.value ? "page" : undefined}
              data-status={active === item.value ? "active" : undefined}
              className={`${itemCls} whitespace-normal leading-5${active === item.value ? " bg-sidebar-accent font-semibold text-sidebar-primary" : ""}`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
