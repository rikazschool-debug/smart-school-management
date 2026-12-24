import type { LucideIcon } from "lucide-react";
import { LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PageSection<T extends string> {
  value: T;
  label: string;
  hint?: string;
  icon?: LucideIcon;
  disabled?: boolean;
}

/** Presentation only: the caller owns visibility, URL state and unsaved-change guards. */
export function PageSections<T extends string>({
  label,
  items,
  value,
  onValueChange,
  className,
}: {
  label: string;
  items: readonly PageSection<T>[];
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("page-sections", className)}>
      {items.map((item) => {
        const Icon = item.icon ?? LayoutGrid;
        return (
          <Button
            key={item.value}
            type="button"
            variant="ghost"
            aria-label={item.label}
            aria-current={value === item.value ? "page" : undefined}
            disabled={item.disabled}
            className="page-section-item"
            onClick={() => onValueChange(item.value)}
          >
            <span className="page-section-icon">
              <Icon aria-hidden="true" />
            </span>
            <span className="page-section-copy">
              <span className="page-section-label">{item.label}</span>
              {item.hint && <span className="page-section-hint">{item.hint}</span>}
            </span>
          </Button>
        );
      })}
    </nav>
  );
}
