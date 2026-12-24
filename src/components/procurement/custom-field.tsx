import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { tl } from "@/i18n";
import type { Row } from "@/components/procurement/shared";

/** Multi-choice answers are stored as one text value joined with «،» (the server splits on it). */
export const MULTI_SEP = "،";

/** One input per custom invoice-form field type; the single form and the grid share it so every type behaves the same. File fields stay with their callers. */
export function CustomFieldInput({
  f,
  value,
  onChange,
  compact,
  label,
}: {
  f: Row;
  value: string;
  onChange: (v: string) => void;
  compact?: boolean;
  label?: string;
}) {
  const aria = label ?? f.label;
  const sel = compact ? "h-9 w-full bg-transparent px-2 text-sm" : selectCls();
  if (f.type === "longtext" && !compact)
    return (
      <Textarea
        aria-label={aria}
        rows={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  if (f.type === "choice")
    return (
      <select
        aria-label={aria}
        className={sel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">—</option>
        {((f.options as string[]) ?? []).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  if (f.type === "yesno")
    return (
      <select
        aria-label={aria}
        className={sel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">—</option>
        <option value="نعم">{tl("نعم")}</option>
        <option value="لا">{tl("لا")}</option>
      </select>
    );
  if (f.type === "multichoice") {
    const picked = value
      ? value
          .split(MULTI_SEP)
          .map((x) => x.trim())
          .filter(Boolean)
      : [];
    return (
      <div role="group" aria-label={aria} className="flex flex-wrap gap-x-3 gap-y-1 py-1 text-sm">
        {((f.options as string[]) ?? []).map((o) => (
          <label key={o} className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={picked.includes(o)}
              onChange={(e) =>
                onChange(
                  (e.target.checked ? [...picked, o] : picked.filter((x) => x !== o)).join(
                    MULTI_SEP,
                  ),
                )
              }
            />
            {o}
          </label>
        ))}
      </div>
    );
  }
  const type =
    f.type === "date" ? "date" : f.type === "email" ? "email" : f.type === "phone" ? "tel" : "text";
  return (
    <Input
      aria-label={aria}
      className={compact ? "h-9 rounded-none border-0 shadow-none" : undefined}
      type={type}
      dir={f.type === "phone" || f.type === "email" ? "ltr" : undefined}
      inputMode={f.type === "number" ? "decimal" : f.type === "phone" ? "tel" : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
