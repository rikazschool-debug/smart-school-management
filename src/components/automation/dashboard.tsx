import { useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  CheckCircle2,
  CircleSlash,
  Clock,
  Cpu,
  Hourglass,
  OctagonAlert,
  Timer,
  ShieldAlert,
} from "lucide-react";
import { ErrorState, LoadingState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { fmt, fmtDay, ms, rpc, useOrgSchools, useRegistry, jobError, type Any } from "./lib";
import { tr, useLang } from "@/i18n";
import { lazy } from "./lazy";

const inp = "h-9 rounded-md border border-input bg-background px-2 text-sm";
const KPI = ({
  l,
  v,
  hint,
  icon: I,
  tone = "",
}: {
  l: string;
  v: React.ReactNode;
  hint?: string | undefined;
  icon: React.ComponentType<{ className?: string }>;
  tone?: string;
}) => (
  <div className="rounded-xl border bg-card p-3 shadow-sm">
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <I className={`size-4 ${tone}`} />
      {l}
    </div>
    <div className="mt-1 text-2xl font-bold">{v}</div>
    {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
  </div>
);
const Chart = ({
  title,
  empty,
  children,
}: {
  title: string;
  empty: boolean;
  children: React.ReactElement;
}) => (
  <section className="rounded-2xl border bg-card p-3 shadow-sm">
    <h3 className="mb-2 text-sm font-bold">{title}</h3>
    {empty ? (
      <div className="grid h-52 place-items-center text-sm text-muted-foreground">
        {tr("au.dashboard.29")}
      </div>
    ) : (
      <div dir="ltr" className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    )}
  </section>
);
const STEP = lazy<Record<string, string>>(() => ({
  notify: tr("au.d_sim.1"),
  reminder: tr("au.d_sim.2"),
  escalate: tr("au.d_sim.3"),
  task: tr("au.d_sim.4"),
  review: tr("au.d_sim.5"),
  wait: tr("au.d_meta.22"),
  if: tr("au.dashboard.1"),
  parallel: tr("au.d_meta.24"),
  stop: tr("au.dashboard.2"),
}));
const tip = {
  contentStyle: {
    direction: "rtl" as const,
    fontFamily: "Cairo",
    fontSize: 12,
    borderRadius: 8,
  },
};

/** Real engine indicators only (au_dashboard); empty periods say so. */
export function Dashboard({ orgId }: { orgId: string }) {
  useLang();
  const reg = useRegistry(orgId);
  const schools = useOrgSchools(orgId);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sch, setSch] = useState("");
  const [sec, setSec] = useState("");
  const [st, setSt] = useState("");
  const q = useQuery({
    queryKey: ["au-dash", orgId, from, to, sch, sec, st],
    placeholderData: keepPreviousData,
    refetchInterval: 60000,
    queryFn: () =>
      rpc<Any>("au_dashboard", {
        _org: orgId,
        _from: from || null,
        _to: to || null,
        _school: sch || null,
        _section: sec || null,
        _rule: null,
        _status: st || null,
      }),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const d = q.data;
  const j = d.jobs ?? {};
  const ru = d.rules ?? {};
  const eng = d.engine ?? {};
  const sc = d.scheduler ?? {};
  const fin = (j.done ?? 0) + (j.dead ?? 0);
  const rate = fin ? Math.round(((j.done ?? 0) / fin) * 100) : null;
  const secs = ((reg.data?.sections ?? []) as Any[]).filter((s) =>
    ((reg.data?.events ?? []) as Any[]).some(
      (e) => e.section === s.key && ["wired", "tested"].includes(e.status),
    ),
  );
  const series = ((d.series ?? []) as Any[]).map((x) => ({
    ...x,
    day: fmtDay(x.day),
  }));
  const killed = eng.kill || eng.platform_kill;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 shadow-sm">
        <label className="flex items-center gap-1 text-xs">
          {tr("au.runs.45")}
          <input
            type="date"
            className={inp}
            value={from || d.filters?.from || ""}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-1 text-xs">
          {tr("au.runs.46")}
          <input
            type="date"
            className={inp}
            value={to || d.filters?.to || ""}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <select
          aria-label={tr("au.runs.3")}
          className={selectCls("max-w-48", true)}
          value={sch}
          onChange={(e) => setSch(e.target.value)}
        >
          <option value="">{tr("au.runs.44")}</option>
          {(schools.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("au.page.72")}
          className={selectCls("max-w-48", true)}
          value={sec}
          onChange={(e) => setSec(e.target.value)}
        >
          <option value="">{tr("au.rules.37")}</option>
          {secs.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("au.channels_tab.27")}
          className={selectCls("", true)}
          value={st}
          onChange={(e) => setSt(e.target.value)}
        >
          <option value="">{tr("au.channels_tab.35")}</option>
          <option value="done">{tr("au.page.94")}</option>
          <option value="dead">{tr("au.dashboard.16")}</option>
          <option value="cancelled">{tr("au.page.103")}</option>
          <option value="queued">{tr("au.channels_tab.2")}</option>
        </select>
      </div>

      <div
        className={`flex flex-wrap items-center gap-3 rounded-2xl border p-3 text-sm ${killed ? "border-destructive/40 bg-destructive/5" : "border-primary/30 bg-primary/5"}`}
      >
        <span className="inline-flex items-center gap-1.5 font-semibold">
          {killed ? (
            <ShieldAlert className="size-4 text-destructive" />
          ) : (
            <Cpu className="size-4 text-primary" />
          )}
          {tr("au.dashboard.30", {
            p2: eng.platform_kill
              ? tr("au.dashboard.3")
              : eng.kill
                ? tr("au.dashboard.4")
                : tr("au.dashboard.5"),
          })}
        </span>
        <span>
          · {tr("au.x.lastCycle")} {fmt(eng.last_tick)}
          {eng.last_tick_ms != null ? ` (${ms(eng.last_tick_ms)})` : ""}
        </span>
        <span>
          {tr("au.dashboard.31", {
            p1: sc.job,
            p2: sc.active ? tr("au.channels_tab.15") : tr("au.dashboard.6"),
            p3: fmt(sc.last_start),
            p4: sc.last_status === "succeeded" ? "✓" : sc.last_status ? "✗" : "",
            p5: fmt(sc.next_expected),
          })}
        </span>
        <span>
          {tr("au.dashboard.32", {
            p1: sc.runs_24h ?? 0,
            p2: sc.failed_24h ?? 0,
          })}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KPI
          l={tr("au.dashboard.7")}
          v={ru.total ?? 0}
          icon={Activity}
          hint={tr("au.dashboard.8", { p1: ru.archived ?? 0 })}
        />
        <KPI
          l={tr("au.sanad_inspection.5")}
          v={ru.active ?? 0}
          icon={CheckCircle2}
          tone="text-primary"
        />
        <KPI
          l={tr("au.dashboard.9")}
          v={(ru.paused ?? 0) + (ru.approved ?? 0)}
          icon={CircleSlash}
        />
        <KPI l={tr("au.dashboard.10")} v={ru.draft ?? 0} icon={Clock} />
        <KPI
          l={tr("au.dashboard.11")}
          v={ru.pending ?? 0}
          icon={Hourglass}
          hint={tr("au.dashboard.12", { p1: ru.returned ?? 0 })}
        />
        <KPI
          l={tr("au.dashboard.13")}
          v={rate == null ? "—" : `${rate}%`}
          icon={CheckCircle2}
          hint={tr("au.dashboard.14")}
        />
        <KPI l={tr("au.dashboard.15")} v={j.done ?? 0} icon={CheckCircle2} tone="text-primary" />
        <KPI
          l={tr("au.dashboard.16")}
          v={j.dead ?? 0}
          icon={OctagonAlert}
          tone="text-destructive"
          hint={j.retrying ? tr("au.dashboard.17", { p1: j.retrying }) : undefined}
        />
        <KPI l={tr("au.dashboard.18")} v={j.queued ?? 0} icon={Clock} />
        <KPI l={tr("au.runs.13")} v={j.deferred ?? 0} icon={Hourglass} />
        <KPI
          l={tr("au.page.103")}
          v={j.cancelled ?? 0}
          icon={CircleSlash}
          hint={tr("au.dashboard.19")}
        />
        <KPI
          l={tr("au.dashboard.20")}
          v={
            <span className="text-lg">
              {ms(j.avg_exec_ms)} / {ms(j.avg_wait_ms)}
            </span>
          }
          icon={Timer}
          hint={tr("au.dashboard.21")}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Chart title={tr("au.dashboard.22")} empty={series.length === 0}>
          <LineChart data={series}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
            <XAxis dataKey="day" fontSize={11} />
            <YAxis allowDecimals={false} fontSize={11} />
            <Tooltip {...tip} />
            <Legend />
            <Line
              type="monotone"
              dataKey="done"
              name={tr("au.page.94")}
              stroke="var(--primary)"
              strokeWidth={2}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="dead"
              name={tr("au.dashboard.16")}
              stroke="var(--destructive)"
              strokeWidth={2}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="cancelled"
              name={tr("au.page.103")}
              stroke="var(--muted-foreground)"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </Chart>
        <Chart title={tr("au.dashboard.23")} empty={(d.top_rules ?? []).length === 0}>
          <BarChart data={d.top_rules} layout="vertical">
            <XAxis type="number" allowDecimals={false} fontSize={11} />
            <YAxis type="category" dataKey="name" width={140} fontSize={11} />
            <Tooltip {...tip} />
            <Bar dataKey="n" name={tr("au.dashboard.24")} fill="var(--primary)" radius={4} />
          </BarChart>
        </Chart>
        <Chart title={tr("au.dashboard.25")} empty={(d.by_school ?? []).length === 0}>
          <BarChart data={d.by_school}>
            <XAxis dataKey="name" fontSize={11} />
            <YAxis allowDecimals={false} fontSize={11} />
            <Tooltip {...tip} />
            <Bar dataKey="n" name={tr("au.dashboard.24")} fill="var(--primary)" radius={4} />
          </BarChart>
        </Chart>
        <Chart title={tr("au.dashboard.26")} empty={(d.by_section ?? []).length === 0}>
          <BarChart data={d.by_section}>
            <XAxis dataKey="name" fontSize={11} />
            <YAxis allowDecimals={false} fontSize={11} />
            <Tooltip {...tip} />
            <Bar dataKey="n" name={tr("au.dashboard.24")} fill="var(--accent)" radius={4} />
          </BarChart>
        </Chart>
        <Chart title={tr("au.dashboard.27")} empty={(d.actions ?? []).length === 0}>
          <BarChart
            data={((d.actions ?? []) as Any[]).map((x) => ({
              ...x,
              type: STEP[x.type] ?? x.type,
            }))}
          >
            <XAxis dataKey="type" fontSize={11} />
            <YAxis allowDecimals={false} fontSize={11} />
            <Tooltip {...tip} />
            <Bar dataKey="n" name={tr("au.dashboard.28")} fill="var(--primary)" radius={4} />
          </BarChart>
        </Chart>
        <section className="rounded-2xl border bg-card p-3 shadow-sm">
          <h3 className="mb-2 text-sm font-bold">{tr("au.dashboard.33")}</h3>
          {(d.failures ?? []).length === 0 ? (
            <div className="grid h-52 place-items-center text-sm text-muted-foreground">
              {tr("au.dashboard.29")}
            </div>
          ) : (
            <ul className="divide-y text-sm">
              {(d.failures as Any[]).map((f, i) => (
                <li key={i} className="flex justify-between gap-3 py-2">
                  <span>{jobError(f.reason)}</span>
                  <span className="font-bold">{f.n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
