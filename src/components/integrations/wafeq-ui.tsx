import { ask } from "@/components/confirm";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ChevronDown, Ellipsis, Layers, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const ExpandedWafeqContent = createContext(false);

/** Content remains mounted when collapsed so drafts and existing readers retain their state. */
export function WafeqSection({
  title,
  children,
  action,
  description,
  icon: Icon = Layers,
  defaultOpen = false,
  count,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  description?: string;
  icon?: LucideIcon;
  defaultOpen?: boolean;
  count?: number;
}) {
  const inside = useContext(ExpandedWafeqContent);
  if (inside) return <section className="space-y-3 rounded-xl border bg-card p-4"><h3 className="font-semibold">{title ?? "تفاصيل القسم"}</h3>{description && <p className="text-xs text-muted-foreground">{description}</p>}{action}{children}</section>;
  return (
    <details open={defaultOpen || undefined} className="wafeq-section group/wafeq overflow-hidden rounded-2xl border bg-card shadow-sm">
      <summary className="wafeq-section-heading flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-sm font-bold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
        <span className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/10 bg-primary/5 text-primary">
            <Icon aria-hidden className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold sm:text-base">{title ?? "تفاصيل القسم"}{count !== undefined && <span className="ms-2 rounded-full bg-muted px-2 py-1 text-xs">{count}</span>}</span>
            {description && (
              <span className="mt-1 block text-xs font-normal leading-5 text-muted-foreground">
                {description}
              </span>
            )}
          </span>
        </span>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
          <ChevronDown
            aria-hidden
            className="size-4 transition-transform group-open/wafeq:rotate-180"
          />
        </span>
      </summary>
      <div className="space-y-4 border-t bg-muted/15 p-4 sm:p-5">
        {action && <div className="flex flex-wrap gap-2">{action}</div>}
        <ExpandedWafeqContent.Provider value={true}>{children}</ExpandedWafeqContent.Provider>
      </div>
    </details>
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
export function WafeqRecords({
  children,
  label = "عرض السجلات",
}: {
  children: ReactNode;
  label?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-3">
      <Button variant="outline" onClick={() => setShow(!show)}>
        {show ? "إخفاء السجلات" : label}
      </Button>
      {show && children}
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
