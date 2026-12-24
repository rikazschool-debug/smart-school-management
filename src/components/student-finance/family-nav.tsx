import { Link } from "@tanstack/react-router";
import { useFamilyFinance } from "./family-finance";
import { tl } from "@/i18n";

const ITEM =
  "flex min-h-8 items-center rounded-md px-3 text-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent";
const ON = " bg-sidebar-accent font-semibold text-sidebar-primary";

/** Guardian side menu under «الحسابات المالية»: family summary + every linked child by name (same sf_family rows as the page). `current`: undefined = another page, null = summary. */
export function FamilyFinanceNav({
  current,
  onPick,
}: {
  current: string | null | undefined;
  onPick: () => void;
}) {
  const q = useFamilyFinance(null);
  const kids = q.data?.children ?? [];
  return (
    <div
      className="me-6 mt-0.5 space-y-0.5 border-e border-sidebar-border pe-2"
      data-testid="family-finance-nav"
    >
      <Link
        to="/app/family-finance"
        onClick={onPick}
        className={ITEM + (current === null ? ON : "")}
      >
        {tl("ملخص الأسرة")}
      </Link>
      {kids.map((f) => {
        const id = String(f.student["id"]);
        return (
          <Link
            key={id}
            to="/app/family-finance"
            search={{ c: id }}
            onClick={onPick}
            className={ITEM + (current === id ? ON : "")}
          >
            <span className="truncate">{String(f.student["name"])}</span>
          </Link>
        );
      })}
    </div>
  );
}
