import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type SearchOption = {
  id: string;
  label: string;
  secondary?: string | undefined;
  keywords?: string | undefined;
};
const norm = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toLocaleLowerCase("ar");

/** Accessible searchable choice: labels are visible, official IDs stay only in component values. */
export function WafeqSearchPick({
  label,
  value,
  options,
  onChange,
  disabled = false,
  currentLabel,
  emptyText = "لا توجد خيارات متاحة",
}: {
  label: string;
  value: string;
  options: SearchOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  currentLabel?: string | undefined;
  emptyText?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const selected = options.find((option) => option.id === value);
  const shown = useMemo(() => {
    const q = norm(query);
    return (
      q
        ? options.filter((option) =>
            norm(`${option.label} ${option.secondary ?? ""} ${option.keywords ?? ""}`).includes(q),
          )
        : options
    ).slice(0, 100);
  }, [options, query]);
  return (
    <div ref={box} className={`relative min-w-0 ${open ? "z-40" : ""}`}>
      <span className="mb-1 block text-sm">{label}</span>
      <Button
        type="button"
        variant="outline"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        className="h-auto min-h-10 w-full justify-between gap-2 text-start font-normal"
        onClick={() => {
          setOpen((old) => !old);
          setQuery("");
        }}
      >
        <span className="min-w-0 flex-1 truncate">
          {selected?.label ?? (value ? currentLabel || "مرجع سابق غير متاح" : "اختر…")}
        </span>
        <ChevronDown className="size-4 shrink-0" />
      </Button>
      {selected?.secondary && (
        <span className="mt-1 block truncate text-xs text-muted-foreground" dir="auto">
          {selected.secondary}
        </span>
      )}
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-64 rounded-md border bg-popover p-2 text-popover-foreground shadow-lg">
          <div className="relative mb-2">
            <Search className="absolute start-3 top-3 size-4 text-muted-foreground" />
            <Input
              autoFocus
              aria-label={`بحث في ${label}`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setOpen(false);
                  setQuery("");
                }
              }}
              className="ps-9"
              placeholder="اكتب جزءًا من الاسم…"
            />
          </div>
          <ul role="listbox" aria-label={label} className="max-h-72 overflow-auto">
            {shown.map((option) => (
              <li key={option.id} role="option" aria-selected={option.id === value}>
                <button
                  type="button"
                  className={`flex w-full items-start gap-2 rounded px-2 py-2 text-start text-sm hover:bg-accent ${option.id === value ? "bg-accent" : ""}`}
                  onClick={() => {
                    onChange(option.id);
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block">{option.label}</span>
                    {option.secondary && (
                      <span className="block text-xs text-muted-foreground" dir="auto">
                        {option.secondary}
                      </span>
                    )}
                  </span>
                  {option.id === value && <Check className="mt-0.5 size-4 shrink-0" />}
                </button>
              </li>
            ))}
            {!shown.length && (
              <li className="px-2 py-3 text-sm text-muted-foreground">
                {options.length ? "لا توجد نتائج مطابقة" : emptyText}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
