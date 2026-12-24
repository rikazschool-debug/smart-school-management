import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, FileText, Printer } from "lucide-react";
import { db } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { cn } from "@/lib/utils";
import { localeOf } from "@/i18n";
import { tr, useTr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";

export type PdHourRow = {
  school_id: string;
  school: string;
  user_id: string;
  name: string;
  program_id: string;
  program: string;
  mode: string;
  session_id: string;
  starts_at: string;
  ends_at: string;
  hours: number;
};
type Res = { schools: { id: string; name: string }[]; rows: PdHourRow[] };
const MODE: Record<string, string> = lz({
  in_person: "pd.13",
  virtual: "pd.14",
  hybrid: "pd.15",
});
const day = (s: string) => new Date(s).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
const tm = (s: string) =>
  new Date(s).toLocaleTimeString(localeOf(), {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Totals per teacher; each session counts once (server rows are unique per session+user, guarded again here). */
export function pdTotals(rows: PdHourRow[]) {
  const seen = new Set<string>();
  const m = new Map<
    string,
    {
      user_id: string;
      name: string;
      school: string;
      sessions: number;
      programs: Set<string>;
      hours: number;
    }
  >();
  for (const r of rows) {
    const k = r.session_id + "|" + r.user_id;
    if (seen.has(k)) continue;
    seen.add(k);
    const t = m.get(r.user_id) ?? {
      user_id: r.user_id,
      name: r.name,
      school: r.school,
      sessions: 0,
      programs: new Set<string>(),
      hours: 0,
    };
    t.sessions++;
    t.programs.add(r.program_id);
    t.hours = Math.round((t.hours + Number(r.hours)) * 100) / 100;
    m.set(r.user_id, t);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/** HR view of verified professional development hours (attended sessions only, no supervisory notes). Does not replace HR training. */
export function PdHours({ org }: { org: string }) {
  const tr = useTr();
  const t = new Date();
  const y = t.getMonth() >= 7 ? t.getFullYear() : t.getFullYear() - 1;
  const [from, setFrom] = useState(`${y}-08-01`);
  const [to, setTo] = useState(day(t.toISOString()));
  const [school, setSchool] = useState("");
  const [prog, setProg] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"sum" | "rows">("sum");
  const bad = !from || !to || from > to;
  const r = useQuery({
    queryKey: ["sv4-hr-hours", org, from, to],
    enabled: !bad,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db.rpc("sv4_hr_hours_org", {
        _org: org,
        _from: from,
        _to: to,
      });
      if (error) throw error;
      return data as Res;
    },
  });
  const all = r.data?.rows ?? [];
  const programs = useMemo(
    () => [...new Map(all.map((x) => [x.program_id, x.program])).entries()],
    [all],
  );
  const rows = all.filter(
    (x) =>
      (!school || x.school_id === school) &&
      (!prog || x.program_id === prog) &&
      (!q.trim() || x.name.includes(q.trim())),
  );
  const totals = pdTotals(rows);
  const sumH = totals.reduce((a, b) => a + b.hours, 0);
  const filters = [
    tr("pd.16", { from }),
    tr("pd.17", { to }),
    school ? tr("pd.18", { p: r.data?.schools.find((s) => s.id === school)?.name }) : tr("pd.4"),
    prog ? tr("pd.19", { p: programs.find((p) => p[0] === prog)?.[1] }) : tr("pd.6"),
    ...(q.trim() ? [tr("pd.20", { p: q.trim() })] : []),
  ];
  const meta = {
    title: view === "sum" ? tr("pd.21") : tr("pd.22"),
    filters,
    note: tr("pd.23"),
  };
  const H =
    view === "sum"
      ? [tr("pd.7"), tr("pd.3"), tr("pd.24"), tr("pd.25"), tr("pd.26")]
      : [
          tr("pd.7"),
          tr("pd.3"),
          tr("pd.5"),
          tr("pd.27"),
          tr("pd.28"),
          tr("pd.1"),
          tr("pd.2"),
          tr("pd.26"),
        ];
  const R = () =>
    view === "sum"
      ? totals.map((x) => [x.name, x.school, x.programs.size, x.sessions, x.hours])
      : rows.map((x) => [
          x.name,
          x.school,
          x.program,
          MODE[x.mode] ?? x.mode,
          day(x.starts_at),
          tm(x.starts_at),
          tm(x.ends_at),
          Number(x.hours),
        ]);
  if (r.error)
    return /صلاحية الموارد البشرية/.test(String((r.error as Error).message)) ? (
      <EmptyState title={tr("pd.29")} hint={tr("pd.30")} />
    ) : (
      <ErrorState message={arabicError(r.error)} onRetry={() => r.refetch()} />
    );
  return (
    <div className="space-y-4" aria-label={tr("pd.31")}>
      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-sm">
          {tr("pd.1")}
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className={cn(selectCls, "mt-1 w-full")}
          />
        </label>
        <label className="text-sm">
          {tr("pd.2")}
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className={cn(selectCls, "mt-1 w-full")}
          />
        </label>
        <label className="text-sm">
          {tr("pd.3")}
          <select
            value={school}
            onChange={(e) => setSchool(e.target.value)}
            className={cn(selectCls, "mt-1 w-full")}
          >
            <option value="">{tr("pd.4")}</option>
            {r.data?.schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("pd.5")}
          <select
            value={prog}
            onChange={(e) => setProg(e.target.value)}
            className={cn(selectCls, "mt-1 w-full")}
          >
            <option value="">{tr("pd.6")}</option>
            {programs.map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("pd.7")}
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tr("pd.32")}
            className={cn(selectCls, "mt-1 w-full")}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border bg-card p-1" role="tablist">
          {(
            [
              ["sum", tr("pd.33")],
              ["rows", tr("pd.34")],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              role="tab"
              aria-selected={view === k}
              onClick={() => setView(k)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm",
                view === k
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!rows.length}
            onClick={() => exportXlsx(meta, H, R())}
            className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm disabled:opacity-40"
          >
            <FileSpreadsheet className="size-4" />
            Excel
          </button>
          <button
            type="button"
            disabled={!rows.length}
            onClick={() => void exportPdf(meta, H, R())}
            className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm disabled:opacity-40"
          >
            <FileText className="size-4" />
            PDF
          </button>
          <button
            type="button"
            disabled={!rows.length}
            onClick={() => printReport(meta, H, R())}
            className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm disabled:opacity-40"
          >
            <Printer className="size-4" />
            {tr("pd.8")}
          </button>
        </div>
      </div>
      {bad ? (
        <p className="text-sm text-destructive">{tr("pd.9")}</p>
      ) : r.isLoading ? (
        <LoadingState />
      ) : !rows.length ? (
        <EmptyState title={tr("pd.35")} hint={tr("pd.36")} />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border bg-card p-3">
              <p className="text-xs text-muted-foreground">{tr("pd.10")}</p>
              <p className="text-xl font-bold">{totals.length}</p>
            </div>
            <div className="rounded-xl border bg-card p-3">
              <p className="text-xs text-muted-foreground">{tr("pd.11")}</p>
              <p className="text-xl font-bold">{totals.reduce((a, b) => a + b.sessions, 0)}</p>
            </div>
            <div className="rounded-xl border bg-card p-3">
              <p className="text-xs text-muted-foreground">{tr("pd.12")}</p>
              <p className="text-xl font-bold">{Math.round(sumH * 100) / 100}</p>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  {H.map((h) => (
                    <th key={h} className="px-3 py-2 text-start font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {R().map((c, i) => (
                  <tr key={i}>
                    {c.map((v, j) => (
                      <td key={j} className="px-3 py-2">
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">{meta.note}</p>
        </>
      )}
    </div>
  );
}
