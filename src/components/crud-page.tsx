import { tl } from "@/i18n";
import { isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { ask, askText } from "@/components/confirm";
import { selectCls } from "@/components/ui/native-select";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ChevronDown,
  FileDown,
  FileSpreadsheet,
  Filter,
  Printer,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { supabase } from "@/integrations/supabase/client";
import { arabicError } from "@/lib/session";
import { useWorkspaceYear } from "@/lib/workspace-year";
import { YEAR_TABLES } from "@/lib/workspace-year-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { PersonCard } from "@/components/people/person-card";
import { BulkBar } from "@/components/people/bulk-bar";
import {
  TagChip,
  usePpCaps,
  useSchoolOrg,
  useTags,
  type PersonKind,
  type Tag,
} from "@/components/people/shared";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db = supabase as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export type Field = {
  key: string;
  label: string;
  type?: "text" | "number" | "date" | "email" | "select" | "checkbox";
  required?: boolean;
  options?:
    | {
        table: string;
        label: string;
        filter?: Record<string, unknown>;
        order?: string;
      }
    | { value: string; label: string }[];
  hideInForm?: boolean;
  dependsOn?: { field: string; column: string };
  resetFields?: string[];
  transient?: boolean;
  initialPath?: string[];
  /** custom input; `set` merges a patch into the form values */
  custom?: (p: { value: unknown; values: Row; set: (patch: Row) => void }) => ReactNode;
};

/** `text` gives the plain value for export when `render` returns JSX. */
export type Column = {
  label: string;
  render: (r: Row) => ReactNode;
  text?: (r: Row) => string | number | null | undefined;
  /** included in exports only, not shown on screen */ exportOnly?: boolean;
};

/** Server-side filter. `path` defaults to key; `inner` names an embed made !inner while the filter is active
 *  (e.g. filter students by enrollments.section_id); `extra` adds fixed conditions with it. */
export type FilterDef = {
  key: string;
  label: string;
  options?: { value: string; label: string }[];
  remote?: {
    table: string;
    label: string;
    filter?: Record<string, unknown>;
    order?: string;
  };
  path?: string;
  inner?: string;
  extra?: Record<string, unknown>;
  /** Maps a presentation option to several persisted values; applies to paging and exports alike. */
  valueGroups?: Record<string, string[]>;
  /** resolves the matching row ids for a value (RLS client); used when the condition is not a column, e.g. a count */
  ids?: (schoolId: string, value: string) => Promise<string[]>;
  /** several values at once (stored joined by MULTI_SEP); `cascade` limits remote options to the chosen parent filter values */
  multi?: boolean;
  cascade?: { parent: string; column: string };
};
export const MULTI_SEP = "\n";
const pgQuote = (v: string) => `"${v.replace(/["\\]/g, "\\$&")}"`;

const PAGE = 25;
const clean = (s: string) => s.replace(/[,()*%\\]/g, " ").trim();

export function useOptions(
  table: string,
  label: string,
  schoolId: string | null,
  filter?: Record<string, unknown>,
  order?: string,
) {
  const scope = useWorkspaceYear(schoolId);
  const year =
    scope && YEAR_TABLES.has(table)
      ? (scope.year?.id ?? "00000000-0000-0000-0000-000000000000")
      : null;
  return useQuery({
    queryKey: ["opts", table, schoolId, filter, order, year],
    enabled: !!schoolId,
    queryFn: async () => {
      let q = db.from(table).select(`id, ${label}`).eq("school_id", schoolId);
      if (year) q = q.eq("year_id", year);
      for (const [k, v] of Object.entries(filter ?? {})) q = q.eq(k, v);
      // stages always list in school order (KG → secondary), never alphabetically
      const { data, error } = await q.order(order ?? (table === "stages" ? "sort_order" : label));
      if (error) throw error;
      return (data as Row[]).map((r) => ({
        value: r["id"] as string,
        label: String(r[label]),
      }));
    },
  });
}

function SelectField({
  f,
  schoolId,
  value,
  values,
  onChange,
}: {
  f: Field;
  schoolId: string;
  value: string;
  values: Row;
  onChange: (v: string) => void;
}) {
  const o = f.options;
  const remote = o && !Array.isArray(o) ? o : null;
  const dependent = f.dependsOn
    ? {
        [f.dependsOn.column]: values[f.dependsOn.field] || "00000000-0000-0000-0000-000000000000",
      }
    : {};
  const q = useOptions(
    remote?.table ?? "schools",
    remote?.label ?? "name",
    remote ? schoolId : null,
    { ...remote?.filter, ...dependent },
    remote?.order,
  );
  const opts = Array.isArray(o) ? o : (q.data ?? []);
  return (
    <select
      id={f.key}
      className={selectCls("w-full")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      required={f.required}
    >
      <option value="">{tl("— اختر —")}</option>
      {opts.map((x) => (
        <option key={x.value} value={x.value}>
          {x.label}
        </option>
      ))}
    </select>
  );
}

export function RecordForm({
  fields,
  schoolId,
  initial,
  onSubmit,
  submitting,
  onCancel,
}: {
  fields: Field[];
  schoolId: string;
  initial: Row;
  /** `all` also carries transient fields, for screens that save through a validating RPC */
  onSubmit: (v: Row, all?: Row) => void;
  submitting: boolean;
  onCancel?: (() => void) | undefined;
}) {
  const autoDn = (n: unknown) => {
    const w = String(n ?? "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return w.length > 1 ? `${w[0]} ${w[w.length - 1]}` : (w[0] ?? "");
  };
  const hasDn =
    fields.some((f) => f.key === "display_name" && !f.hideInForm) &&
    fields.some((f) => f.key === "full_name");
  const [v, setV] = useState<Row>(() => {
    const derived = { ...initial };
    for (const f of fields)
      if (f.initialPath)
        derived[f.key] = f.initialPath.reduce((value, key) => value?.[key], initial) ?? "";
    return hasDn && !derived["display_name"] && derived["full_name"]
      ? { ...derived, display_name: autoDn(derived["full_name"]) }
      : derived;
  });
  // display name follows first + last word of the full name until the user edits it
  const [dnTouched, setDnTouched] = useState(
    () => !!initial["display_name"] && initial["display_name"] !== autoDn(initial["full_name"]),
  );
  const change = (key: string, val: unknown) => {
    if (key === "display_name") setDnTouched(true);
    const resets = Object.fromEntries(
      (fields.find((f) => f.key === key)?.resetFields ?? []).map((k) => [k, ""]),
    );
    setV((x) => ({
      ...x,
      ...resets,
      [key]: val,
      ...(hasDn && key === "full_name" && !dnTouched ? { display_name: autoDn(val) } : {}),
    }));
  };
  return (
    <form
      className="space-y-5"
      onSubmit={(e): void => {
        e.preventDefault();
        for (const f of fields)
          if (
            f.required &&
            !f.hideInForm &&
            (v[f.key] === undefined || v[f.key] === "" || v[f.key] === null)
          )
            return void toast.error(`${tl("حقل")} «${f.label}» ${tl("مطلوب")}`);
        const out: Row = {};
        for (const f of fields) {
          if (f.hideInForm || f.transient) continue;
          let val = v[f.key];
          if (val === "" || val === undefined) val = null;
          if (f.type === "number" && val !== null) val = Number(val);
          if (f.type === "checkbox") val = !!val;
          out[f.key] = val;
        }
        onSubmit(out, v);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {fields
          .filter((f) => !f.hideInForm)
          .map((f) => (
            <div key={f.key} className={f.type === "checkbox" ? "sm:col-span-2" : "space-y-1.5"}>
              {f.type === "checkbox" ? (
                <label
                  htmlFor={f.key}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3 transition-colors hover:bg-muted"
                >
                  <span className="text-sm font-medium">{f.label}</span>
                  <input
                    id={f.key}
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={!!v[f.key]}
                    onChange={(e) => setV({ ...v, [f.key]: e.target.checked })}
                  />
                </label>
              ) : (
                <>
                  <Label htmlFor={f.key} className="text-[13px] font-semibold text-foreground/80">
                    {f.label}
                    {f.required && <span className="text-destructive"> *</span>}
                  </Label>
                  {f.custom ? (
                    f.custom({
                      value: v[f.key],
                      values: v,
                      set: (patch) => setV((x) => ({ ...x, ...patch })),
                    })
                  ) : f.type === "select" ? (
                    <SelectField
                      f={f}
                      schoolId={schoolId}
                      value={v[f.key] ?? ""}
                      values={v}
                      onChange={(x) => change(f.key, x)}
                    />
                  ) : (
                    <Input
                      id={f.key}
                      type={f.type ?? "text"}
                      value={v[f.key] ?? ""}
                      onChange={(e) => change(f.key, e.target.value)}
                    />
                  )}
                </>
              )}
            </div>
          ))}
      </div>
      <DialogFooter className="-mx-6 -mb-6 mt-2 gap-2 border-t bg-muted/30 px-6 py-3 sm:justify-start">
        <Button type="submit" disabled={submitting} className="min-w-28">
          {submitting ? tl("جارٍ الحفظ…") : tl("حفظ")}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {tl("إلغاء")}
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

export function CrudTable({
  title,
  table,
  schoolId,
  select = "*",
  fields,
  columns,
  searchKeys,
  filter,
  filters,
  canWrite,
  onEdit,
  canDelete = canWrite,
  canCreate = canWrite,
  order = "created_at",
  defaults,
  extraActions,
  toolbar,
  exportable = true,
  searchPlaceholder,
  multiTags = false,
  onCreated,
  onUpdated,
  person,
  formExtra,
  onSave,
}: {
  title: string;
  table: string;
  schoolId: string;
  select?: string;
  fields: Field[];
  columns: Column[];
  searchKeys: string[];
  filter?: Record<string, unknown>;
  filters?: FilterDef[];
  canWrite: boolean;
  /** a screen-owned edit window instead of the generic form; its button comes first so it is never clipped */ onEdit?: (
    r: Row,
  ) => void;
  /** hide the generic «إضافة» when a screen owns its own add flow */ canCreate?: boolean;
  canDelete?: boolean;
  order?: string;
  defaults?: Row;
  extraActions?: (r: Row) => ReactNode;
  /** extra buttons next to «إضافة» (e.g. import) */ toolbar?: ReactNode;
  exportable?: boolean;
  /** search box hint; tag filter as multi-select placed after the other filters */ searchPlaceholder?: string;
  multiTags?: boolean;
  /** called with the new row after a successful create */ onCreated?:
    ((r: Row) => void) | undefined;
  /** called with the row id after a successful edit */ onUpdated?:
    ((id: string) => void) | undefined;
  /** people lists: name opens the side card; selection, tag filter and bulk actions (all re-checked on the server) */ person?:
    { kind: PersonKind } | undefined;
  /** shown above the add form; `fill` merges values into it (e.g. copy from an HR file) */ formExtra?:
    ((fill: (v: Row) => void, close: () => void) => ReactNode) | undefined;
  /** replaces the direct insert/update with a server-validated save; receives persisted and transient values */ onSave?:
    ((v: Row, all: Row, id: string | null) => Promise<void>) | undefined;
}) {
  const qc = useQueryClient();
  const scope = useWorkspaceYear(schoolId);
  const year = scope?.year?.id ?? (scope ? "00000000-0000-0000-0000-000000000000" : null);
  const roster = useQuery({
    queryKey: ["workspace-roster", schoolId, year],
    enabled: table === "students" && !!year,
    queryFn: async () => {
      const ids = new Set<string>();
      for (const source of ["enrollments", "promo_items"]) {
        for (let offset = 0; ; offset += 1000) {
          let query = db
            .from(source)
            .select("student_id")
            .eq("school_id", schoolId)
            .eq(source === "promo_items" ? "to_year_id" : "year_id", year)
            .order("id");
          if (source === "promo_items") query = query.in("action", ["promote", "repeat"]);
          const { data, error } = await query.range(offset, offset + 999);
          if (error) throw error;
          for (const row of (data ?? []) as Row[]) ids.add(String(row["student_id"]));
          if ((data ?? []).length < 1000) break;
        }
      }
      return [...ids];
    },
  });
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [fv, setFv] = useState<Record<string, string>>({});
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Row | null>(null);
  const [exporting, setExporting] = useState(false);
  const [formKey, setFormKey] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(clean(input));
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [input]);
  const setFilter = (k: string, v: string) => {
    setFv((x) => ({ ...x, [k]: v }));
    setPage(0);
  };
  const active = (filters ?? []).filter((f) => fv[f.key]);
  const clearAll = () => {
    setInput("");
    setSearch("");
    setFv({});
    setTagF("");
    setPage(0);
  };
  // ---- people tools
  const caps = usePpCaps(person ? schoolId : null).data;
  const org = useSchoolOrg(person ? schoolId : null).data;
  const tagList = useTags(org, !!person && !!caps?.view).data ?? [];
  const kindTags = person ? tagList.filter((t) => t.kinds.includes(person.kind)) : [];
  const [openId, setOpenId] = useState<string | null>(null);
  const [tagF, setTagF] = useState("");
  const idDefs = active.filter((f) => f.ids);
  const idSets = useQuery({
    enabled: idDefs.length > 0,
    queryKey: ["crud-ids", table, schoolId, idDefs.map((f) => `${f.key}=${fv[f.key]}`).join("&")],
    queryFn: async () => {
      let acc: string[] | null = null;
      for (const f of idDefs) {
        const l = await f.ids!(schoolId, fv[f.key]!);
        acc = acc ? acc.filter((x) => l.includes(x)) : l;
      }
      return acc ?? [];
    },
  });
  const tagIds = useQuery({
    enabled: !!person && !!tagF,
    queryKey: ["pp-tag-ids", schoolId, person?.kind, tagF],
    queryFn: async () => {
      // several chosen tags match a record carrying any of them
      const out = new Set<string>();
      for (const t of tagF.split(MULTI_SEP).filter(Boolean)) {
        const { data, error } = await db.rpc("pp_tag_ids", {
          _school: schoolId,
          _kind: person!.kind,
          _tag: t,
        });
        if (error) throw error;
        for (const id of (data as string[]) ?? []) out.add(id);
      }
      return [...out];
    },
  });
  const rowTags = useQuery({
    enabled: !!person && !!caps?.view && kindTags.length > 0,
    queryKey: ["pp-row-tags", schoolId, person?.kind, kindTags.map((t) => t.id).join()],
    queryFn: async () => {
      const m = new Map<string, Tag[]>();
      for (const t of kindTags) {
        const { data, error } = await db.rpc("pp_tag_ids", {
          _school: schoolId,
          _kind: person!.kind,
          _tag: t.id,
        });
        if (error) throw error;
        for (const id of (data as string[]) ?? []) m.set(id, [...(m.get(id) ?? []), t]);
      }
      return m;
    },
  });
  const showTags = !!person && !!caps?.view;
  const qcTags = useQueryClient();
  async function setTag(id: string, tag: string, on: boolean) {
    const { error } = await db.rpc("pp_tag_set", {
      _kind: person!.kind,
      _id: id,
      _tag: tag,
      _on: on,
    });
    if (error) return void toast.error(arabicError(error));
    await Promise.all([
      qcTags.invalidateQueries({ queryKey: ["pp-row-tags"] }),
      qcTags.invalidateQueries({ queryKey: ["pp-card"] }),
      qcTags.invalidateQueries({ queryKey: ["pp-tag-ids"] }),
      qcTags.invalidateQueries({ queryKey: ["pp-tags"] }),
    ]);
  }
  const tagsCell = (r: Row) => {
    const l = rowTags.data?.get(r["id"]) ?? [];
    return l.length ? (
      <div className="flex flex-wrap gap-1">
        {l.map((t) => (
          <TagChip key={t.id} t={t} />
        ))}
      </div>
    ) : (
      <span className="text-xs text-muted-foreground">—</span>
    );
  };
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selAll, setSelAll] = useState(false);
  const names = useRef(new Map<string, string>());
  useEffect(() => {
    setSel(new Set());
    setSelAll(false);
  }, [search, fv, tagF, schoolId]);
  const placement = useQuery({
    queryKey: ["can-place-students", schoolId],
    enabled: person?.kind === "student",
    queryFn: async () => {
      const { data, error } = await db.rpc("can_place_students", {
        _school: schoolId,
      });
      if (error) throw error;
      return !!data;
    },
  });
  const selecting = person
    ? !!caps &&
      (caps.bulk || caps.export || caps.tags_assign || caps.accounts || placement.data === true)
    : exportable;
  const [selFmt, setSelFmt] = useState<"xlsx" | "pdf" | "print">("xlsx");

  const build = (head = false, onlyIds?: string[], pick?: string) => {
    let sel = pick ?? select;
    if (table === "students" && year && !sel.includes("enrollments("))
      sel += ",enrollments(year_id)";
    for (const f of active)
      for (const inn of (f.inner ?? "").split(",").filter(Boolean))
        sel = sel.replace(new RegExp(`\\b${inn}\\(`), `${inn}!inner(`);
    let qq = db.from(table).select(sel, { count: "exact", head }).eq("school_id", schoolId);
    if (year && YEAR_TABLES.has(table)) qq = qq.eq("year_id", year);
    if (year && table === "students")
      qq = qq
        .in("id", roster.data?.length ? roster.data : ["00000000-0000-0000-0000-000000000000"])
        .eq("enrollments.year_id", year);
    for (const [k, v] of Object.entries(filter ?? {})) qq = qq.eq(k, v);
    if (idDefs.length)
      qq = qq.in(
        "id",
        idSets.data?.length ? idSets.data : ["00000000-0000-0000-0000-000000000000"],
      );
    for (const f of active) {
      if (f.ids) continue;
      const col = f.path ?? f.key;
      const grouped = f.valueGroups?.[fv[f.key] ?? ""];
      if (f.multi) {
        const vals = fv[f.key]!.split(MULTI_SEP).filter(Boolean);
        const rest = vals.filter((v) => v !== "__none");
        qq = vals.includes("__none")
          ? qq.or(
              [
                `${col}.is.null`,
                `${col}.eq.لا يوجد`,
                ...(rest.length ? [`${col}.in.(${rest.map(pgQuote).join(",")})`] : []),
              ].join(","),
            )
          : qq.in(col, rest);
        for (const [k, v] of Object.entries(f.extra ?? {})) qq = qq.eq(k, v);
        continue;
      }
      qq = grouped
        ? qq.in(col, grouped)
        : fv[f.key] === "__none"
          ? qq.or(`${col}.is.null,${col}.eq.لا يوجد`)
          : qq.eq(col, fv[f.key]);
      for (const [k, v] of Object.entries(f.extra ?? {})) qq = qq.eq(k, v);
    }
    if (search && searchKeys.length)
      qq = qq.or(searchKeys.map((k) => `${k}.ilike.*${search}*`).join(","));
    if (tagF)
      qq = qq.in(
        "id",
        tagIds.data?.length ? tagIds.data : ["00000000-0000-0000-0000-000000000000"],
      );
    if (onlyIds) qq = qq.in("id", onlyIds);
    return qq.order(order, { ascending: order !== "created_at" }).order("id");
  };
  // the key carries every parameter, so a slow older response can never overwrite the newer one
  const q = useQuery({
    queryKey: [
      table,
      schoolId,
      select,
      filter,
      search,
      fv,
      page,
      tagF,
      tagIds.data,
      idSets.data,
      year,
      roster.data,
    ],
    enabled:
      (!tagF || !!tagIds.data) &&
      (idDefs.length === 0 || !!idSets.data) &&
      (table !== "students" || !year || !!roster.data),
    ...(year ? {} : { placeholderData: keepPreviousData }),
    queryFn: async () => {
      const { data, error, count } = await build().range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw error;
      return { rows: data as Row[], count: (count ?? 0) as number };
    },
  });
  const total = useQuery({
    queryKey: [table, schoolId, filter, "total", year, roster.data, search, fv],
    enabled: table !== "students" || !year || !!roster.data,
    queryFn: async () => {
      const { count, error } = await build(true);
      if (error) throw error;
      return (count ?? 0) as number;
    },
  });
  const save = useMutation({
    mutationFn: async ({ v, all }: { v: Row; all: Row }) => {
      if (onSave) {
        const id = (editing?.["id"] as string | undefined) ?? null;
        await onSave(v, all, id);
        if (id) onUpdated?.(id);
        return null;
      }
      const payload = { ...defaults, ...v, school_id: schoolId };
      if (editing?.["id"]) {
        const res = await db.from(table).update(v).eq("id", editing["id"]);
        if (res.error) throw res.error;
        onUpdated?.(editing["id"] as string);
        return null;
      }
      const res = onCreated
        ? await db.from(table).insert(payload).select().single()
        : await db.from(table).insert(payload);
      if (res.error) throw res.error;
      return (res.data as Row | null) ?? null;
    },
    onSuccess: (row) => {
      toast.success(tl("تم الحفظ"));
      setEditing(null);
      qc.invalidateQueries();
      if (row && onCreated) onCreated(row);
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from(table).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tl("تم الحذف"));
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(arabicError(e)),
  });

  const labelOf = useFilterLabels(filters ?? [], schoolId);
  const filterText = () => [
    ...(search ? [`${tl("بحث")}: ${search}`] : []),
    ...active.map(
      (f) =>
        `${f.label}: ${
          f.multi
            ? fv[f.key]!.split(MULTI_SEP)
                .map((v) => labelOf(f.key, v))
                .join("، ")
            : labelOf(f.key, fv[f.key]!)
        }`,
    ),
    ...(multiTags && tagF
      ? [
          `${tl("الوسوم")}: ${tagF
            .split(MULTI_SEP)
            .map((t) => kindTags.find((x) => x.id === t)?.name ?? t)
            .join("، ")}`,
        ]
      : []),
  ];
  const plain = (c: Column, r: Row) => {
    const t = c.text?.(r);
    if (t !== undefined) return t ?? "";
    return nodeText(c.render(r));
  };
  async function doExport(kind: "xlsx" | "pdf" | "print", onlyIds?: string[]) {
    setExporting(true);
    try {
      const all: Row[] = [];
      if (onlyIds) {
        for (let i = 0; i < onlyIds.length; i += 150) {
          const { data, error } = await build(false, onlyIds.slice(i, i + 150));
          if (error) throw error;
          all.push(...(data as Row[]));
        }
      } else
        for (let p = 0; p < 20; p++) {
          const { data, error } = await build().range(p * 1000, p * 1000 + 999);
          if (error) throw error;
          all.push(...(data as Row[]));
          if ((data as Row[]).length < 1000) break;
        }
      if (!all.length) {
        toast.error(tl("لا توجد سجلات مطابقة للتصدير"));
        return;
      }
      const headers = columns.map((c) => c.label);
      const rows = all.map((r) => columns.map((c) => plain(c, r)));
      const meta = {
        title,
        school: document.querySelector("[data-school-name]")?.textContent ?? undefined,
        filters: [...(scope?.year ? [`العام الدراسي: ${scope.year.name}`] : []), ...filterText()],
      };
      if (kind === "xlsx") exportXlsx(meta, headers, rows);
      else if (kind === "pdf") await exportPdf(meta, headers, rows);
      else printReport(meta, headers, rows);
      toast.success(`${tl("صُدّر")} ${all.length} ${tl("سجل")}`);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setExporting(false);
    }
  }

  const rows = q.data?.rows ?? [];
  for (const r of rows) names.current.set(r["id"], r["display_name"] || r["full_name"] || "");
  async function resolveIds(): Promise<string[]> {
    if (!selAll) return [...sel];
    const out: string[] = [];
    for (let p = 0; ; p++) {
      const { data, error } = await build(false, undefined, "id, full_name, display_name").range(
        p * 1000,
        p * 1000 + 999,
      );
      if (error) throw error;
      for (const r of data as Row[]) {
        out.push(r["id"]);
        names.current.set(r["id"], r["display_name"] || r["full_name"] || "");
      }
      if ((data as Row[]).length < 1000) break;
    }
    return out;
  }
  const isSel = (id: string) => selAll || sel.has(id);
  const toggle = (id: string) => {
    if (selAll) {
      setSelAll(false);
      setSel(new Set(rows.map((r) => r["id"]).filter((x) => x !== id)));
      return;
    }
    setSel((x) => {
      const n = new Set(x);
      if (n.has(id)) {
        n.delete(id);
      } else {
        n.add(id);
      }
      return n;
    });
  };
  const nameCell = (r: Row) =>
    person && caps?.view ? (
      <button
        type="button"
        className="text-start font-medium text-primary hover:underline"
        onClick={() => setOpenId(r["id"])}
      >
        {columns[0]?.render(r)}
      </button>
    ) : (
      columns[0]?.render(r)
    );
  const cell = (c: Column, i: number, r: Row) => (i === 0 ? nameCell(r) : c.render(r));
  const count = q.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const filtering = !!search || active.length > 0 || !!tagF;
  const selects = [
    ...(filters ?? []).map((f) =>
      f.multi ? (
        <MultiFilter
          key={f.key}
          f={f}
          schoolId={schoolId}
          value={fv[f.key] ?? ""}
          parent={f.cascade ? (fv[f.cascade.parent] ?? "") : ""}
          onChange={(v) => setFilter(f.key, v)}
        />
      ) : (
        <FilterSelect
          key={f.key}
          f={f}
          schoolId={schoolId}
          value={fv[f.key] ?? ""}
          onChange={(v) => setFilter(f.key, v)}
        />
      ),
    ),
    ...(multiTags && person && caps?.view
      ? [
          <MultiPick
            key="__tags"
            label={tl("الوسوم")}
            options={kindTags.map((t) => ({
              value: t.id,
              label: t.name + (t.active ? "" : ` (${tl("معطل")})`),
            }))}
            value={tagF}
            onChange={(v) => {
              setTagF(v);
              setPage(0);
            }}
            empty={tl("لا توجد وسوم بعد — أضفها من صفحة المدارس (قاموس الوسوم)")}
          />,
        ]
      : []),
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          {total.data ?? "…"}
        </span>
        <div className="ms-auto flex flex-wrap gap-2">
          {toolbar}
          {exportable && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={exporting || !count}
                onClick={() => doExport("xlsx")}
              >
                <FileSpreadsheet className="size-4" /> {tl("تنزيل Excel")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={exporting || !count}
                onClick={() => doExport("pdf")}
              >
                <FileDown className="size-4" /> {exporting ? tl("جارٍ التجهيز…") : tl("تنزيل PDF")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={exporting || !count}
                onClick={() => doExport("print")}
                title={tl("يفتح نافذة الطباعة في المتصفح")}
              >
                <Printer className="size-4" /> {tl("طباعة")}
              </Button>
            </>
          )}
          {canWrite && canCreate && (
            <Button size="sm" onClick={() => setEditing({ ...(defaults ?? {}) })}>
              <Plus className="size-4" /> {tl("إضافة")}
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2">
        <div className="relative min-w-0 basis-full lg:min-w-[22rem] lg:flex-1 lg:basis-auto">
          <Search className="absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-10 pe-9"
            placeholder={searchPlaceholder ?? `${tl("ابحث في")} ${title}…`}
            aria-label={`${tl("بحث في")} ${title}`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </div>
        {person && caps?.view && !multiTags && (
          <select
            aria-label={tl("الوسم")}
            disabled={kindTags.length === 0}
            title={
              kindTags.length === 0
                ? tl("لا توجد وسوم بعد — أضفها من صفحة المدارس (قاموس الوسوم)")
                : undefined
            }
            className={selectCls("w-full md:w-auto")}
            value={tagF}
            onChange={(e) => {
              setTagF(e.target.value);
              setPage(0);
            }}
          >
            <option value="">
              {kindTags.length === 0 ? tl("الوسوم: لا توجد بعد") : tl("الوسم: الكل")}
            </option>
            {kindTags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.active ? "" : ` (${tl("معطل")})`}
              </option>
            ))}
          </select>
        )}
        {selects.length > 0 && (
          <>
            <div className="hidden flex-wrap gap-2 md:flex">{selects}</div>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm" className="md:hidden">
                  <Filter className="size-4" /> {tl("الفلاتر")}
                  {active.length + (multiTags && tagF ? 1 : 0)
                    ? ` (${active.length + (multiTags && tagF ? 1 : 0)})`
                    : ""}
                </Button>
              </SheetTrigger>
              <SheetContent side="bottom" dir="rtl" className="space-y-3">
                <SheetHeader>
                  <SheetTitle>
                    {tl("فلاتر")} {title}
                  </SheetTitle>
                </SheetHeader>
                <div className="grid gap-2">{selects}</div>
                {(active.length > 0 || !!tagF) && (
                  <Button variant="ghost" onClick={clearAll}>
                    {tl("مسح الفلاتر")}
                  </Button>
                )}
              </SheetContent>
            </Sheet>
          </>
        )}
      </div>
      <div
        className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
        aria-live="polite"
      >
        <span>
          {q.isFetching && !q.isLoading ? tl("جارٍ التحديث…") : `${count} ${tl("نتيجة")}`}
        </span>
        {tagF && !multiTags && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-foreground">
            {tl("الوسم")}: {kindTags.find((t) => t.id === tagF)?.name}
          </span>
        )}
        {filterText().map((t) => (
          <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-foreground">
            {t}
          </span>
        ))}
        {filtering && (
          <button
            className="inline-flex items-center gap-1 text-primary hover:underline"
            onClick={clearAll}
          >
            <X className="size-3" /> {tl("مسح الفلاتر")}
          </button>
        )}
      </div>
      {selecting && (sel.size > 0 || selAll) && caps && (
        <BulkBar
          kind={person!.kind}
          schoolId={schoolId}
          caps={caps}
          tags={kindTags}
          count={sel.size}
          mode={selAll ? "all" : "ids"}
          total={count}
          pageCount={rows.length}
          onPage={() => {
            setSelAll(false);
            setSel((x) => new Set([...x, ...rows.map((r) => r["id"])]));
          }}
          onAll={() => setSelAll(true)}
          onClear={() => {
            setSel(new Set());
            setSelAll(false);
          }}
          resolveIds={resolveIds}
          nameOf={(id) => names.current.get(id)}
          onExport={(ids, kind) => doExport(kind, ids)}
        />
      )}
      {!person && selecting && (sel.size > 0 || selAll) && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-primary/5 p-2 text-sm"
          role="region"
          aria-label={tl("التحديد")}
        >
          <strong>
            {selAll ? `${tl("جميع النتائج")} (${count})` : `${sel.size} ${tl("محدد")}`}
          </strong>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSelAll(false);
              setSel((x) => new Set([...x, ...rows.map((r) => r["id"])]));
            }}
          >
            {tl("تحديد هذه الصفحة")} ({rows.length})
          </Button>
          {!selAll && count > rows.length && (
            <Button size="sm" variant="ghost" onClick={() => setSelAll(true)}>
              {tl("تحديد جميع النتائج")} ({count})
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSel(new Set());
              setSelAll(false);
            }}
          >
            {tl("إلغاء التحديد")}
          </Button>
          <div className="ms-auto flex items-center gap-2">
            <select
              aria-label={tl("صيغة التصدير")}
              className={selectCls()}
              value={selFmt}
              onChange={(e) => setSelFmt(e.target.value as typeof selFmt)}
            >
              <option value="xlsx">Excel</option>
              <option value="pdf">PDF</option>
              <option value="print">{tl("طباعة")}</option>
            </select>
            <Button
              size="sm"
              variant="outline"
              disabled={exporting}
              onClick={async () => {
                try {
                  await doExport(selFmt, await resolveIds());
                } catch (e) {
                  toast.error(arabicError(e));
                }
              }}
            >
              {tl("تصدير المحددين")}
            </Button>
          </div>
        </div>
      )}
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        filtering || (total.data ?? 0) > 0 ? (
          <EmptyState title={tl("لا نتائج مطابقة")} hint={tl("غيّر البحث أو امسح الفلاتر.")} />
        ) : (
          <EmptyState
            title={tl("لا توجد سجلات")}
            hint={canWrite ? tl("ابدأ بإضافة أول سجل.") : undefined}
          />
        )
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  {selecting && (
                    <TableHead className="w-8">
                      <input
                        type="checkbox"
                        aria-label={tl("تحديد هذه الصفحة")}
                        className="size-4 accent-primary"
                        checked={rows.length > 0 && rows.every((r) => isSel(r["id"]))}
                        onChange={(e) => {
                          setSelAll(false);
                          setSel((x) => {
                            const n = new Set(x);
                            for (const r of rows)
                              if (e.target.checked) {
                                n.add(r["id"]);
                              } else {
                                n.delete(r["id"]);
                              }
                            return n;
                          });
                        }}
                      />
                    </TableHead>
                  )}
                  {columns
                    .filter((c) => !c.exportOnly)
                    .map((c) => (
                      <TableHead key={c.label} className="text-start">
                        {c.label}
                      </TableHead>
                    ))}
                  {showTags && <TableHead className="text-start">{tl("الوسوم")}</TableHead>}
                  {(canWrite || extraActions) && (
                    <TableHead className="text-start">{tl("إجراءات")}</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r["id"]} data-state={isSel(r["id"]) ? "selected" : undefined}>
                    {selecting && (
                      <TableCell>
                        <input
                          type="checkbox"
                          aria-label={`${tl("تحديد")} ${names.current.get(r["id"]) ?? ""}`}
                          className="size-4 accent-primary"
                          checked={isSel(r["id"])}
                          onChange={() => toggle(r["id"])}
                        />
                      </TableCell>
                    )}
                    {columns.map((c, i) =>
                      c.exportOnly ? null : <TableCell key={c.label}>{cell(c, i, r)}</TableCell>,
                    )}
                    {showTags && <TableCell>{tagsCell(r)}</TableCell>}
                    {(canWrite || extraActions) && (
                      <TableCell className="whitespace-nowrap">
                        <Actions r={r} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="space-y-2 md:hidden">
            {rows.map((r) => (
              <li key={r["id"]} className="rounded-xl border bg-card p-3 text-sm">
                <div className="flex items-start gap-2 font-medium">
                  {selecting && (
                    <input
                      type="checkbox"
                      aria-label={`${tl("تحديد")} ${names.current.get(r["id"]) ?? ""}`}
                      className="mt-1 size-5 accent-primary"
                      checked={isSel(r["id"])}
                      onChange={() => toggle(r["id"])}
                    />
                  )}
                  <div className="min-w-0 flex-1">{nameCell(r)}</div>
                </div>
                <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  {columns.slice(1).map((c) => (
                    <div key={c.label} className="min-w-0">
                      <dt className="text-muted-foreground">{c.label}</dt>
                      <dd className="break-words">{c.render(r)}</dd>
                    </div>
                  ))}
                  {showTags && (
                    <div className="col-span-2">
                      <dt className="text-muted-foreground">{tl("الوسوم")}</dt>
                      <dd>{tagsCell(r)}</dd>
                    </div>
                  )}
                </dl>
                {(canWrite || extraActions) && (
                  <div className="mt-2 flex flex-wrap gap-1 border-t pt-2">
                    <Actions r={r} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="flex items-center justify-center gap-2 text-sm">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                {tl("السابق")}
              </Button>
              <span>
                {tl("صفحة")} {page + 1} {tl("من")} {pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages - 1}
                onClick={() => setPage(page + 1)}
              >
                {tl("التالي")}
              </Button>
            </div>
          )}
        </>
      )}
      {person && (
        <PersonCard kind={person.kind} id={openId} org={org} onClose={() => setOpenId(null)} />
      )}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent dir="rtl" className="max-h-[90vh] max-w-2xl gap-5 overflow-y-auto">
          <DialogHeader className="-mx-6 -mt-6 border-b bg-muted/30 px-6 py-4 text-start sm:text-start">
            <DialogTitle className="flex items-center gap-3 text-lg">
              <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                {editing?.["id"] ? <Pencil className="size-4" /> : <Plus className="size-4" />}
              </span>
              <span>
                {editing?.["id"] ? tl("تعديل") : tl("إضافة")} {title}
              </span>
            </DialogTitle>
            <DialogDescription className="pe-12 text-xs">
              {tl("أدخل البيانات ثم اضغط «حفظ». الحقول المميزة بعلامة")}{" "}
              <span className="text-destructive">*</span> {tl("مطلوبة")}.
            </DialogDescription>
          </DialogHeader>
          {editing && person && editing["id"] && caps?.tags_assign && (
            <div className="space-y-1.5 rounded-lg border p-3">
              <Label>
                {tl("الوسوم")}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  ({tl("تُحفظ فور الضغط")})
                </span>
              </Label>
              {kindTags.filter((t) => t.active).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {tl("لا توجد وسوم لهذا النوع بعد — أضفها من قسم «الوسوم» في القائمة الجانبية.")}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {kindTags
                    .filter(
                      (t) =>
                        t.active || rowTags.data?.get(editing["id"])?.some((x) => x.id === t.id),
                    )
                    .map((t) => {
                      const on = !!rowTags.data?.get(editing["id"])?.some((x) => x.id === t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => void setTag(editing["id"], t.id, !on)}
                          className={`rounded-full border-2 ${on ? "border-primary" : "border-transparent opacity-60 hover:opacity-100"}`}
                        >
                          <TagChip
                            t={{
                              name: (on ? "✓ " : "+ ") + t.name,
                              color: t.color,
                            }}
                          />
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          )}
          {editing &&
            !editing["id"] &&
            formExtra?.(
              (v) => {
                setEditing((e) => ({ ...(e ?? {}), ...v }));
                setFormKey((k) => k + 1);
              },
              () => {
                setEditing(null);
                void qc.invalidateQueries();
              },
            )}
          {editing && (
            <RecordForm
              key={formKey}
              fields={fields}
              schoolId={schoolId}
              initial={editing}
              onSubmit={(v, all) => save.mutate({ v, all: all ?? v })}
              submitting={save.isPending}
              onCancel={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );

  function Actions({ r }: { r: Row }) {
    return (
      <>
        {canWrite && onEdit && (
          <Button
            variant="ghost"
            size="icon"
            title={tl("تعديل")}
            aria-label={tl("تعديل")}
            onClick={() => onEdit(r)}
          >
            <Pencil className="size-4" />
          </Button>
        )}
        {extraActions?.(r)}
        {canWrite && !onEdit && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={tl("تعديل")}
            onClick={() => setEditing(r)}
          >
            <Pencil className="size-4" />
          </Button>
        )}
        {canDelete && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={tl("حذف")}
            onClick={async () => {
              if (
                await ask("تأكيد الحذف؟ لن يُحذف السجل إن كان مرتبطًا بسجلات أخرى.", {
                  destructive: true,
                  ok: tl("حذف"),
                })
              )
                del.mutate(r["id"]);
            }}
          >
            <Trash2 className="size-4 text-destructive" />
          </Button>
        )}
      </>
    );
  }
}

/** Plain text of a rendered cell (spans, fragments, arrays) so exports never drop values shown on screen. */
function nodeText(n: ReactNode): string {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(nodeText).join("");
  if (isValidElement(n)) {
    const ch = (n.props as { children?: ReactNode }).children;
    return typeof n.type === "string" || typeof n.type === "symbol" ? nodeText(ch) : "";
  }
  return "";
}

function FilterSelect({
  f,
  schoolId,
  value,
  onChange,
}: {
  f: FilterDef;
  schoolId: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const q = useOptions(
    f.remote?.table ?? "schools",
    f.remote?.label ?? "name",
    f.remote ? schoolId : null,
    f.remote?.filter,
    f.remote?.order,
  );
  const opts = f.options ?? q.data ?? [];
  return (
    <select
      aria-label={f.label}
      className={selectCls("w-full md:w-auto")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">
        {f.label}: {tl("الكل")}
      </option>
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Labels for active filter chips (remote options read from the same cached option queries). */
function useFilterLabels(filters: FilterDef[], schoolId: string) {
  const qc = useQueryClient();
  return (key: string, value: string) => {
    const f = filters.find((x) => x.key === key);
    if (!f) return value;
    const cached = qc
      .getQueriesData<{ value: string; label: string }[]>({
        queryKey: ["opts", f.remote?.table, schoolId],
      })
      .flatMap(([, d]) => d ?? []);
    const opts = f.options ?? cached;
    return opts.find((o) => o.value === value)?.label ?? value;
  };
}

/** Multi-select filter; with `cascade`, options are limited to rows under the chosen parent values and stale picks are dropped. */
function MultiFilter({
  f,
  schoolId,
  value,
  parent,
  onChange,
}: {
  f: FilterDef;
  schoolId: string;
  value: string;
  parent: string;
  onChange: (v: string) => void;
}) {
  const pc = f.cascade?.column;
  const q = useQuery({
    queryKey: ["opts", f.remote?.table, schoolId, "multi", pc, f.remote?.order],
    enabled: !!f.remote,
    queryFn: async () => {
      const { data, error } = await db
        .from(f.remote!.table)
        .select(`id, ${f.remote!.label}${pc ? `, ${pc}` : ""}`)
        .eq("school_id", schoolId)
        .order(f.remote!.order ?? f.remote!.label);
      if (error) throw error;
      return (data as Row[]).map((r) => ({
        value: r["id"] as string,
        label: String(r[f.remote!.label]),
        parent: pc ? (r[pc] as string) : undefined,
      }));
    },
  });
  const parents = parent.split(MULTI_SEP).filter(Boolean);
  const opts =
    f.options ??
    (q.data ?? []).filter((o) => !parents.length || (o.parent && parents.includes(o.parent)));
  const loaded = !!f.options || !!q.data;
  useEffect(() => {
    if (!loaded || !value) return;
    const keep = value.split(MULTI_SEP).filter((v) => opts.some((o) => o.value === v));
    if (keep.join(MULTI_SEP) !== value) onChange(keep.join(MULTI_SEP));
  }, [loaded, parent]); // eslint-disable-line react-hooks/exhaustive-deps
  return <MultiPick label={f.label} options={opts} value={value} onChange={onChange} />;
}

function MultiPick({
  label,
  options,
  value,
  onChange,
  empty,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  empty?: string;
}) {
  const chosen = new Set(value.split(MULTI_SEP).filter(Boolean));
  const set = (next: Set<string>) => onChange([...next].join(MULTI_SEP));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-10 w-full justify-between md:w-auto"
          aria-label={chosen.size ? `${label} (${chosen.size})` : label}
        >
          <span>
            {label}
            {chosen.size > 0 && (
              <span className="ms-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
                {chosen.size}
              </span>
            )}
          </span>
          <ChevronDown className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        dir="rtl"
        align="start"
        aria-label={label}
        className="w-64 max-w-[calc(100vw-2rem)] space-y-2 p-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">{label}</span>
          <Button size="sm" variant="ghost" disabled={!chosen.size} onClick={() => set(new Set())}>
            {tl("مسح التحديد")}
          </Button>
        </div>
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {options.map((o) => (
            <label
              key={o.value}
              className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted"
            >
              <input
                type="checkbox"
                className="mt-1 shrink-0"
                checked={chosen.has(o.value)}
                onChange={(e) => {
                  const n = new Set(chosen);
                  if (e.target.checked) n.add(o.value);
                  else n.delete(o.value);
                  set(n);
                }}
              />
              <bdi className="min-w-0 break-words">{o.label}</bdi>
            </label>
          ))}
          {!options.length && (
            <p className="text-sm text-muted-foreground">{empty ?? tl("لا توجد خيارات")}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
