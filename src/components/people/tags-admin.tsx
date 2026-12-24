import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { KIND_LABEL, TAG_COLORS, TagChip, pp, useTags, type PersonKind, type Tag } from "./shared";
import { useT } from "@/i18n";

const KINDS: PersonKind[] = ["teacher", "employee", "student", "guardian"];
type Draft = {
  id: string | null;
  name: string;
  color: string;
  kinds: PersonKind[];
  active: boolean;
};

/** «الوسوم» — organization-level tag dictionary (owner or explicit org-level grant; the server decides). */
export function TagsAdmin({ org, defaultOpen = false }: { org: string; defaultOpen?: boolean }) {
  const tt = useT();
  const qc = useQueryClient();
  const [open, setOpen] = useState(defaultOpen);
  const q = useTags(org, open);
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(x: Draft) {
    setBusy(true);
    try {
      await pp("pp_tag_save", {
        _org: org,
        _id: x.id,
        _name: x.name,
        _color: x.color,
        _kinds: x.kinds,
        _active: x.active,
      });
      toast.success(tt("w28.1241"));
      setD(null);
      void qc.invalidateQueries({ queryKey: ["pp-tags", org] });
      void qc.invalidateQueries({ queryKey: ["pp-row-tags"] });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  const edit = (t: Tag) =>
    setD({
      id: t.id,
      name: t.name,
      color: t.color,
      kinds: t.kinds,
      active: t.active,
    });
  return (
    <section className="rounded-xl border bg-card">
      <button
        type="button"
        className="flex w-full items-center gap-2 p-3 text-start"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Tags className="size-5 text-primary" />
        <span className="flex-1 font-bold">{tt("w28.1180")}</span>
        <span className="text-xs text-muted-foreground">{tt("w28.1242")}</span>
        <ChevronDown className={`size-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t p-3">
          {!d && (
            <Button
              size="sm"
              onClick={() =>
                setD({
                  id: null,
                  name: "",
                  color: "blue",
                  kinds: [...KINDS],
                  active: true,
                })
              }
            >
              {tt("w28.1243")}
            </Button>
          )}
          {d && (
            <form
              className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void save(d);
              }}
            >
              <div>
                <Label htmlFor="tg-name">{tt("w28.1244")}</Label>
                <Input
                  id="tg-name"
                  maxLength={40}
                  value={d.name}
                  onChange={(e) => setD({ ...d, name: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="tg-color">{tt("w28.1245")}</Label>
                <select
                  id="tg-color"
                  className={selectCls("mt-1 w-full")}
                  value={d.color}
                  onChange={(e) => setD({ ...d, color: e.target.value })}
                >
                  {TAG_COLORS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-medium">{tt("w28.1246")}</legend>
                <div className="mt-1 flex flex-wrap gap-3">
                  {KINDS.map((k) => (
                    <label key={k} className="flex items-center gap-1 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={d.kinds.includes(k)}
                        onChange={(e) =>
                          setD({
                            ...d,
                            kinds: e.target.checked
                              ? [...d.kinds, k]
                              : d.kinds.filter((x) => x !== k),
                          })
                        }
                      />
                      {KIND_LABEL[k]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={d.active}
                  onChange={(e) => setD({ ...d, active: e.target.checked })}
                />
                {tt("w28.1247")}
              </label>
              <div className="flex items-center gap-2 sm:col-span-2">
                <span className="text-xs text-muted-foreground">{tt("w28.1248")}</span>
                <TagChip t={{ name: d.name || tt("w28.1249"), color: d.color }} />
                <span className="flex-1" />
                <Button type="button" variant="ghost" onClick={() => setD(null)}>
                  {tt("w28.57")}
                </Button>
                <Button disabled={busy || !d.name.trim() || !d.kinds.length}>
                  {busy ? "…" : tt("w28.985")}
                </Button>
              </div>
            </form>
          )}
          {q.error ? (
            <p className="text-sm text-destructive">{arabicError(q.error)}</p>
          ) : (
            <ul className="divide-y">
              {(q.data ?? []).map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <TagChip t={t} />
                  {!t.active && (
                    <span className="rounded bg-muted px-1.5 text-xs">{tt("w28.1250")}</span>
                  )}
                  <span className="flex-1 text-xs text-muted-foreground">
                    {t.kinds.map((k) => KIND_LABEL[k]).join(tt("w28.443"))} · {t.uses ?? 0}{" "}
                    {tt("w28.414")}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => edit(t)}>
                    {tt("w28.249")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void save({
                        id: t.id,
                        name: t.name,
                        color: t.color,
                        kinds: t.kinds,
                        active: !t.active,
                      })
                    }
                  >
                    {t.active ? tt("w28.1251") : tt("w28.485")}
                  </Button>
                </li>
              ))}
              {q.data?.length === 0 && (
                <li className="py-2 text-sm text-muted-foreground">{tt("w28.1252")}</li>
              )}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
