import { ask } from "@/components/confirm";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useState, type ReactNode } from "react";
import { ChevronDown, Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Content remains mounted when collapsed so drafts and existing readers retain their state. */
export function WafeqSection({
  title,
  children,
  action,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <details className="wafeq-section group overflow-hidden rounded-xl border bg-card shadow-sm">
      <summary className="wafeq-section-heading flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-sm font-bold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
        <span className="flex min-w-0 items-center gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <ChevronDown
              aria-hidden
              className="size-4 transition-transform group-open:rotate-180"
            />
          </span>
          <span>{title ?? "تفاصيل القسم"}</span>
        </span>
        <span className="shrink-0 text-xs font-medium text-muted-foreground">
          <span className="group-open:hidden">عرض التفاصيل</span>
          <span className="hidden group-open:inline">إخفاء التفاصيل</span>
        </span>
      </summary>
      <div className="space-y-3 border-t p-4">
        {action && <div className="flex flex-wrap gap-2">{action}</div>}
        {children}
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
