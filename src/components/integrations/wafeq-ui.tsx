import { ask } from "@/components/confirm";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ChevronDown, Ellipsis, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const ExpandedWafeqContent = createContext(false);

/** Directly visible work cards: headings and actions stay clear without accordion interaction. */
export function WafeqSection({
  title,
  children,
  action,
  description,
  icon: Icon,
  count,
  collapsible = false,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  description?: string;
  icon?: LucideIcon;
  /** Primary content stays visible; only additional evidence may collapse. */
  collapsible?: boolean;
  defaultOpen?: boolean;
  count?: number;
}) {
  const inside = useContext(ExpandedWafeqContent);
  const [expanded, setExpanded] = useState(false);
  const canCollapse = collapsible && !inside;
  const heading = (
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Icon aria-hidden className="size-4" />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-sm font-bold leading-6 sm:text-base">
            {title ?? "تفاصيل القسم"}
            {count !== undefined && (
              <span className="ms-2 rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                {count}
              </span>
            )}
          </h3>
          {description && (
            <p className="mt-1 text-xs font-normal leading-5 text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </div>
      {action && <div className="flex max-w-full flex-wrap gap-2">{action}</div>}
    </div>
  );
  if (inside)
    return (
      <section className="space-y-3 rounded-lg border bg-muted/10 p-4">
        {heading}
        <div className="space-y-3">{children}</div>
      </section>
    );
  return (
    <section className="wafeq-section scroll-mt-24 overflow-hidden rounded-xl border bg-card shadow-xs">
      <div className="border-b bg-muted/30 px-4 py-3 sm:px-5">
        {canCollapse ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="flex min-h-11 w-full items-center justify-between gap-3 text-start focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="font-bold">{title ?? "تفاصيل القسم"}</span>
            <ChevronDown
              aria-hidden
              className={`size-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </button>
        ) : (
          heading
        )}
        {canCollapse && description && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
        {canCollapse && action}
      </div>
      <div hidden={canCollapse && !expanded} className="space-y-4 p-4 sm:p-5">
        <ExpandedWafeqContent.Provider value={true}>{children}</ExpandedWafeqContent.Provider>
      </div>
    </section>
  );
}

/** Smaller always-visible area for technical evidence, filters and advanced options. */
export function WafeqDetailPanel({
  title,
  children,
  className = "",
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-lg border bg-muted/10 ${className}`}>
      <h4 className="border-b bg-muted/30 px-3 py-2 text-sm font-semibold leading-6">{title}</h4>
      <div className="min-w-0 p-3">{children}</div>
    </section>
  );
}
export function WafeqActions({
  children,
  label = "الإجراءات",
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <Ellipsis className="size-4" aria-hidden />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        dir="rtl"
        align="end"
        className="grid max-h-[70dvh] w-80 max-w-[calc(100vw-2rem)] gap-2 overflow-y-auto"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
export function WafeqRecords({ children }: { children: ReactNode; label?: string }) {
  return (
    <div className="max-h-[32rem] overflow-y-auto rounded-lg border bg-muted/10 p-3">
      {children}
    </div>
  );
}

export function WafeqEditor({
  title,
  children,
  open,
  onOpenChange,
  disabled = false,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (value: boolean) => void;
  disabled?: boolean;
}) {
  const [local, setLocal] = useState(false),
    [dirty, setDirty] = useState(false);
  const visible = open ?? local;
  const change = (value: boolean) => {
    setLocal(value);
    onOpenChange?.(value);
  };
  const close = async () => {
    if (disabled) return;
    if (!dirty || (await ask("إغلاق النافذة مع الاحتفاظ بالمسودة؟"))) change(false);
  };
  return (
    <>
      {open === undefined && (
        <Button variant="outline" disabled={disabled} onClick={() => change(true)}>
          {title}
        </Button>
      )}
      <Dialog
        open={visible}
        onOpenChange={(value) => {
          if (value) change(true);
          else void close();
        }}
      >
        <DialogContent
          dir="rtl"
          className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>راجع الاختيارات قبل الحفظ؛ لا اعتماد تلقائي.</DialogDescription>
          </DialogHeader>
          <div onChange={() => setDirty(true)}>{children}</div>
          <Button variant="outline" disabled={disabled} onClick={() => void close()}>
            إغلاق
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
