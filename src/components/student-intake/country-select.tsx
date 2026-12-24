import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { COUNTRIES } from "@/lib/countries";

/** Searchable list of all countries; `mode` chooses whether the nationality or the country name is shown. */
export function CountrySelect({
  id,
  mode,
  value,
  onChange,
  invalid,
}: {
  id: string;
  mode: "nationality" | "country";
  value: string;
  onChange: (code: string) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const label = (c: (typeof COUNTRIES)[number]) =>
    mode === "nationality" ? c.nationality : c.country;
  const current = COUNTRIES.find((c) => c.code === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          className={`h-10 w-full justify-between font-normal ${invalid ? "border-destructive" : ""}`}
        >
          <span className={current ? "truncate" : "truncate text-muted-foreground"}>
            {current ? label(current) : mode === "nationality" ? "اختر الجنسية" : "اختر الدولة"}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        dir="rtl"
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-56 p-0"
      >
        <Command>
          <CommandInput placeholder={mode === "nationality" ? "ابحث عن جنسية…" : "ابحث عن دولة…"} />
          <CommandList className="max-h-64">
            <CommandEmpty>لا توجد نتيجة</CommandEmpty>
            <CommandGroup>
              {COUNTRIES.map((c) => (
                <CommandItem
                  key={c.code}
                  value={`${c.nationality} ${c.country} ${c.code}`}
                  onSelect={() => {
                    onChange(c.code);
                    setOpen(false);
                  }}
                >
                  <Check className={`size-4 ${c.code === value ? "opacity-100" : "opacity-0"}`} />
                  <span className="flex-1">{label(c)}</span>
                  {mode === "nationality" && (
                    <span className="text-xs text-muted-foreground">{c.country}</span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
