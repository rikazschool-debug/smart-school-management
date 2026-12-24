// «إعدادات النموذج» of a course: draft → publish version. The server validates every field (kinds, ids, bindings, no markup)
// and keeps each published version; applications store the version they were submitted with.
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Monitor, Plus, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { rpc } from "@/components/hr/shared";
import { ask } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { FormFields } from "./form-render";
import { TplLink } from "./section-forms";
import {
  ACCEPT,
  FIELD_KIND,
  ROLE,
  SUGGESTED,
  fmtDT,
  visibleFields,
  type Answers,
  type Field,
  type FieldKind,
} from "./shared";
import { tr, useT } from "@/i18n";

type FormData = {
  draft: Field[];
  draft_rev: number;
  version: number;
  can_edit: boolean;
  audience: string;
  published: Field[] | null;
  versions: { version: number; at: string; by: string; apps: number }[];
  library: { item_id: string; title: string; school: string; version: number }[] | null;
};

const sm = selectCls("", true);
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .slice(0, 36) || "field";

export function FormEditor({ item }: { item: string }) {
  useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["evt-form", item],
    queryFn: () => rpc<FormData>("evt_form_get", { _item: item }),
  });
  const [fields, setFields] = useState<Field[]>([]);
  const [rev, setRev] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [preview, setPreview] = useState<"" | "desktop" | "mobile">("");
  const [cat, setCat] = useState<"internal" | "external">("external");
  const [pv, setPv] = useState<Answers>({});
  useEffect(() => {
    if (q.data && !dirty) {
      setFields(q.data.draft ?? []);
      setRev(q.data.draft_rev);
    }
  }, [q.data, dirty]);
  const refresh = () => {
    setDirty(false);
    void qc.invalidateQueries({ queryKey: ["evt-form", item] });
    void qc.invalidateQueries({ queryKey: ["evt-item", item] });
  };
  const save = useMutation({
    mutationFn: () =>
      rpc<{ draft_rev: number; draft: Field[] }>("evt_form_save", {
        _item: item,
        _rev: rev,
        _fields: fields,
      }),
    onSuccess: (r) => {
      setRev(r.draft_rev);
      setFields(r.draft);
      setDirty(false);
      toast.success(tr("w27.0443"));
      refresh();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const publish = useMutation({
    mutationFn: async () => {
      let r = rev;
      if (dirty) {
        const s = await rpc<{ draft_rev: number }>("evt_form_save", {
          _item: item,
          _rev: rev,
          _fields: fields,
        });
        r = s.draft_rev;
        setRev(r);
      }
      return rpc<{ version: number }>("evt_form_publish", {
        _item: item,
        _rev: r,
      });
    },
    onSuccess: (r) => {
      toast.success(tr("w27.0750", { p0: String(r.version) }));
      refresh();
    },
    onError: (e) => toast.error(arabicError(e)),
  });

  // impact warnings: bindings used for identification/notifications removed vs. the published version
  const warnings = useMemo(() => {
    const out: string[] = [];
    const roles = new Set(fields.map((f) => f.role).filter(Boolean));
    if (!roles.has("name") && q.data?.audience !== "internal") out.push(tr("w27.0751"));
    if (q.data?.audience !== "internal" && !fields.some((f) => f.role === "phone" && f.required))
      out.push(tr("w27.0752"));
    for (const f of q.data?.published ?? []) {
      if (f.role && !roles.has(f.role)) out.push(tr("w27.0753", { p0: String(ROLE[f.role]) }));
    }
    return out;
  }, [fields, q.data]);

  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  const edit = d.can_edit;
  const upd = (i: number, p: Partial<Field>) => {
    setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));
    setDirty(true);
  };
  const add = (f: Field) => {
    let id = f.id;
    let n = 2;
    while (fields.some((x) => x.id === id)) id = `${f.id}_${n++}`;
    const role = f.role && fields.some((x) => x.role === f.role) ? undefined : f.role;
    setFields((fs) => [...fs, { ...f, id, ...(role ? { role } : { role: undefined }) }]);
    setSel(fields.length);
    setDirty(true);
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= fields.length) return;
    setFields((fs) => {
      const c = [...fs];
      [c[i], c[j]] = [c[j]!, c[i]!];
      return c;
    });
    setSel(j);
    setDirty(true);
  };
  const remove = async (i: number) => {
    const f = fields[i]!;
    if (
      f.role &&
      !(await ask(tr("w27.0754", { p0: String(ROLE[f.role]) }), {
        destructive: true,
      }))
    )
      return;
    setFields((fs) => fs.filter((_, j) => j !== i));
    setSel(null);
    setDirty(true);
  };

  return (
    <div className="space-y-4">
      <TplLink item={item} />
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm">
        <span>
          {tr("w27.0755")} <b>{d.version || tr("w27.0756")}</b>
        </span>
        {dirty && <span className="text-warning-foreground">{tr("w27.0757")}</span>}
        <span className="ms-auto flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPreview(preview === "desktop" ? "" : "desktop")}
          >
            <Monitor className="size-4" /> {tr("w27.0758")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPreview(preview === "mobile" ? "" : "mobile")}
          >
            <Smartphone className="size-4" /> {tr("w27.0759")}
          </Button>
          {edit && (
            <Button
              size="sm"
              variant="outline"
              disabled={!dirty || save.isPending}
              onClick={() => save.mutate()}
            >
              {tr("w27.0760")}
            </Button>
          )}
          {edit && (
            <Button
              size="sm"
              disabled={publish.isPending || fields.length === 0}
              onClick={() => publish.mutate()}
            >
              {tr("w27.0761")}
            </Button>
          )}
        </span>
      </div>
      {warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
          {warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{tr("w27.0762")}</p>

      {preview && (
        <div
          className={`mx-auto rounded-2xl border bg-background p-4 ${preview === "mobile" ? "max-w-[380px]" : "max-w-3xl"}`}
        >
          <div className="mb-3 flex items-center gap-2 text-sm">
            <span>{tr("w27.0763")}</span>
            <select
              aria-label={tr("w27.0764")}
              className={sm}
              value={cat}
              onChange={(e) => setCat(e.target.value as "internal" | "external")}
            >
              <option value="external">{tr("w27.0765")}</option>
              <option value="internal">{tr("w27.0766")}</option>
            </select>
          </div>
          <FormFields fields={visibleFields(fields, cat)} value={pv} onChange={setPv} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div>
          {fields.length === 0 ? (
            <EmptyState title={tr("w27.0767")} hint={tr("w27.0768")} />
          ) : (
            <ol className="space-y-2">
              {fields.map((f, i) => (
                <li
                  key={f.id + i}
                  className={`rounded-xl border bg-card ${sel === i ? "ring-2 ring-primary" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2 p-3">
                    <button
                      type="button"
                      className="flex-1 text-start"
                      onClick={() => setSel(sel === i ? null : i)}
                    >
                      <span
                        className={f.kind === "section" ? "font-bold text-primary" : "font-medium"}
                      >
                        {f.label || tr("w27.0769")}
                      </span>
                      <span className="ms-2 text-xs text-muted-foreground">
                        {FIELD_KIND[f.kind]}
                        {f.required ? tr("w27.0770") : ""}
                        {f.audience && f.audience !== "all"
                          ? tr("w27.0771", {
                              p0: String(
                                f.audience === "internal" ? tr("w27.0772") : tr("w27.0773"),
                              ),
                            })
                          : ""}
                        {f.role ? ` · ${ROLE[f.role]}` : ""}
                      </span>
                    </button>
                    {edit && (
                      <>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={tr("w27.0774")}
                          onClick={() => move(i, -1)}
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={tr("w27.0775")}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={tr("w27.0116")}
                          onClick={() => void remove(i)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </>
                    )}
                  </div>
                  {sel === i && edit && (
                    <FieldProps f={f} all={fields} onChange={(p) => upd(i, p)} />
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
        {edit && (
          <aside className="space-y-4">
            <div className="rounded-xl border bg-card p-3">
              <p className="mb-2 text-sm font-bold">{tr("w27.0776")}</p>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(FIELD_KIND) as FieldKind[]).map((k) => (
                  <Button
                    key={k}
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      add({
                        id: k === "section" ? "section" : k,
                        kind: k,
                        label: FIELD_KIND[k],
                        required: false,
                        audience: "all",
                        ...(k === "select" || k === "multi"
                          ? { options: [tr("w27.0777"), tr("w27.0778")] }
                          : {}),
                        ...(k === "file"
                          ? {
                              accept: ["pdf", "image"] as Field["accept"],
                              max_mb: 5,
                              max_files: 1,
                            }
                          : {}),
                      })
                    }
                  >
                    <Plus className="size-3" /> {FIELD_KIND[k]}
                  </Button>
                ))}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-3">
              <p className="mb-2 text-sm font-bold">{tr("w27.0779")}</p>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED.map((f) => (
                  <Button key={f.id} size="sm" variant="secondary" onClick={() => add(f)}>
                    {f.label}
                  </Button>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>

      {d.versions.length > 0 && (
        <div className="rounded-xl border bg-card p-3">
          <p className="mb-2 text-sm font-bold">{tr("w27.0780")}</p>
          <ul className="divide-y text-sm">
            {d.versions.map((v) => (
              <li key={v.version} className="flex flex-wrap gap-3 py-1.5">
                <b>
                  {tr("w27.0781")} {v.version}
                </b>
                <span>{fmtDT(v.at)}</span>
                <span className="text-muted-foreground">{v.by}</span>
                <span className="ms-auto">
                  {v.apps} {tr("w27.0782")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function FieldProps({
  f,
  all,
  onChange,
  itemMode,
}: {
  f: Field;
  all: Field[];
  onChange: (p: Partial<Field>) => void;
  itemMode?: boolean;
}) {
  useT();
  const [opts, setOpts] = useState((f.options ?? []).join("\n"));
  useEffect(() => setOpts((f.options ?? []).join("\n")), [f.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const roleFor: Partial<Record<FieldKind, string[]>> = {
    text: ["name", "guardian_name"],
    phone: ["phone"],
    email: ["email"],
    date: ["birth_date"],
  };
  const roles = itemMode
    ? []
    : (roleFor[f.kind] ?? []).filter((r) => r === f.role || !all.some((x) => x.role === r));
  return (
    <div className="grid gap-3 border-t p-3 sm:grid-cols-2">
      <div className="space-y-1 sm:col-span-2">
        <Label>{f.kind === "section" ? tr("w27.0783") : tr("w27.0784")}</Label>
        <Input
          value={f.label}
          maxLength={200}
          onChange={(e) => onChange({ label: e.target.value })}
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label>{tr("w27.0738")}</Label>
        <Input
          value={f.help ?? ""}
          maxLength={500}
          onChange={(e) => onChange({ help: e.target.value })}
        />
      </div>
      {f.kind !== "section" && (
        <>
          <div className="space-y-1">
            <Label>{tr("w27.0785")}</Label>
            <Input
              dir="ltr"
              value={f.id}
              maxLength={40}
              onChange={(e) => onChange({ id: slug(e.target.value) })}
            />
          </div>
          {["text", "textarea", "number", "phone", "email"].includes(f.kind) && (
            <div className="space-y-1">
              <Label>{tr("w27.0786")}</Label>
              <Input
                value={f.placeholder ?? ""}
                maxLength={120}
                onChange={(e) => onChange({ placeholder: e.target.value })}
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4"
              checked={!!f.required}
              onChange={(e) => onChange({ required: e.target.checked })}
            />{" "}
            {tr("w27.0787")}
          </label>
          {!itemMode && (
            <div className="space-y-1">
              <Label>{tr("w27.0788")}</Label>
              <select
                className={sm}
                value={f.audience ?? "all"}
                onChange={(e) => onChange({ audience: e.target.value as Field["audience"] })}
              >
                <option value="all">{tr("w27.0789")}</option>
                <option value="internal">{tr("w27.0790")}</option>
                <option value="external">{tr("w27.0791")}</option>
              </select>
            </div>
          )}
          {roles.length > 0 && (
            <div className="space-y-1">
              <Label>{tr("w27.0792")}</Label>
              <select
                className={sm}
                value={f.role ?? ""}
                onChange={(e) =>
                  onChange({
                    role: (e.target.value || undefined) as Field["role"],
                  })
                }
              >
                <option value="">{tr("w27.0793")}</option>
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE[r]}
                  </option>
                ))}
              </select>
            </div>
          )}
          {(f.kind === "select" || f.kind === "multi") && (
            <div className="space-y-1 sm:col-span-2">
              <Label>{tr("w27.0794")}</Label>
              <textarea
                className="min-h-24 w-full rounded-md border bg-background p-2 text-sm"
                value={opts}
                onChange={(e) => {
                  setOpts(e.target.value);
                  onChange({
                    options: e.target.value
                      .split("\n")
                      .map((x) => x.trim())
                      .filter(Boolean),
                  });
                }}
              />
            </div>
          )}
          {f.kind === "number" && (
            <>
              <div className="space-y-1">
                <Label>{tr("w27.0795")}</Label>
                <Input
                  type="number"
                  value={f.min ?? ""}
                  onChange={(e) =>
                    onChange({
                      min: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>{tr("w27.0796")}</Label>
                <Input
                  type="number"
                  value={f.max ?? ""}
                  onChange={(e) =>
                    onChange({
                      max: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                />
              </div>
            </>
          )}
          {f.kind === "file" && (
            <>
              <div className="space-y-1 sm:col-span-2">
                <Label>{tr("w27.0797")}</Label>
                <div className="flex flex-wrap gap-3">
                  {(["pdf", "image", "doc", "sheet"] as const).map((a) => (
                    <label key={a} className="flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={(f.accept ?? ["pdf", "image"]).includes(a)}
                        onChange={(e) => {
                          const cur = f.accept ?? ["pdf", "image"];
                          onChange({
                            accept: e.target.checked ? [...cur, a] : cur.filter((x) => x !== a),
                          });
                        }}
                      />{" "}
                      {ACCEPT[a]}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <Label>{tr("w27.0798")}</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={f.max_mb ?? 5}
                  onChange={(e) => onChange({ max_mb: Number(e.target.value) || 5 })}
                />
              </div>
              <div className="space-y-1">
                <Label>{tr("w27.0799")}</Label>
                <Input
                  type="number"
                  min={1}
                  max={5}
                  value={f.max_files ?? 1}
                  onChange={(e) => onChange({ max_files: Number(e.target.value) || 1 })}
                />
              </div>
            </>
          )}
          {(f.kind === "text" || f.kind === "textarea") && (
            <div className="space-y-1">
              <Label>{tr("w27.0800")}</Label>
              <Input
                type="number"
                value={f.maxlen ?? ""}
                onChange={(e) =>
                  onChange({
                    maxlen: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
