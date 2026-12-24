import { useRef, useState } from "react";
import * as XLSX from "xlsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState, Section } from "@/components/states";
import { arabicError } from "@/lib/session";
import { rpc } from "@/components/hr/shared";
import { tr, useTr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";

// P10 screens: employee address, hourly permissions (employee → direct manager → HR), opening balances.
// Every rule (scope, masking, overlaps, totals, maker ≠ approver) is enforced by the server RPCs.

/* ---------------- address ---------------- */
type Addr = {
  city: string | null;
  district?: string | null;
  street?: string | null;
  building?: string | null;
  postal_code?: string | null;
  details?: string | null;
  masked: boolean;
  updated_at: string;
};
const addrF = () =>
  [
    ["city", tr("p10.37")],
    ["district", tr("p10.38")],
    ["street", tr("p10.39")],
    ["building", tr("p10.40")],
    ["postal_code", tr("p10.41")],
    ["details", tr("p10.42")],
  ] as const;
export function AddressCard({ emp }: { emp: string }) {
  const tr = useTr();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hr-addr", emp],
    queryFn: () =>
      rpc<{ address: Addr | null; can_edit: boolean }>("hr_address_get", {
        _emp: emp,
      }),
  });
  const [f, setF] = useState<Record<string, string> | null>(null);
  const save = useMutation({
    mutationFn: async (v: Record<string, string>) => {
      let reason: string | null = null;
      if (q.data?.address) {
        reason = await askText(tr("p10.43"), {
          required: true,
          ok: tr("p10.44"),
        });
        if (!reason) throw new Error("أُلغي");
      }
      return rpc("hr_address_save", { _emp: emp, _p: v, _reason: reason });
    },
    onSuccess: () => {
      toast.success(tr("p10.46"));
      setF(null);
      qc.invalidateQueries({ queryKey: ["hr-addr", emp] });
    },
    onError: (e) => {
      if ((e as Error).message !== "أُلغي") toast.error(arabicError(e));
    },
  });
  if (q.isLoading) return <LoadingState rows={1} />;
  if (q.error) return null;
  const a = q.data!.address;
  return (
    <div className="rounded-lg border p-3 text-sm">
      <div className="mb-2 flex items-center gap-2">
        <p className="flex-1 font-bold">{tr("p10.1")}</p>
        {q.data!.can_edit && !f && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setF(Object.fromEntries(addrF().map(([k]) => [k, (a?.[k] as string) ?? ""])))
            }
          >
            {a ? tr("p10.47") : tr("p10.48")}
          </Button>
        )}
      </div>
      {f ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {addrF().map(([k, l]) => (
            <div key={k} className={k === "details" ? "sm:col-span-3" : ""}>
              <Label htmlFor={"ad-" + k}>{l}</Label>
              <Input
                id={"ad-" + k}
                className="mt-1"
                dir={k === "postal_code" || k === "building" ? "ltr" : undefined}
                value={f[k]}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
              />
            </div>
          ))}
          <div className="flex gap-2 sm:col-span-3">
            <Button disabled={save.isPending} onClick={() => save.mutate(f)}>
              {save.isPending ? "…" : tr("p10.44")}
            </Button>
            <Button variant="ghost" onClick={() => setF(null)}>
              {tr("p10.2")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-3">{tr("p10.3")}</p>
        </div>
      ) : !a ? (
        <p className="text-muted-foreground">{tr("p10.4")}</p>
      ) : (
        <p>
          {a.masked ? (
            <>
              {a.city} <span className="text-xs text-muted-foreground">{tr("p10.5")}</span>
            </>
          ) : (
            [
              a.city,
              a.district,
              a.street,
              a.building && tr("p10.49", { building: a.building }),
              a.postal_code && tr("p10.50", { postal_code: a.postal_code }),
              a.details,
            ]
              .filter(Boolean)
              .join(tr("p10.51"))
          )}
        </p>
      )}
    </div>
  );
}

/* ---------------- hourly permissions ---------------- */
export type PermRow = {
  id: string;
  employee: string;
  employee_no: string;
  school: string | null;
  kind: string;
  kind_label: string;
  date_from: string;
  date_to: string | null;
  time_from: string | null;
  time_to: string | null;
  minutes: number | null;
  reason: string;
  status: string;
  rev: number;
  requested_at: string;
  manager: string | null;
  manager_by: string | null;
  hr_by: string | null;
  decision_reason: string | null;
  can: { decide: boolean; cancel: boolean };
};
export const pmKind = (): [string, string][] => [
  ["late_arrival", tr("p10.52")],
  ["early_exit", tr("p10.53")],
  ["out_return", tr("p10.54")],
  ["mission", tr("p10.55")],
  ["absence", tr("p10.56")],
];
export const PM_STATUS: Record<string, string> = lz({
  pending_manager: "p10.57",
  pending_hr: "p10.58",
  approved: "p10.59",
  rejected: "p10.60",
  cancelled: "p10.61",
});
const mins = (m: number | null) =>
  m == null
    ? ""
    : m >= 60
      ? tr("p10.63", {
          p: Math.floor(m / 60),
          p2: m % 60 ? (m % 60) + tr("p10.62") : "",
        })
      : tr("p10.64", { m });
function when(r: PermRow) {
  const t = (x: string | null) => (x ? <bdi dir="ltr">{x}</bdi> : null);
  if (r.kind === "absence")
    return (
      <>
        <bdi dir="ltr">{r.date_from}</bdi>
        {r.date_to && r.date_to !== r.date_from && (
          <>
            {" "}
            {tr("w18.arrow")} <bdi dir="ltr">{r.date_to}</bdi>
          </>
        )}
      </>
    );
  if (r.kind === "mission")
    return (
      <>
        <bdi dir="ltr">{r.date_from}</bdi> {t(r.time_from)} {tr("w18.arrow")}{" "}
        {r.date_to && r.date_to !== r.date_from && <bdi dir="ltr">{r.date_to} </bdi>}
        {t(r.time_to)}
      </>
    );
  if (r.kind === "early_exit")
    return (
      <>
        <bdi dir="ltr">{r.date_from}</bdi> {tr("p10.6", { p: t(r.time_from) })}
      </>
    );
  return (
    <>
      <bdi dir="ltr">{r.date_from}</bdi> · {t(r.time_from)} {tr("w18.arrow")} {t(r.time_to)}
    </>
  );
}
export function PermCard({
  r,
  onDecide,
  onCancel,
  busy,
}: {
  r: PermRow;
  onDecide?: (d: "approve" | "reject") => void;
  onCancel?: () => void;
  busy?: boolean;
}) {
  const tr = useTr();
  return (
    <div className="rounded-xl border bg-card p-3 text-sm">
      <span className="flex flex-wrap items-center gap-2">
        <b className="flex-1">
          {r.kind_label}
          {onDecide && <span className="font-normal text-muted-foreground"> — {r.employee}</span>}
        </b>
        <span
          className={
            "rounded-full px-2 py-0.5 text-xs " +
            (r.status === "approved"
              ? "bg-success/15 text-success"
              : r.status === "rejected"
                ? "bg-destructive/10 text-destructive"
                : r.status === "cancelled"
                  ? "bg-muted text-muted-foreground"
                  : "bg-warning/15")
          }
        >
          {PM_STATUS[r.status]}
        </span>
      </span>
      <span className="block text-xs text-muted-foreground">
        {when(r)}
        {r.minutes != null && <> · {mins(r.minutes)}</>}
        {r.school && <> · {r.school}</>}
      </span>
      <span className="mt-1 block">{r.reason}</span>
      {(r.manager_by || r.hr_by) && (
        <span className="block text-xs text-muted-foreground">
          {[
            r.manager_by && tr("p10.65", { manager_by: r.manager_by }),
            r.hr_by && tr("p10.66", { hr_by: r.hr_by }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
      {r.decision_reason && (
        <span className="block text-xs text-destructive">
          {tr("p10.7", { decision_reason: r.decision_reason })}
        </span>
      )}
      {(r.can.decide && onDecide) || (r.can.cancel && onCancel) ? (
        <span className="mt-2 flex gap-2">
          {r.can.decide && onDecide && (
            <>
              <Button size="sm" disabled={busy} onClick={() => onDecide("approve")}>
                {tr("p10.8")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => onDecide("reject")}
              >
                {tr("p10.9")}
              </Button>
            </>
          )}
          {r.can.cancel && onCancel && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
              {tr("p10.10")}
            </Button>
          )}
        </span>
      ) : null}
    </div>
  );
}

export function MyPermissions({ org }: { org: string }) {
  const tr = useTr();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hr-pm-my", org],
    queryFn: () => rpc<{ active: boolean; items: PermRow[] }>("hr_perm_my", { _org: org }),
  });
  const blank = {
    kind: "late_arrival",
    date_from: "",
    date_to: "",
    time_from: "",
    time_to: "",
    reason: "",
  };
  const [f, setF] = useState<typeof blank | null>(null);
  const send = useMutation({
    mutationFn: (v: typeof blank) =>
      rpc("hr_perm_request", {
        _org: org,
        _p: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== "")),
      }),
    onSuccess: () => {
      toast.success(tr("p10.67"));
      setF(null);
      qc.invalidateQueries({ queryKey: ["hr-pm-my"] });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const cancel = useMutation({
    mutationFn: (r: PermRow) => rpc("hr_perm_cancel", { _id: r.id, _rev: r.rev }),
    onSuccess: () => {
      toast.success(tr("p10.68"));
      qc.invalidateQueries({ queryKey: ["hr-pm-my"] });
    },
    onError: (e) => {
      toast.error(arabicError(e));
      qc.invalidateQueries({ queryKey: ["hr-pm-my"] });
    },
  });
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  if (!q.data!.active) return <EmptyState title={tr("p10.69")} />;
  const k = f?.kind;
  return (
    <Section
      title={tr("p10.70")}
      desc={tr("p10.71")}
      action={
        !f ? (
          <Button size="sm" onClick={() => setF(blank)}>
            {tr("p10.11")}
          </Button>
        ) : undefined
      }
    >
      {f && (
        <div className="mb-4 grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label htmlFor="pm-k">{tr("p10.12")}</Label>
            <select
              id="pm-k"
              className={selectCls("mt-1 w-full")}
              value={f.kind}
              onChange={(e) => setF({ ...f, kind: e.target.value })}
            >
              {pmKind().map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="pm-d">
              {k === "absence" || k === "mission" ? tr("p10.72") : tr("p10.73")}
            </Label>
            <Input
              id="pm-d"
              type="date"
              className="mt-1"
              value={f.date_from}
              onChange={(e) => setF({ ...f, date_from: e.target.value })}
            />
          </div>
          {k !== "absence" && (
            <div>
              <Label htmlFor="pm-t1">{k === "early_exit" ? tr("p10.74") : tr("p10.75")}</Label>
              <Input
                id="pm-t1"
                type="time"
                className="mt-1"
                value={f.time_from}
                onChange={(e) => setF({ ...f, time_from: e.target.value })}
              />
            </div>
          )}
          {(k === "absence" || k === "mission") && (
            <div>
              <Label htmlFor="pm-d2">
                {tr("p10.13", { p: k === "absence" ? tr("p10.76") : "" })}
              </Label>
              <Input
                id="pm-d2"
                type="date"
                className="mt-1"
                value={f.date_to}
                onChange={(e) => setF({ ...f, date_to: e.target.value })}
              />
            </div>
          )}
          {k !== "absence" && k !== "early_exit" && (
            <div>
              <Label htmlFor="pm-t2">
                {k === "late_arrival"
                  ? tr("p10.77")
                  : k === "out_return"
                    ? tr("p10.78")
                    : tr("p10.79")}
              </Label>
              <Input
                id="pm-t2"
                type="time"
                className="mt-1"
                value={f.time_to}
                onChange={(e) => setF({ ...f, time_to: e.target.value })}
              />
            </div>
          )}
          <div className="sm:col-span-2 lg:col-span-3">
            <Label htmlFor="pm-r">{tr("p10.14")}</Label>
            <Input
              id="pm-r"
              className="mt-1"
              value={f.reason}
              onChange={(e) => setF({ ...f, reason: e.target.value })}
            />
          </div>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
            <Button
              disabled={send.isPending || !f.date_from || f.reason.trim().length < 3}
              onClick={() => send.mutate(f)}
            >
              {send.isPending ? "…" : tr("p10.80")}
            </Button>
            <Button variant="ghost" onClick={() => setF(null)}>
              {tr("p10.2")}
            </Button>
          </div>
        </div>
      )}
      {!q.data!.items.length ? (
        <EmptyState title={tr("p10.81")} />
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {q.data!.items.map((r) => (
            <li key={r.id}>
              <PermCard
                r={r}
                busy={cancel.isPending}
                onCancel={async () => {
                  if (await ask(tr("p10.82"), { ok: tr("p10.10") })) cancel.mutate(r);
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function PermQueue({ org, team }: { org: string; team?: boolean }) {
  const tr = useTr();
  const qc = useQueryClient();
  const [status, setStatus] = useState(team ? "" : "pending_hr");
  const [kind, setKind] = useState("");
  const q = useQuery({
    queryKey: ["hr-pm-list", org, team, status, kind],
    queryFn: () =>
      rpc<PermRow[]>("hr_perm_list", {
        _org: org,
        _f: {
          ...(team ? { team: true } : {}),
          ...(status ? { status } : {}),
          ...(kind ? { kind } : {}),
        },
      }),
  });
  const decide = useMutation({
    mutationFn: async ({ r, d }: { r: PermRow; d: "approve" | "reject" }) => {
      let reason: string | null = null;
      if (d === "reject") {
        reason = await askText(tr("p10.83"), {
          required: true,
          ok: tr("p10.9"),
        });
        if (!reason) throw new Error("أُلغي");
      } else if (
        !(await ask(tr("p10.84", { kind_label: r.kind_label, employee: r.employee }), {
          ok: tr("p10.8"),
        }))
      )
        throw new Error("أُلغي");
      return rpc("hr_perm_decide", {
        _id: r.id,
        _rev: r.rev,
        _decision: d,
        _reason: reason,
      });
    },
    onSuccess: () => {
      toast.success(tr("p10.85"));
      qc.invalidateQueries({ queryKey: ["hr-pm-list"] });
    },
    onError: (e) => {
      if ((e as Error).message !== "أُلغي") toast.error(arabicError(e));
      qc.invalidateQueries({ queryKey: ["hr-pm-list"] });
    },
  });
  const rows = q.data ?? [];
  return (
    <Section
      title={team ? tr("p10.86") : tr("p10.87")}
      desc={team ? tr("p10.88") : tr("p10.89")}
      action={
        <span className="flex flex-wrap gap-2">
          <select
            aria-label={tr("p10.90")}
            className={selectCls("w-44")}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{tr("p10.15")}</option>
            {Object.entries(PM_STATUS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label={tr("p10.12")}
            className={selectCls("w-36")}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="">{tr("p10.16")}</option>
            {pmKind().map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </span>
      }
    >
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={tr("p10.91")} />
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <PermCard r={r} busy={decide.isPending} onDecide={(d) => decide.mutate({ r, d })} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* ---------------- opening balances ---------------- */
type PreviewRow = {
  i: number;
  employee_no: string;
  employee: string | null;
  school: string | null;
  status: "ok" | "dup" | "error";
  errors: string[];
  type?: string;
  year?: number;
  days?: number;
  amount?: number;
  remaining?: number;
  installment_amount?: number;
  start_month?: string;
};
type Preview = {
  rows: PreviewRow[];
  input_rows: number;
  ok: number;
  errors: number;
  duplicates: number;
  total: number;
  by_school: Record<string, { rows: number; total: number }>;
};
type Batch = {
  id: string;
  kind: string;
  title: string;
  source_ref: string;
  source_rows: number;
  source_total: number;
  row_count: number;
  skipped: number;
  total: number;
  by_school: Record<string, { rows: number; total: number }>;
  status: string;
  rev: number;
  prepared_by: string;
  prepared_at: string;
  approved_by: string | null;
  approved_at: string | null;
  cancel_reason: string | null;
  matches: boolean;
  rows: PreviewRow[];
  can: { approve: boolean; cancel: boolean };
};
const COLS = {
  leave: [
    ["employee_no", "الرقم الوظيفي"],
    ["type", "نوع الإجازة"],
    ["year", "السنة"],
    ["days", "الرصيد الافتتاحي (أيام)"],
  ],
  advance: [
    ["employee_no", "الرقم الوظيفي"],
    ["amount", "مبلغ السلفة الأصلي"],
    ["remaining", "المتبقي"],
    ["installment_amount", "قيمة القسط"],
    ["start_month", "شهر بداية الاستقطاع (YYYY-MM)"],
  ],
} as const;
const B_STATUS: Record<string, string> = lz({
  draft: "p10.100",
  approved: "p10.101",
  cancelled: "p10.102",
});
const num = (v: unknown) =>
  typeof v === "number"
    ? v
    : String(v ?? "")
        .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
        .replace(/[,\s]/g, "");

export function OpeningBalances({ org, kind }: { org: string; kind: "leave" | "advance" }) {
  const tr = useTr();
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [pv, setPv] = useState<Preview | null>(null);
  const [meta, setMeta] = useState({
    title: "",
    source_ref: "",
    source_rows: "",
    source_total: "",
  });
  const list = useQuery({
    queryKey: ["hr-open", org, kind],
    queryFn: () => rpc<Batch[]>("hr_open_list", { _org: org, _kind: kind }),
  });
  const [open, setOpen] = useState<string | null>(null);
  const cols = COLS[kind];
  const template = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      cols.map((c) => c[1]),
      kind === "leave"
        ? ["E-001", "سنوية", new Date().getFullYear(), 21]
        : ["E-001", 6000, 4000, 1000, ""],
    ]);
    ws["!cols"] = cols.map(() => ({ wch: 24 }));
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, tr("p10.105"));
    XLSX.writeFile(wb, kind === "leave" ? tr("p10.106") : tr("p10.107"));
  };
  const preview = useMutation({
    mutationFn: (r: Record<string, unknown>[]) =>
      rpc<Preview>("hr_open_preview", { _org: org, _kind: kind, _rows: r }),
    onSuccess: (d) => setPv(d),
    onError: (e) => toast.error(arabicError(e)),
  });
  const read = async (f: File) => {
    if (f.size > 5 * 1024 * 1024) return toast.error(tr("p10.108"));
    let wb: XLSX.WorkBook;
    try {
      wb = XLSX.read(await f.arrayBuffer());
    } catch {
      return toast.error(tr("p10.109"));
    }
    const a = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, {
      header: 1,
      raw: false,
      defval: "",
    });
    const head = (a[0] ?? []).map((h) => String(h).trim());
    const idx = cols.map(([, l]) => head.findIndex((h) => h === l));
    if (idx.some((i) => i < 0)) return toast.error(tr("p10.110"));
    const r = a
      .slice(1)
      .filter((row) => row.some((c) => String(c).trim() !== ""))
      .map((row, n) =>
        Object.fromEntries([
          ["i", n + 2],
          ...cols.map(([k], j) => [
            k,
            k === "employee_no" || k === "type" || k === "start_month"
              ? String(row[idx[j]!] ?? "").trim()
              : num(row[idx[j]!]),
          ]),
        ]),
      );
    if (!r.length) return toast.error(tr("p10.111"));
    setRows(r);
    setPv(null);
    setMeta({
      title: "",
      source_ref: f.name,
      source_rows: String(r.length),
      source_total: "",
    });
    preview.mutate(r);
    return undefined;
  };
  const save = useMutation({
    mutationFn: () =>
      rpc<string>("hr_open_save", {
        _org: org,
        _kind: kind,
        _p: {
          title: meta.title,
          source_ref: meta.source_ref,
          source_rows: Number(meta.source_rows),
          source_total: Number(num(meta.source_total)),
          rows,
        },
      }),
    onSuccess: () => {
      toast.success(tr("p10.112"));
      setRows(null);
      setPv(null);
      qc.invalidateQueries({ queryKey: ["hr-open"] });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const act = useMutation({
    mutationFn: async ({ b, a }: { b: Batch; a: "approve" | "cancel" }) => {
      if (a === "approve") {
        if (
          !(await ask(tr("p10.113", { title: b.title, row_count: b.row_count }), {
            ok: tr("p10.30"),
          }))
        )
          throw new Error("أُلغي");
        return rpc("hr_open_approve", { _id: b.id, _rev: b.rev });
      }
      const r = await askText(tr("p10.114"), {
        required: true,
        ok: tr("p10.115"),
      });
      if (!r) throw new Error("أُلغي");
      return rpc("hr_open_cancel", { _id: b.id, _rev: b.rev, _reason: r });
    },
    onSuccess: () => {
      toast.success(tr("p10.116"));
      qc.invalidateQueries({ queryKey: ["hr-open"] });
    },
    onError: (e) => {
      if ((e as Error).message !== "أُلغي") toast.error(arabicError(e));
      qc.invalidateQueries({ queryKey: ["hr-open"] });
    },
  });
  const unit = kind === "leave" ? tr("p10.117") : tr("p10.118");
  const val = (r: PreviewRow) =>
    kind === "leave"
      ? tr("p10.119", { p: r.type ?? "—", p2: r.year ?? "", p3: r.days ?? "—" })
      : tr("p10.120", {
          p: r.amount ?? "—",
          p2: r.remaining ?? "—",
          p3: r.installment_amount ?? "—",
          p4: r.start_month?.slice(0, 7) ?? "—",
        });
  const LBL = { ok: tr("p10.121"), dup: tr("p10.122"), error: tr("p10.123") };
  return (
    <div className="space-y-5">
      <Section
        title={kind === "leave" ? tr("p10.124") : tr("p10.125")}
        desc={kind === "leave" ? tr("p10.126") : tr("p10.127")}
        action={
          <span className="flex gap-2">
            <Button size="sm" variant="outline" onClick={template}>
              <Download className="size-4" />
              {tr("p10.17")}
            </Button>
            <Button size="sm" onClick={() => file.current?.click()}>
              <Upload className="size-4" />
              {tr("p10.18")}
            </Button>
          </span>
        }
      >
        <input
          ref={file}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          aria-label={tr("p10.128")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void read(f);
          }}
        />
        {preview.isPending && <LoadingState rows={2} />}
        {pv && (
          <div className="space-y-3">
            <dl className="grid gap-2 text-sm sm:grid-cols-5">
              {[
                [tr("p10.129"), pv.input_rows],
                [tr("p10.121"), pv.ok],
                [tr("p10.130"), pv.duplicates],
                [tr("p10.131"), pv.errors],
                [tr("p10.132", { unit }), pv.total],
              ].map(([l, v]) => (
                <div key={l as string} className="rounded-lg bg-secondary/40 p-2">
                  <dt className="text-xs text-muted-foreground">{l}</dt>
                  <dd className="text-lg font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            {Object.keys(pv.by_school).length > 0 && (
              <p className="text-xs text-muted-foreground">
                {tr("p10.31")}{" "}
                {Object.entries(pv.by_school)
                  .map(([s, v]) => tr("p10.133", { s, rows: v.rows, total: v.total, unit }))
                  .join(" · ")}
              </p>
            )}
            <div className="max-h-80 overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-secondary">
                  <tr>
                    <th className="p-2 text-start">{tr("p10.19")}</th>
                    <th className="p-2 text-start">{tr("p10.20")}</th>
                    <th className="p-2 text-start">{tr("p10.21")}</th>
                    <th className="p-2 text-start">{tr("p10.22")}</th>
                  </tr>
                </thead>
                <tbody>
                  {pv.rows.map((r) => (
                    <tr
                      key={r.i}
                      className={
                        "border-t " +
                        (r.status === "error"
                          ? "bg-destructive/5"
                          : r.status === "dup"
                            ? "opacity-70"
                            : "")
                      }
                    >
                      <td className="p-2">{r.i}</td>
                      <td className="p-2">
                        <bdi dir="ltr">{r.employee_no}</bdi> {r.employee}
                      </td>
                      <td className="p-2 text-xs">{val(r)}</td>
                      <td className="p-2 text-xs">
                        {LBL[r.status]}
                        {r.errors.length > 0 && (
                          <span className="block text-destructive">
                            {r.errors.join(tr("p10.51"))}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pv.errors > 0 ? (
              <p className="rounded bg-destructive/10 p-2 text-sm text-destructive">
                {tr("p10.23")}
              </p>
            ) : pv.ok === 0 ? (
              <p className="rounded bg-secondary p-2 text-sm">{tr("p10.24")}</p>
            ) : (
              <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <Label htmlFor="ob-t">{tr("p10.25")}</Label>
                  <Input
                    id="ob-t"
                    className="mt-1"
                    value={meta.title}
                    onChange={(e) => setMeta({ ...meta, title: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="ob-s">{tr("p10.26")}</Label>
                  <Input
                    id="ob-s"
                    className="mt-1"
                    value={meta.source_ref}
                    onChange={(e) => setMeta({ ...meta, source_ref: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="ob-n">{tr("p10.27")}</Label>
                  <Input
                    id="ob-n"
                    className="mt-1"
                    dir="ltr"
                    value={meta.source_rows}
                    onChange={(e) => setMeta({ ...meta, source_rows: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="ob-m">{tr("p10.28", { unit })}</Label>
                  <Input
                    id="ob-m"
                    className="mt-1"
                    dir="ltr"
                    placeholder={tr("p10.134")}
                    value={meta.source_total}
                    onChange={(e) => setMeta({ ...meta, source_total: e.target.value })}
                  />
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
                  {tr("p10.29")}
                </p>
                <div className="sm:col-span-2 lg:col-span-4">
                  <Button
                    disabled={save.isPending || meta.title.trim().length < 3 || !meta.source_total}
                    onClick={() => save.mutate()}
                  >
                    {save.isPending ? "…" : tr("p10.135")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Section>
      <Section title={tr("p10.136")}>
        {list.isLoading ? (
          <LoadingState rows={2} />
        ) : list.error ? (
          <ErrorState message={arabicError(list.error)} />
        ) : !list.data!.length ? (
          <EmptyState title={tr("p10.137")} />
        ) : (
          <ul className="space-y-2">
            {list.data!.map((b) => (
              <li key={b.id} className="rounded-xl border bg-card p-3 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <b className="flex-1">{b.title}</b>
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">
                    {B_STATUS[b.status]}
                  </span>
                  <span
                    className={
                      "rounded-full px-2 py-0.5 text-xs " +
                      (b.matches
                        ? "bg-success/15 text-success"
                        : "bg-destructive/10 text-destructive")
                    }
                  >
                    {b.matches ? tr("p10.138") : tr("p10.139")}
                  </span>
                </span>
                <span className="block text-xs text-muted-foreground">
                  {b.source_ref} · {b.row_count} {tr("p10.32")}
                  {b.skipped ? tr("p10.140", { skipped: b.skipped }) : ""} {tr("p10.33")}{" "}
                  {b.source_rows} {tr("p10.34")} {b.total} {tr("p10.35")} {b.source_total} {unit}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {tr("p10.36")} {b.prepared_by}
                  {b.approved_by && tr("p10.141", { approved_by: b.approved_by })}
                  {b.cancel_reason && tr("p10.142", { cancel_reason: b.cancel_reason })}
                </span>
                <span className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setOpen(open === b.id ? null : b.id)}
                  >
                    {open === b.id ? tr("p10.143") : tr("p10.144")}
                  </Button>
                  {b.can.approve && (
                    <Button
                      size="sm"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ b, a: "approve" })}
                    >
                      {tr("p10.30")}
                    </Button>
                  )}
                  {b.can.cancel && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ b, a: "cancel" })}
                    >
                      {tr("p10.2")}
                    </Button>
                  )}
                </span>
                {open === b.id && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {b.rows.map((r) => (
                      <li key={r.i} className="rounded bg-secondary/40 p-2">
                        <bdi dir="ltr">{r.employee_no}</bdi> {r.employee} — {val(r)}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
