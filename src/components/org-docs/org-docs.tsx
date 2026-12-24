import type React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CalendarRange,
  Download,
  FileText,
  Handshake,
  Mail,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  Printer,
  School,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession } from "@/lib/session";
import { rpc } from "@/components/hr/shared";
import { db } from "@/components/crud-page";
import { uploadObject } from "@/components/classroom-posts";
import { ask } from "@/components/confirm";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import {
  archiveDay,
  archiveDetails,
  filterArchive,
  recordCategory,
  recordType,
  type ArchiveRecord,
  type Con,
  type Doc,
} from "./archive-model";
import { RecordResponsible } from "@/components/school-responsibilities";
import { ATTACHMENT_ACCEPT, DOCUMENT_TYPES, SERVICE_TYPES, withSavedOption } from "./form-options";
import { useT, t as tt } from "@/i18n";
import { tw } from "@/i18n/ws28";

export type OrgDocsTab = "docs" | "contractors" | "archive";
type Tab = OrgDocsTab;
type Caps = {
  owner: boolean;
  schools: {
    id: string;
    name: string;
    view: boolean;
    create: boolean;
    edit: boolean;
    download: boolean;
  }[];
  group: { view: boolean; create: boolean; edit: boolean; download: boolean };
};

const STATUS: Record<string, [string, string]> = {
  valid: ["سارية", "bg-primary/10 text-primary"],
  expiring: ["تنتهي خلال 30 يومًا", "bg-accent text-accent-foreground"],
  expired: ["منتهية", "bg-destructive/10 text-destructive"],
  none: ["بلا تاريخ انتهاء", "bg-muted text-muted-foreground"],
};

function Badge({ s }: { s: string }) {
  const [l, c] = STATUS[s] ?? STATUS["none"]!;
  return <span className={`rounded-full px-2 py-0.5 text-xs ${c}`}>{tw(l)}</span>;
}

async function openOrgFile(id: string) {
  const { data: f } = await db.from("files").select("storage_path,name").eq("id", id).maybeSingle();
  const row = f as { storage_path: string; name: string } | null;
  if (!row) return void toast.error(tt("w28.939"));
  const { data, error } = await db.storage
    .from("rikaz-files")
    .createSignedUrl(row.storage_path, 60, { download: row.name });
  if (error || !data) return void toast.error(tt("w28.939"));
  window.open(data.signedUrl, "_blank", "noopener");
}

async function uploadDraft(org: string, school: string | null, file: File): Promise<string> {
  const d = await rpc<{ id: string; storage_path: string }[]>("od_draft_file", {
    _org: org,
    _school: school,
    _name: file.name,
    _mime: file.type,
    _size: file.size,
  });
  const rec = d[0]!;
  const r = await uploadObject(rec.storage_path, file, new AbortController().signal);
  if (r !== "ok") throw new Error(tt("w28.940"));
  return rec.id;
}

export function OrgDocsPage({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const tt = useT();
  const { active } = useSession();
  const org = active?.orgId ?? null;
  const caps = useQuery({
    queryKey: ["od-caps", org],
    enabled: !!org,
    queryFn: () => rpc<Caps>("od_caps", { _org: org }),
  });
  if (!org) return <EmptyState title={tt("w28.941")} />;
  if (caps.isLoading) return <LoadingState />;
  if (caps.error || !caps.data) return <ErrorState message={arabicError(caps.error)} />;
  const c = caps.data;
  const canView = c.owner || c.group.view || c.schools.some((s) => s.view);
  if (!canView) return <ForbiddenState />;
  return (
    <div dir="rtl">
      <PageHeader eyebrow={tt("w28.942")} title={tt("w28.943")} desc={tt("w28.944")} />
      <div
        role="tablist"
        aria-label={tt("w28.945")}
        className="mb-5 grid gap-2 rounded-2xl border bg-muted/40 p-1.5 sm:inline-grid sm:grid-cols-3"
      >
        {(
          [
            ["docs", tt("w28.946"), tt("w28.947"), FileText],
            ["contractors", tt("w28.948"), tt("w28.949"), Handshake],
            ["archive", tt("w28.950"), tt("w28.951"), Archive],
          ] as const
        ).map(([k, l, d, I]) => {
          const on = tab === k;
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(k)}
              className={`flex items-center gap-3 rounded-xl px-4 py-2.5 text-start transition-colors ${on ? "bg-card shadow-sm ring-1 ring-border" : "text-muted-foreground hover:bg-card/60"}`}
            >
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-lg ${on ? "bg-primary text-primary-foreground" : "bg-muted"}`}
              >
                <I className="size-4" aria-hidden />
              </span>
              <span>
                <span className={`block text-sm font-bold ${on ? "text-foreground" : ""}`}>
                  {l}
                </span>
                <span className="block text-xs text-muted-foreground">{d}</span>
              </span>
            </button>
          );
        })}
      </div>
      {tab === "docs" ? (
        <Docs org={org} caps={c} />
      ) : tab === "contractors" ? (
        <Contractors org={org} caps={c} />
      ) : (
        <ArchivePane org={org} />
      )}
    </div>
  );
}

function ArchiveButton({
  org,
  type,
  record,
}: {
  org: string;
  type: "docs" | "contractors";
  record: Doc | Con;
}) {
  const tt = useT();
  const qc = useQueryClient();
  const archive = useMutation({
    mutationFn: () => rpc("od_archive", { _org: org, _what: type, _id: record.id }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["od", org] });
      toast.success(tt("w28.952"));
    },
    onError: (error) => toast.error(arabicError(error)),
  });
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={archive.isPending}
      aria-label={tt("w28.953", { name: record.name })}
      onClick={async () => {
        if (await ask(tt("w28.954", { name: record.name }))) archive.mutate();
      }}
    >
      <Trash2 className="size-4" />
      <span className="sr-only">{tt("w28.955")}</span>
    </Button>
  );
}

const REPORT_FIELDS = [
  "النوع",
  "الاسم",
  "التصنيف",
  "تاريخ الأرشفة",
  "الحالة",
  "النطاق",
  "رقم الوثيقة",
  "جهة الإصدار",
  "تاريخ الإصدار",
  "تاريخ الانتهاء",
  "المدارس",
  "المسؤول",
  "الجوال",
  "البريد",
  "بداية السريان",
  "نهاية السريان",
  "شراكات مجتمعية",
  "الملاحظات",
  "المرفقات",
];

function ArchivePane({ org }: { org: string }) {
  const tt = useT();
  const [filters, setFilters] = useState({
    type: "",
    category: "",
    from: "",
    to: "",
  });
  const list = useQuery({
    queryKey: ["od", org, "archive"],
    queryFn: () => rpc<ArchiveRecord[]>("od_archive_list", { _org: org }),
  });
  if (list.isLoading) return <LoadingState />;
  if (list.error)
    return <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />;
  const records = list.data ?? [];
  const categories = [
    ...new Set(
      records.filter((r) => !filters.type || r.record_type === filters.type).map(recordCategory),
    ),
  ].sort((a, b) => a.localeCompare(b, "ar"));
  const rows = filterArchive(records, filters);
  const report = (format: "excel" | "pdf" | "print") => {
    const meta = {
      title: tt("w28.956"),
      filters: [
        filters.category,
        filters.from && tt("w28.686", { from: filters.from }),
        filters.to && tt("w28.687", { to: filters.to }),
      ].filter(Boolean),
    };
    const data = rows.map((r) => {
      const details = new Map(archiveDetails(r));
      return [
        recordType(r),
        r.name,
        recordCategory(r),
        archiveDay(r),
        STATUS[r.status] ? tw(STATUS[r.status]![0]) : "—",
        ...REPORT_FIELDS.slice(5).map((k) => details.get(k) ?? ""),
      ];
    });
    if (format === "excel") return exportXlsx(meta, REPORT_FIELDS.map(tw), data);
    if (format === "pdf") return exportPdf(meta, REPORT_FIELDS.map(tw), data);
    return printReport(meta, REPORT_FIELDS.map(tw), data);
  };
  return (
    <section aria-label={tt("w28.950")} className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          {tt("w28.70")}
          <select
            className={selectCls()}
            value={filters.type}
            onChange={(e) => setFilters({ ...filters, type: e.target.value, category: "" })}
          >
            <option value="">{tt("w28.355")}</option>
            <option value="docs">{tt("w28.957")}</option>
            <option value="contractors">{tt("w28.948")}</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          {tt("w28.958")}
          <select
            className={selectCls()}
            value={filters.category}
            onChange={(e) => setFilters({ ...filters, category: e.target.value })}
          >
            <option value="">{tt("w28.959")}</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          {tt("w28.960")}
          <Input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          {tt("w28.961")}
          <Input
            type="date"
            min={filters.from || undefined}
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </label>
        <div className="flex flex-wrap gap-1 sm:ms-auto">
          <Button
            size="sm"
            variant="outline"
            disabled={!rows.length}
            onClick={() => report("excel")}
          >
            <Download className="size-4" />
            Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!rows.length}
            onClick={() => void report("pdf")}
          >
            <FileText className="size-4" />
            PDF
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!rows.length}
            onClick={() => report("print")}
          >
            <Printer className="size-4" />
            {tt("w28.691")}
          </Button>
        </div>
      </div>
      {!rows.length ? (
        <EmptyState title={records.length ? tt("w28.962") : tt("w28.963")} />
      ) : (
        rows.map((r) => {
          const files =
            r.record_type === "docs"
              ? r.file_id
                ? [{ id: r.file_id, name: r.file_name ?? tt("w28.964") }]
                : []
              : r.files;
          return (
            <details key={`${r.record_type}:${r.id}`} className="rounded-lg border bg-card">
              <summary className="cursor-pointer p-3">
                <strong>{r.name}</strong>
                <span className="ms-3 break-words text-sm text-muted-foreground">
                  {recordType(r)} · {recordCategory(r)} · <bdi>{archiveDay(r)}</bdi>
                </span>
              </summary>
              <div className="space-y-3 border-t p-3">
                <Badge s={r.status} />
                <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  {archiveDetails(r).map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="break-words">{value || "—"}</dd>
                    </div>
                  ))}
                </dl>
                {r.can_download && files.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {files.map((f) => (
                      <Button
                        key={f.id}
                        size="sm"
                        variant="outline"
                        onClick={() => openOrgFile(f.id)}
                      >
                        <Download className="size-4" />
                        {f.name}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            </details>
          );
        })
      )}
    </section>
  );
}

function Filters({
  caps,
  q,
  setQ,
  school,
  setSchool,
  status,
  setStatus,
}: {
  caps: Caps;
  q: string;
  setQ: (v: string) => void;
  school: string;
  setSchool: (v: string) => void;
  status: string;
  setStatus: (v: string) => void;
}) {
  const tt = useT();
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      <div className="relative min-w-56 flex-1">
        <Search className="absolute end-2 top-2.5 size-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tt("w28.965")} />
      </div>
      <select
        className={selectCls()}
        value={school}
        onChange={(e) => setSchool(e.target.value)}
        aria-label={tt("w28.757")}
      >
        <option value="">{tt("w28.966")}</option>
        {caps.schools
          .filter((s) => s.view)
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
      </select>
      <select
        className={selectCls()}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
        aria-label={tt("w28.63")}
      >
        <option value="">{tt("w28.64")}</option>
        {Object.entries(STATUS).map(([k, [l]]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

function Docs({ org, caps }: { org: string; caps: Caps }) {
  const tt = useT();
  const [q, setQ] = useState("");
  const [school, setSchool] = useState("");
  const [status, setStatus] = useState("");
  const [edit, setEdit] = useState<Partial<Doc> | null>(null);
  const list = useQuery({
    queryKey: ["od", org, "docs", q, school, status],
    queryFn: () =>
      rpc<Doc[]>("od_list", {
        _org: org,
        _what: "docs",
        _q: q || null,
        _school: school || null,
        _status: status || null,
      }),
  });
  const can = (a: "create" | "edit" | "download", sid: string | null) =>
    caps.owner || (sid ? !!caps.schools.find((s) => s.id === sid)?.[a] : caps.group[a]);
  const canCreate = caps.owner || caps.group.create || caps.schools.some((s) => s.create);
  return (
    <div>
      <div className="mb-3 flex justify-end">
        {canCreate && (
          <Button size="sm" onClick={() => setEdit({})}>
            <Plus className="size-4" />
            {tt("w28.967")}
          </Button>
        )}
      </div>
      <Filters {...{ caps, q, setQ, school, setSchool, status, setStatus }} />
      {edit && (
        <DocForm
          key={edit.id ?? "new"}
          org={org}
          caps={caps}
          init={edit}
          close={() => setEdit(null)}
        />
      )}
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} />
      ) : !list.data?.length ? (
        <EmptyState title={tt("w28.968")} hint={tt("w28.969")} />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-start">
              <tr>
                {[
                  tt("w28.70"),
                  tt("w28.970"),
                  tt("w28.971"),
                  tt("w28.931"),
                  tt("w28.60"),
                  tt("w28.972"),
                  tt("w28.973"),
                  tt("w28.63"),
                  tt("w28.364"),
                  "",
                ].map((h) => (
                  <th key={h} className="p-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.data.map((d) => (
                <tr key={d.id} className="border-t">
                  <td className="p-2">{d.kind}</td>
                  <td className="p-2 font-medium">{d.name}</td>
                  <td className="p-2">{d.doc_no ?? "—"}</td>
                  <td className="p-2">{d.issuer ?? "—"}</td>
                  <td className="p-2">{d.school ?? tt("w28.929")}</td>
                  <td className="p-2">{d.issued_on ?? "—"}</td>
                  <td className="p-2">{d.expires_on ?? "—"}</td>
                  <td className="p-2">
                    <Badge s={d.status} />
                  </td>
                  <td className="p-2">{d.responsible ?? "—"}</td>
                  <td className="flex gap-1 p-2">
                    {d.file_id && can("download", d.school_id) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openOrgFile(d.file_id!)}
                        aria-label={tt("w28.974")}
                      >
                        <Download className="size-4" />
                      </Button>
                    )}
                    {can("edit", d.school_id) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEdit(d)}
                        aria-label={tt("w28.249")}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    )}
                    {can("edit", d.school_id) && <ArchiveButton org={org} type="docs" record={d} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DocForm({
  org,
  caps,
  init,
  close,
}: {
  org: string;
  caps: Caps;
  init: Partial<Doc>;
  close: () => void;
}) {
  const tt = useT();
  const qc = useQueryClient();
  const action = init.id ? "edit" : "create";
  const scopes = [
    ...(caps.owner || caps.group[action] ? [["", tt("w28.975")]] : []),
    ...caps.schools.filter((s) => caps.owner || s[action]).map((s) => [s.id, s.name]),
  ];
  const [f, setF] = useState({
    kind: init.kind ?? "",
    name: init.name ?? "",
    doc_no: init.doc_no ?? "",
    issuer: init.issuer ?? "",
    issued_on: init.issued_on ?? "",
    expires_on: init.expires_on ?? "",
    school_id: init.id ? (init.school_id ?? "") : (scopes[0]?.[0] ?? ""),
  });
  const [file, setFile] = useState<File | null>(null);
  const [resp, setResp] = useState({
    id: init.responsible_user ?? null,
    name: init.responsible ?? null,
  });
  const save = useMutation({
    mutationFn: async () => {
      const fid = file ? await uploadDraft(org, f.school_id || null, file) : null;
      return rpc("od_save_doc", {
        _org: org,
        _p: {
          ...f,
          id: init.id ?? null,
          file_id: fid ?? init.file_id ?? null,
          issued_on: f.issued_on || null,
          expires_on: f.expires_on || null,
        },
      });
    },
    onSuccess: () => {
      toast.success(tt("w28.976"));
      qc.invalidateQueries({ queryKey: ["od", org] });
      close();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="mb-4 rounded-lg border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!save.isPending) save.mutate();
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-bold">{init.id ? tt("w28.977") : tt("w28.978")}</h3>
        <Button type="button" size="sm" variant="ghost" onClick={close} aria-label={tt("w28.86")}>
          <X className="size-4" />
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="od-kind">{tt("w28.979")}</Label>
          <select
            id="od-kind"
            className={selectCls("w-full")}
            value={f.kind}
            onChange={set("kind")}
            required
          >
            <option value="" disabled>
              {tt("w28.980")}
            </option>
            {withSavedOption(DOCUMENT_TYPES, init.kind).map((k) => (
              <option key={k} value={k}>
                {tw(k)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="od-name">{tt("w28.981")}</Label>
          <Input id="od-name" value={f.name} onChange={set("name")} required minLength={2} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="od-no">{tt("w28.982")}</Label>
          <Input id="od-no" value={f.doc_no} onChange={set("doc_no")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="od-issuer">{tt("w28.983")}</Label>
          <Input id="od-issuer" value={f.issuer} onChange={set("issuer")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="od-issued">{tt("w28.932")}</Label>
          <Input id="od-issued" type="date" value={f.issued_on} onChange={set("issued_on")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="od-expires">{tt("w28.933")}</Label>
          <Input id="od-expires" type="date" value={f.expires_on} onChange={set("expires_on")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="od-scope">{tt("w28.60")}</Label>
          <select
            id="od-scope"
            className={selectCls()}
            value={f.school_id}
            onChange={set("school_id")}
          >
            {scopes.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="od-file">{tt("w28.984")}</Label>
          <Input
            id="od-file"
            type="file"
            accept={ATTACHMENT_ACCEPT}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {init.file_name && !file && (
            <p className="mt-1 text-xs text-muted-foreground">
              <FileText className="inline size-3" /> {init.file_name}
            </p>
          )}
        </div>
      </div>
      {caps.owner && init.id && (
        <div className="mt-3">
          <RecordResponsible
            kind="doc"
            id={init.id}
            school={init.school_id ?? null}
            org={org}
            userId={resp.id}
            name={resp.name}
            onSaved={() => {
              void qc.invalidateQueries({ queryKey: ["od", org] });
              void rpc<Doc[]>("od_list", {
                _org: org,
                _what: "docs",
                _q: init.name ?? null,
              }).then((r) => {
                const x = r.find((d) => d.id === init.id);
                setResp({
                  id: x?.responsible_user ?? null,
                  name: x?.responsible ?? null,
                });
              });
            }}
          />
        </div>
      )}
      <div className="mt-3 flex justify-end">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? tt("w28.54") : tt("w28.985")}
        </Button>
      </div>
    </form>
  );
}

function Contractors({ org, caps }: { org: string; caps: Caps }) {
  const tt = useT();
  const [q, setQ] = useState("");
  const [school, setSchool] = useState("");
  const [status, setStatus] = useState("");
  const [edit, setEdit] = useState<Partial<Con> | null>(null);
  const list = useQuery({
    queryKey: ["od", org, "contractors", q, school, status],
    queryFn: () =>
      rpc<Con[]>("od_list", {
        _org: org,
        _what: "contractors",
        _q: q || null,
        _school: school || null,
        _status: status || null,
      }),
  });
  const all = (a: "edit" | "download", ids: string[]) =>
    caps.owner || ids.every((id) => caps.schools.find((s) => s.id === id)?.[a]);
  const any = (a: "download", ids: string[]) =>
    caps.owner || ids.some((id) => caps.schools.find((s) => s.id === id)?.[a]);
  return (
    <div>
      <div className="mb-3 flex justify-end">
        {(caps.owner || caps.schools.some((s) => s.create)) && !edit && (
          <Button size="sm" onClick={() => setEdit({})}>
            <Plus className="size-4" />
            {tt("w28.986")}
          </Button>
        )}
      </div>
      {edit && (
        <ConForm
          key={edit.id ?? "new"}
          org={org}
          caps={caps}
          init={edit}
          close={() => setEdit(null)}
        />
      )}
      <Filters {...{ caps, q, setQ, school, setSchool, status, setStatus }} />
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} />
      ) : !list.data?.length ? (
        <EmptyState title={tt("w28.987")} hint={tt("w28.988")} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.data.map((c) => (
            <article key={c.id} className="flex flex-col rounded-2xl border bg-card p-4 shadow-sm">
              <div className="mb-3 flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Handshake className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="font-bold">{c.name}</h3>
                    {c.community_partner && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                        <ShieldCheck className="size-3.5" aria-hidden />
                        {tt("w28.937")}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{c.service}</p>
                </div>
                <Badge s={c.status} />
              </div>
              <dl className="grid gap-1.5 text-sm">
                {c.contact_name && (
                  <div className="flex items-center gap-2">
                    <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <dt className="sr-only">{tt("w28.364")}</dt>
                    <dd>{c.contact_name}</dd>
                  </div>
                )}
                {c.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <dt className="sr-only">{tt("w28.387")}</dt>
                    <dd dir="ltr">{c.phone}</dd>
                  </div>
                )}
                {c.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <dt className="sr-only">{tt("w28.388")}</dt>
                    <dd dir="ltr" className="truncate">
                      {c.email}
                    </dd>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <CalendarRange className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <dt className="sr-only">{tt("w28.989")}</dt>
                  <dd>
                    {c.starts_on ?? "—"} ← {c.ends_on ?? "—"}
                  </dd>
                </div>
                <div className="flex items-start gap-2">
                  <School className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <dt className="sr-only">{tt("w28.934")}</dt>
                  <dd className="flex flex-wrap gap-1">
                    {c.schools.map((s) => (
                      <span key={s} className="rounded-md bg-muted px-1.5 py-0.5 text-xs">
                        {s}
                      </span>
                    ))}
                  </dd>
                </div>
              </dl>
              {(c.files.length > 0 || all("edit", c.school_ids)) && (
                <div className="mt-3 flex flex-wrap gap-1 border-t pt-3">
                  {any("download", c.school_ids) &&
                    c.files.map((f) => (
                      <Button
                        key={f.id}
                        size="sm"
                        variant="outline"
                        onClick={() => openOrgFile(f.id)}
                      >
                        <Download className="size-3" />
                        {f.name}
                      </Button>
                    ))}
                  {all("edit", c.school_ids) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ms-auto"
                      onClick={() => setEdit(c)}
                    >
                      <Pencil className="size-4" />
                      {tt("w28.249")}
                    </Button>
                  )}
                  {all("edit", c.school_ids) && (
                    <ArchiveButton org={org} type="contractors" record={c} />
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function ConForm({
  org,
  caps,
  init,
  close,
}: {
  org: string;
  caps: Caps;
  init: Partial<Con>;
  close: () => void;
}) {
  const tt = useT();
  const qc = useQueryClient();
  const action = init.id ? "edit" : "create";
  const [f, setF] = useState({
    name: init.name ?? "",
    service: init.service ?? "",
    contact_name: init.contact_name ?? "",
    phone: init.phone ?? "",
    email: init.email ?? "",
    starts_on: init.starts_on ?? "",
    ends_on: init.ends_on ?? "",
    notes: init.notes ?? "",
  });
  const [partner, setPartner] = useState(!!init.community_partner);
  const [schools, setSchools] = useState<string[]>(init.school_ids ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [tried, setTried] = useState(false);
  const problems = [
    ...(f.name.trim().length < 2 ? [tt("w28.990")] : []),
    ...(f.service.trim().length < 2 ? [tt("w28.991")] : []),
    ...(!schools.length ? [tt("w28.992")] : []),
    ...(f.starts_on && f.ends_on && f.ends_on < f.starts_on ? [tt("w28.993")] : []),
  ];
  const save = useMutation({
    mutationFn: async () => {
      const ids = [...(init.files ?? []).map((x) => x.id)];
      for (const file of files) ids.push(await uploadDraft(org, schools[0] ?? null, file));
      return rpc("od_save_contractor", {
        _org: org,
        _p: {
          ...f,
          id: init.id ?? null,
          school_ids: schools,
          file_ids: ids,
          community_partner: partner,
          starts_on: f.starts_on || null,
          ends_on: f.ends_on || null,
        },
      });
    },
    onSuccess: () => {
      toast.success(tt("w28.994"));
      void qc.invalidateQueries({ queryKey: ["od", org] });
      close();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const pickable = caps.schools.filter((s) => caps.owner || s[action]);
  return (
    <form
      className="mb-5 space-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!problems.length) save.mutate();
      }}
    >
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <Handshake className="size-5" aria-hidden />
        </span>
        <div className="flex-1">
          <h3 className="font-bold">{init.id ? tt("w28.995") : tt("w28.996")}</h3>
          <p className="text-xs text-muted-foreground">{tt("w28.997")}</p>
        </div>
        <Button type="button" size="icon" variant="ghost" onClick={close} aria-label={tt("w28.86")}>
          <X className="size-4" />
        </Button>
      </div>
      <Section title={tt("w28.998")}>
        <div className="space-y-1">
          <Label htmlFor="oc-n">{tt("w28.999")}</Label>
          <Input id="oc-n" value={f.name} onChange={set("name")} placeholder={tt("w28.1000")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="oc-s">{tt("w28.1001")}</Label>
          <select
            id="oc-s"
            className={selectCls("w-full")}
            value={f.service}
            onChange={set("service")}
          >
            <option value="" disabled>
              {tt("w28.991")}
            </option>
            {withSavedOption(SERVICE_TYPES, init.service).map((k) => (
              <option key={k} value={k}>
                {tw(k)}
              </option>
            ))}
          </select>
        </div>
      </Section>
      <Section title={tt("w28.584")}>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="oc-c">{tt("w28.1002")}</Label>
          <Input id="oc-c" value={f.contact_name} onChange={set("contact_name")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="oc-p">{tt("w28.387")}</Label>
          <Input
            id="oc-p"
            value={f.phone}
            onChange={set("phone")}
            dir="ltr"
            inputMode="tel"
            placeholder="05xxxxxxxx"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="oc-e">{tt("w28.388")}</Label>
          <Input
            id="oc-e"
            type="email"
            value={f.email}
            onChange={set("email")}
            dir="ltr"
            placeholder="name@example.com"
          />
        </div>
      </Section>
      <Section title={tt("w28.1003")}>
        <div className="space-y-1">
          <Label htmlFor="oc-sd">{tt("w28.1004")}</Label>
          <Input id="oc-sd" type="date" value={f.starts_on} onChange={set("starts_on")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="oc-ed">{tt("w28.1005")}</Label>
          <Input id="oc-ed" type="date" value={f.ends_on} onChange={set("ends_on")} />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <span className="text-sm font-medium">{tt("w28.1006")}</span>
          <label
            htmlFor="oc-f"
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed bg-muted/30 p-3 text-sm hover:bg-muted/60"
          >
            <Paperclip className="size-5 text-primary" aria-hidden />
            <span className="flex-1">
              {files.length ? files.map((x) => x.name).join(tt("w28.443")) : tt("w28.1007")}
            </span>
            <span className="text-xs text-muted-foreground">{tt("w28.1008")}</span>
          </label>
          <input
            id="oc-f"
            type="file"
            multiple
            className="sr-only"
            accept={ATTACHMENT_ACCEPT}
            onChange={(e) => setFiles([...(e.target.files ?? [])])}
          />
          {!!init.files?.length && (
            <p className="text-xs text-muted-foreground">
              <FileText className="inline size-3" /> {tt("w28.1009")}{" "}
              {init.files.map((x) => x.name).join(tt("w28.443"))}
            </p>
          )}
        </div>
      </Section>
      <fieldset className="rounded-xl border p-3">
        <legend className="px-1 text-sm font-semibold">{tt("w28.1010")}</legend>
        <div className="flex flex-wrap gap-2">
          {pickable.map((s) => {
            const on = schools.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setSchools(on ? schools.filter((x) => x !== s.id) : [...schools, s.id])
                }
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="space-y-1">
        <Label htmlFor="oc-no">{tt("w28.1011")}</Label>
        <Textarea id="oc-no" rows={2} value={f.notes} onChange={set("notes")} />
      </div>
      <label
        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${partner ? "border-primary bg-primary/5" : ""}`}
      >
        <input
          type="checkbox"
          className="mt-1 size-4 accent-primary"
          checked={partner}
          onChange={(e) => setPartner(e.target.checked)}
        />
        <span className="flex-1">
          <span className="flex items-center gap-1.5 font-semibold">
            {tt("w28.937")} {partner && <ShieldCheck className="size-4 text-primary" aria-hidden />}
          </span>
        </span>
      </label>
      {tried && problems.length > 0 && (
        <ul
          role="alert"
          className="list-inside list-disc rounded-md bg-destructive/10 p-2 text-sm text-destructive"
        >
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? tt("w28.54") : tt("w28.985")}
        </Button>
        <Button type="button" variant="outline" onClick={close}>
          {tt("w28.57")}
        </Button>
      </div>
    </form>
  );
}
