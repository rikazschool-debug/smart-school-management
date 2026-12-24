import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { HrPageTop } from "@/components/hr/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Download, FileText, Plus, Settings2, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
  Section,
} from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession } from "@/lib/session";
import { useT } from "@/i18n";
import { lab } from "@/i18n/ws17";
import { exportPdf, exportXlsx } from "@/lib/export";
import { rpc, type HrEmp } from "@/components/hr/shared";
import { KIND } from "@/components/hr/contracts-shared";
import {
  D_STATUS,
  DocDetailPanel,
  DocStatus,
  DocUploadForm,
  type DocRow,
  type DocType,
} from "@/components/hr/documents";

type Caps = {
  enabled: boolean;
  types_admin: boolean;
  caps: Record<
    "view" | "sensitive" | "upload" | "review" | "download" | "export" | "settings",
    boolean
  >;
  schools: { id: string; name: string }[];
};
type Search = { d?: string; types?: string; up?: string };

export const Route = createFileRoute("/_authenticated/app/hr_/documents")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const o: Search = {};
    if (typeof s["d"] === "string") o.d = s["d"] as string;
    if (s["types"]) o.types = "1";
    if (s["up"]) o.up = "1";
    return o;
  },
  head: () => ({
    meta: [
      { title: "مستندات الموظفين — الموارد البشرية — ركاز" },
      {
        name: "description",
        content: "مستندات الموظفين ومتطلباتها ومراجعتها وتنبيهات انتهائها.",
      },
      { property: "og:title", content: "مستندات الموظفين — ركاز" },
      { property: "og:description", content: "مركز مستندات الموظفين في ركاز." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const t = useT();
  const { active } = useSession();
  const org = active?.orgId ?? null;
  const caps = useQuery({
    queryKey: ["hr-d-caps", org],
    enabled: !!org,
    queryFn: () => rpc<Caps>("hr_doc_caps", { _org: org }),
  });
  if (!active) return null;
  const k = caps.data;
  return (
    <>
      <HrPageTop title={t("hr.doc.routeTitle")} desc={t("hr.doc.pageDesc")} />
      {caps.isLoading ? (
        <LoadingState />
      ) : caps.error ? (
        <ErrorState message={arabicError(caps.error)} onRetry={() => caps.refetch()} />
      ) : !k!.enabled ? (
        <SectionLocked />
      ) : !(k!.caps.view || k!.types_admin) ? (
        <ForbiddenState />
      ) : (
        <Workspace org={org!} k={k!} />
      )}
    </>
  );
}

function Workspace({ org, k }: { org: string; k: Caps }) {
  const t = useT();
  const s = Route.useSearch();
  const nav = useNavigate({ from: "/app/hr/documents" });
  const [f, setF] = useState({
    q: "",
    school: "",
    type: "",
    status: "",
    expiring: "",
  });
  const types = useQuery({
    queryKey: ["hr-doc-types", org],
    queryFn: () => rpc<DocType[]>("hr_doc_types_list", { _org: org }),
  });
  const list = useQuery({
    queryKey: ["hr-docs", org, f],
    enabled: k.caps.view,
    queryFn: () =>
      rpc<DocRow[]>("hr_doc_list", {
        _org: org,
        _f: Object.fromEntries(Object.entries(f).filter(([, v]) => v)),
      }),
  });
  const rows = list.data ?? [];
  const set = (key: keyof typeof f, v: string) => setF((x) => ({ ...x, [key]: v }));
  const exp = (kind: "xlsx" | "pdf") => {
    const headers = [
      t("hr.doc.th.employee"),
      t("hr.doc.th.no"),
      t("hr.doc.th.school"),
      t("hr.doc.th.type"),
      t("hr.doc.th.status"),
      t("hr.doc.th.docNo"),
      t("hr.doc.th.expiry"),
    ];
    const data = rows.map((r) => [
      r.employee,
      r.employee_no,
      r.school ?? "",
      r.type,
      lab(t, "hr.doc.st." + r.status, D_STATUS[r.status] ?? r.status),
      r.current?.doc_no ?? "",
      r.current?.expires_on ?? "",
    ]);
    const meta = {
      title: t("hr.doc.routeTitle"),
      filters: [
        f.status ? lab(t, "hr.doc.st." + f.status, D_STATUS[f.status]!) : "",
        f.expiring ? t("hr.doc.expiringFilter", { n: f.expiring }) : "",
        f.q ? t("hr.doc.searchFilter", { q: f.q }) : "",
      ].filter(Boolean),
    };
    return kind === "xlsx" ? exportXlsx(meta, headers, data) : exportPdf(meta, headers, data);
  };
  const kpi = (st: string) => rows.filter((r) => r.status === st).length;
  return (
    <div className="space-y-4">
      {k.caps.view && (
        <div className="grid gap-2 rounded-xl border bg-card p-3 sm:flex sm:flex-wrap sm:items-center">
          <Input
            aria-label={t("hr.c.search")}
            placeholder={t("hr.doc.searchPh")}
            className="w-full sm:w-56"
            value={f.q}
            onChange={(e) => set("q", e.target.value)}
          />
          <select
            aria-label={t("hr.c.school")}
            className={selectCls("w-full sm:w-40")}
            value={f.school}
            onChange={(e) => set("school", e.target.value)}
          >
            <option value="">{t("hr.doc.allSchools")}</option>
            {k.schools.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <select
            aria-label={t("hr.doc.th.type")}
            className={selectCls("w-full sm:w-40")}
            value={f.type}
            onChange={(e) => set("type", e.target.value)}
          >
            <option value="">{t("hr.doc.allTypes")}</option>
            {(types.data ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <select
            aria-label={t("hr.c.status")}
            className={selectCls("w-full sm:w-48")}
            value={f.status}
            onChange={(e) => set("status", e.target.value)}
          >
            <option value="">{t("hr.doc.allStatuses")}</option>
            {["missing", "under_review", "accepted", "rejected", "expired"].map((x) => (
              <option key={x} value={x}>
                {lab(t, "hr.doc.st." + x, D_STATUS[x])}
              </option>
            ))}
          </select>
          <select
            aria-label={t("hr.doc.expiryAria")}
            className={selectCls("w-full sm:w-44")}
            value={f.expiring}
            onChange={(e) => set("expiring", e.target.value)}
          >
            <option value="">{t("hr.doc.allDates")}</option>
            <option value="30">{t("hr.doc.expWithin", { n: 30 })}</option>
            <option value="60">{t("hr.doc.expWithin", { n: 60 })}</option>
            <option value="90">{t("hr.doc.expWithin", { n: 90 })}</option>
          </select>
          <span className="hidden flex-1 sm:block" />
          <div className="flex flex-wrap gap-2">
            {k.caps.export && rows.length > 0 && (
              <>
                <Button variant="outline" size="sm" onClick={() => exp("xlsx")}>
                  <Download className="size-4" />
                  Excel
                </Button>
                <Button variant="outline" size="sm" onClick={() => exp("pdf")}>
                  <FileText className="size-4" />
                  PDF
                </Button>
              </>
            )}
            {k.types_admin && (
              <Button variant="outline" size="sm" onClick={() => nav({ search: { types: "1" } })}>
                <Settings2 className="size-4" />
                {t("hr.doc.typesBtn")}
              </Button>
            )}
            {k.caps.upload && (
              <Button size="sm" onClick={() => nav({ search: { up: "1" } })}>
                <Upload className="size-4" />
                {t("hr.doc.uploadBtn")}
              </Button>
            )}
          </div>
        </div>
      )}
      {s.types && (
        <TypesEditor org={org} types={types.data ?? []} onClose={() => nav({ search: {} })} />
      )}
      {s.up && (
        <NewUpload
          org={org}
          types={(types.data ?? []).filter((t) => t.is_active)}
          onClose={() => nav({ search: {} })}
        />
      )}
      {s.d && <DocDetailPanel id={s.d} org={org} onClose={() => nav({ search: {} })} />}
      {k.caps.view && !list.isLoading && !list.error && rows.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(["missing", "under_review", "rejected", "expired"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => set("status", st)}
              className="rounded-xl border bg-card p-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className={"block text-2xl font-bold " + (kpi(st) ? "text-warning" : "")}>
                {kpi(st)}
              </span>
              <span className="block text-xs text-muted-foreground">
                {lab(t, "hr.doc.st." + st, D_STATUS[st])}
              </span>
            </button>
          ))}
        </div>
      )}
      {!k.caps.view ? null : list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : !rows.length ? (
        <EmptyState
          title={t("hr.doc.emptyTitle")}
          hint={(types.data ?? []).length ? t("hr.doc.hintHave") : t("hr.doc.hintNone")}
        />
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {rows.map((r) => (
            <li key={(r.id ?? "m") + r.employee_id + r.type_id}>
              <div className="flex h-full flex-col gap-1 rounded-xl border bg-card p-3 text-sm">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{r.employee}</span>
                  <DocStatus s={r.status} />
                </span>
                <span className="text-xs text-muted-foreground">
                  <bdi dir="ltr">{r.employee_no}</bdi>
                  {r.school ? ` · ${r.school}` : ""} · {r.type}
                  {r.confidential ? t("hr.doc.confidentialMark") : ""}
                </span>
                {r.current?.expires_on && (
                  <span className="text-xs text-muted-foreground">
                    {t("hr.doc.expiresPrefix")} <bdi dir="ltr">{r.current.expires_on}</bdi>
                  </span>
                )}
                {r.id ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mt-auto self-start"
                    onClick={() => nav({ search: { d: r.id! } })}
                  >
                    {t("hr.doc.detailsBtn")}
                  </Button>
                ) : (
                  k.caps.upload && <UploadMissing org={org} r={r} types={types.data ?? []} />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function UploadMissing({ org, r, types }: { org: string; r: DocRow; types: DocType[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const dt = types.find((x) => x.id === r.type_id);
  if (!dt) return null;
  return open ? (
    <DocUploadForm
      org={org}
      type={dt}
      employeeId={r.employee_id}
      onDone={() => {
        setOpen(false);
        qc.invalidateQueries({ queryKey: ["hr-docs"] });
      }}
      onCancel={() => setOpen(false)}
    />
  ) : (
    <Button
      size="sm"
      variant="outline"
      className="mt-auto self-start"
      onClick={() => setOpen(true)}
    >
      <Upload className="size-4" />
      {t("hr.doc.upload")}
    </Button>
  );
}

function NewUpload({
  org,
  types,
  onClose,
}: {
  org: string;
  types: DocType[];
  onClose: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [emp, setEmp] = useState("");
  const [type, setType] = useState("");
  const emps = useQuery({
    queryKey: ["hr-emps-docs", org],
    queryFn: () => rpc<HrEmp[]>("hr_employee_list", { _org: org }),
  });
  const dt = types.find((x) => x.id === type);
  return (
    <Section title={t("hr.doc.newUploadTitle")}>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <Label htmlFor="nu-e">{t("hr.doc.employeeLbl")}</Label>
          <select
            id="nu-e"
            className={selectCls("w-full")}
            value={emp}
            onChange={(e) => setEmp(e.target.value)}
          >
            <option value="">{t("hr.doc.pick")}</option>
            {(emps.data ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.full_name} — {e.employee_no}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="nu-t">{t("hr.doc.docType")}</Label>
          <select
            id="nu-t"
            className={selectCls("w-full")}
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">{t("hr.doc.pick")}</option>
            {types.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {emps.isError && (
        <p className="mt-2 text-sm text-muted-foreground">{t("hr.doc.noEmpList")}</p>
      )}
      {emp && dt ? (
        <div className="mt-3">
          <DocUploadForm
            org={org}
            type={dt}
            employeeId={emp}
            onDone={() => {
              qc.invalidateQueries({ queryKey: ["hr-docs"] });
              onClose();
            }}
            onCancel={onClose}
          />
        </div>
      ) : (
        <Button className="mt-3" size="sm" variant="ghost" onClick={onClose}>
          {t("hr.c.close")}
        </Button>
      )}
    </Section>
  );
}

const blank: DocType = {
  id: "",
  name: "",
  confidential: false,
  needs_number: false,
  needs_expiry: false,
  employee_upload: true,
  required_all: false,
  required_kinds: [],
  alert_days: [],
  is_active: true,
};
function TypesEditor({
  org,
  types,
  onClose,
}: {
  org: string;
  types: DocType[];
  onClose: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [e, setE] = useState<DocType | null>(null);
  const [days, setDays] = useState("");
  const save = useMutation({
    mutationFn: (t: DocType) =>
      rpc("hr_doc_type_save", {
        _org: org,
        _id: t.id || null,
        _p: {
          ...t,
          alert_days: days
            .split(/[,،\s]+/)
            .filter(Boolean)
            .map(Number),
        },
      }),
    onSuccess: () => {
      toast.success(t("hr.doc.savedType"));
      setE(null);
      qc.invalidateQueries({ queryKey: ["hr-doc-types"] });
      qc.invalidateQueries({ queryKey: ["hr-docs"] });
    },
    onError: (x) => toast.error(arabicError(x)),
  });
  const chk = (k: keyof DocType, label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={!!e![k]}
        onChange={(x) => setE({ ...e!, [k]: x.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <Section title={t("hr.doc.typesTitle")} desc={t("hr.doc.typesDesc")}>
      {!e ? (
        <div className="space-y-2">
          <ul className="grid gap-2 md:grid-cols-2">
            {types.map((x) => (
              <li
                key={x.id}
                className="flex items-start gap-2 rounded-xl border bg-card p-3 text-sm"
              >
                <div className="flex-1">
                  <b>{x.name}</b>
                  {!x.is_active && t("hr.doc.inactiveSuffix")}
                  <span className="block text-xs text-muted-foreground">
                    {[
                      x.confidential && t("hr.doc.confidential"),
                      x.required_all
                        ? t("hr.doc.requiredAll")
                        : x.required_kinds?.length
                          ? t("hr.doc.requiredKinds", {
                              list: x.required_kinds
                                .map((k) => lab(t, "hr.doc.kind." + k, KIND[k]))
                                .join(t("hr.c.listSep")),
                            })
                          : t("hr.doc.optional"),
                      x.needs_expiry && t("hr.doc.hasExpiry"),
                      x.alert_days?.length
                        ? t("hr.doc.alertDays", {
                            days: x.alert_days.join(t("hr.c.listSep")),
                          })
                        : "",
                      x.employee_upload ? t("hr.doc.empUpload") : t("hr.doc.hrUploadOnly"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setE(x);
                    setDays((x.alert_days ?? []).join(", "));
                  }}
                >
                  {t("hr.c.edit")}
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                setE(blank);
                setDays("");
              }}
            >
              <Plus className="size-4" />
              {t("hr.doc.newType")}
            </Button>
            <Button size="sm" variant="ghost" onClick={onClose}>
              {t("hr.c.close")}
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2"
          onSubmit={(x) => {
            x.preventDefault();
            save.mutate(e);
          }}
        >
          <div className="sm:col-span-2">
            <Label htmlFor="ty-n">{t("hr.doc.typeName")}</Label>
            <Input
              id="ty-n"
              required
              value={e.name}
              onChange={(x) => setE({ ...e, name: x.target.value })}
            />
          </div>
          {chk("confidential", t("hr.doc.chkConfidential"))}
          {chk("needs_number", t("hr.doc.chkNumber"))}
          {chk("needs_expiry", t("hr.doc.chkExpiry"))}
          {chk("employee_upload", t("hr.doc.chkEmpUpload"))}
          {chk("required_all", t("hr.doc.chkRequiredAll"))}
          {e.id && chk("is_active", t("hr.doc.chkActive"))}
          {!e.required_all && (
            <fieldset className="sm:col-span-2">
              <legend className="text-sm">{t("hr.doc.requiredKindsLegend")}</legend>
              <div className="flex flex-wrap gap-3">
                {Object.entries(KIND).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-1 text-sm">
                    <input
                      type="checkbox"
                      checked={e.required_kinds?.includes(k)}
                      onChange={(x) =>
                        setE({
                          ...e,
                          required_kinds: x.target.checked
                            ? [...(e.required_kinds ?? []), k]
                            : (e.required_kinds ?? []).filter((y) => y !== k),
                        })
                      }
                    />
                    {lab(t, "hr.doc.kind." + k, l)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {e.needs_expiry && (
            <div className="sm:col-span-2">
              <Label htmlFor="ty-d">{t("hr.doc.alertDaysLbl")}</Label>
              <Input id="ty-d" dir="ltr" value={days} onChange={(x) => setDays(x.target.value)} />
            </div>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <Button size="sm" type="submit" disabled={save.isPending}>
              {t("hr.c.save")}
            </Button>
            <Button size="sm" type="button" variant="ghost" onClick={() => setE(null)}>
              {t("hr.doc.back")}
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}
