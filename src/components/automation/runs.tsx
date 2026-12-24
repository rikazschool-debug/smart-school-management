import { useState } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, RotateCcw } from "lucide-react";
import { ask } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { arabicError } from "@/lib/session";
import {
  fmt,
  ms,
  rpc,
  useOrgSchools,
  useRegistry,
  JOB_ST,
  jobError,
  AUDIT_ACT,
  type Any,
} from "./lib";
import { IB, Pager } from "./rules";
import { FlowView } from "./designer/designer";
import { canonPath } from "./designer/flow";
import { tr, useLang } from "@/i18n";

const PAGE = 20;
const inp = "h-9 rounded-md border border-input bg-background px-2 text-sm";

/** Execution log (server-side filters and paging). `failed` shows isolated jobs that may be retried. */
export function RunsTab({ orgId, failed = false }: { orgId: string; failed?: boolean }) {
  useLang();
  const qc = useQueryClient();
  const schools = useOrgSchools(orgId);
  const rules = useQuery({
    queryKey: ["au-rules", orgId, "pick"],
    queryFn: () =>
      rpc<Any>("au_rules_list", {
        _org: orgId,
        _status: null,
        _limit: 100,
        _offset: 0,
      }),
  });
  const [st, setSt] = useState(failed ? "dead" : "");
  const [rule, setRule] = useState("");
  const [sch, setSch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ["au-jobs", orgId, st, rule, sch, from, to, page],
    placeholderData: keepPreviousData,
    refetchInterval: 30000,
    queryFn: () =>
      rpc<Any>("au_jobs_list", {
        _org: orgId,
        _status: st || null,
        _rule: rule || null,
        _school: sch || null,
        _from: from || null,
        _to: to || null,
        _limit: PAGE,
        _offset: page * PAGE,
      }),
  });
  const retry = async (id: number) => {
    if (!(await ask(tr("au.runs.1"), { ok: tr("au.page.89") }))) return;
    try {
      await rpc("au_job_retry", { _id: id });
      toast.success(tr("au.runs.2"));
      qc.invalidateQueries({ queryKey: ["au-jobs"] });
    } catch (e) {
      toast.error(arabicError(e));
    }
  };
  const rows = (q.data?.rows ?? []) as Any[];
  const reset = () => setPage(0);
  return (
    <div className="space-y-3">
      {failed && (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
          {tr("au.x.deadNote")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 shadow-sm">
        {!failed && (
          <select
            aria-label={tr("au.channels_tab.27")}
            className={selectCls("", true)}
            value={st}
            onChange={(e) => {
              setSt(e.target.value);
              reset();
            }}
          >
            <option value="">{tr("au.channels_tab.35")}</option>
            {Object.entries(JOB_ST).map(([k, v]) => (
              <option key={k} value={k}>
                {v[0]}
              </option>
            ))}
            <option value="deferred">{tr("au.runs.41")}</option>
            <option value="retrying">{tr("au.runs.42")}</option>
          </select>
        )}
        <select
          aria-label={tr("au.channels_tab.26")}
          className={selectCls("max-w-52", true)}
          value={rule}
          onChange={(e) => {
            setRule(e.target.value);
            reset();
          }}
        >
          <option value="">{tr("au.runs.43")}</option>
          {((rules.data?.rows ?? []) as Any[]).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("au.runs.3")}
          className={selectCls("max-w-48", true)}
          value={sch}
          onChange={(e) => {
            setSch(e.target.value);
            reset();
          }}
        >
          <option value="">{tr("au.runs.44")}</option>
          {(schools.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-xs">
          {tr("au.runs.45")}
          <input
            type="date"
            className={inp}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              reset();
            }}
          />
        </label>
        <label className="flex items-center gap-1 text-xs">
          {tr("au.runs.46")}
          <input
            type="date"
            className={inp}
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              reset();
            }}
          />
        </label>
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} />
      ) : rows.length === 0 ? (
        <EmptyState title={failed ? tr("au.runs.4") : tr("au.runs.5")} hint={tr("au.runs.6")} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                {[
                  "#",
                  tr("au.channels_tab.26"),
                  tr("au.runs.7"),
                  tr("au.runs.8"),
                  tr("au.runs.9"),
                  tr("au.page.100"),
                  tr("au.channels_tab.27"),
                  tr("au.runs.10"),
                  tr("au.runs.11"),
                  tr("au.runs.12"),
                  "",
                ].map((h) => (
                  <th key={h} className="p-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => {
                const s = JOB_ST[x.status];
                return (
                  <tr key={x.id} className="border-b align-top last:border-0">
                    <td className="p-2 text-xs text-muted-foreground">{x.id}</td>
                    <td className="p-2">
                      <div className="font-semibold">{x.rule_name ?? "—"}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {tr("au.runs.37", { p1: x.version })}
                      </div>
                    </td>
                    <td className="p-2 text-xs">
                      <div>{x.event_label ?? x.event}</div>
                      <div className="max-w-56 truncate text-muted-foreground">{x.item}</div>
                    </td>
                    <td className="p-2 text-xs">
                      {x.school ?? tr("au.page.137")}
                      <div className="text-muted-foreground">{x.section}</div>
                    </td>
                    <td className="p-2 text-xs">
                      {fmt(x.created_at)}
                      <div className="text-muted-foreground">{fmt(x.done_at)}</div>
                    </td>
                    <td className="p-2 text-xs">{ms(x.ms)}</td>
                    <td className="p-2">
                      <span
                        className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${s?.[1]}`}
                      >
                        {x.deferred ? tr("au.runs.13") : s?.[0]}
                      </span>
                      {x.path !== "0" && (
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {/w$/.test(x.path)
                            ? tr("au.runs.14")
                            : x.deferred
                              ? ""
                              : tr("au.runs.15")}
                        </div>
                      )}
                    </td>
                    <td className="p-2 text-xs">{x.attempts}</td>
                    <td className="p-2 text-xs">{jobError(x.error)}</td>
                    <td className="p-2 text-xs">{x.status === "queued" ? fmt(x.next_at) : "—"}</td>
                    <td className="p-2">
                      <div className="flex gap-1">
                        <IB l={tr("au.runs.16")} onClick={() => setOpen(x.id)}>
                          <Eye className="size-4" />
                        </IB>
                        {x.retryable && (
                          <IB l={tr("au.page.89")} onClick={() => void retry(x.id)}>
                            <RotateCcw className="size-4" />
                          </IB>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pager page={page} total={q.data?.total ?? 0} size={PAGE} set={setPage} />
        </div>
      )}
      {open && <JobDetail orgId={orgId} id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

const SKIPL = (r: string) =>
  r.startsWith("not_allowed")
    ? tr("au.runs.17")
    : r.startsWith("conflict")
      ? tr("au.runs.18")
      : r.startsWith("cap:deferred")
        ? tr("au.runs.19")
        : r.startsWith("cap:cancelled")
          ? tr("au.runs.20")
          : r.startsWith("loop_guard")
            ? tr("au.runs.21")
            : r.includes("no_authorized")
              ? tr("au.page.45")
              : r;

function JobDetail({ orgId, id, onClose }: { orgId: string; id: number; onClose: () => void }) {
  useLang();
  const reg = useRegistry(orgId);
  const q = useQuery({
    queryKey: ["au-job", id],
    queryFn: () => rpc<Any>("au_job_detail", { _id: id }),
  });
  const d = q.data;
  const status: Record<string, string> = {};
  if (d) {
    for (const t of d.trace as Any[])
      status[canonPath(t.path)] =
        t.outcome === "then" || t.outcome === "else" ? t.outcome : t.outcome;
    for (const s of d.skips as Any[]) {
      const k = canonPath(s.path);
      if (!status[k]) status[k] = "skipped";
    }
    for (const j of d.jobs as Any[])
      if (/w$/.test(j.path)) {
        const base = canonPath(`${j.path}.0`);
        if (!status[base])
          status[base] =
            j.status === "cancelled"
              ? "cancelled"
              : j.status === "dead"
                ? "failed"
                : j.status === "queued"
                  ? "waiting"
                  : (status[base] ?? "");
      }
    if (d.status === "dead") {
      const k = canonPath(`${d.path}.0`);
      if (!status[k]) status[k] = "failed";
    }
    status["trigger"] = "done";
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>
            {tr("au.x.job", { id })}
            {d?.rule ? ` — ${d.rule.name}` : ""}
          </DialogTitle>
        </DialogHeader>
        {q.isLoading || reg.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={arabicError(q.error)} />
        ) : (
          d && (
            <div className="space-y-3 text-sm">
              <div className="grid gap-2 md:grid-cols-4">
                <Info l={tr("au.runs.22")} v={d.item ?? "—"} />
                <Info l={tr("au.runs.3")} v={d.school ?? tr("au.page.137")} />
                <Info l={tr("au.runs.23")} v={String(d.version)} />
                <Info l={tr("au.channels_tab.27")} v={JOB_ST[d.status]?.[0] ?? d.status} />
              </div>
              <FlowView r={reg.data} def={{ steps: d.steps ?? [] }} status={status} />
              <div className="flex flex-wrap gap-2 text-[11px]">
                {[
                  ["done", tr("au.runs.24")],
                  ["waiting", tr("au.runs.25")],
                  ["skipped", tr("au.runs.26")],
                  ["failed", tr("au.page.105")],
                  ["cancelled", tr("au.runs.27")],
                ].map(([k, l]) => (
                  <span key={k} className="rounded-full border px-2 py-0.5">
                    {l}
                  </span>
                ))}
                <span className="text-muted-foreground">{tr("au.runs.47")}</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <h4 className="mb-1 text-xs font-bold text-muted-foreground">
                    {tr("au.runs.48")}
                  </h4>
                  <ul className="divide-y rounded-lg border text-xs">
                    {(d.jobs as Any[]).map((j) => (
                      <li key={j.id} className="flex justify-between gap-2 p-2">
                        <span>
                          #{j.id}{" "}
                          {j.path === "0"
                            ? tr("au.runs.28")
                            : /w$/.test(j.path)
                              ? tr("au.runs.29")
                              : /^c/.test(j.path)
                                ? tr("au.runs.30")
                                : j.path}
                        </span>
                        <span>
                          {JOB_ST[j.status]?.[0]} ·{" "}
                          {j.status === "queued"
                            ? tr("au.runs.31", { p1: fmt(j.next_at) })
                            : fmt(j.done_at)}
                          {j.error ? ` · ${jobError(j.error)}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="mb-1 text-xs font-bold text-muted-foreground">
                    {tr("au.runs.49")}
                  </h4>
                  {(d.skips as Any[]).length === 0 ? (
                    <p className="text-xs text-muted-foreground">{tr("au.runs.50")}</p>
                  ) : (
                    <ul className="divide-y rounded-lg border text-xs">
                      {(d.skips as Any[]).map((s, i) => (
                        <li key={i} className="flex justify-between p-2">
                          <span>{SKIPL(s.reason)}</span>
                          <span className="text-muted-foreground">{fmt(s.at)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
const Info = ({ l, v }: { l: string; v: string }) => (
  <div className="rounded-lg border p-2">
    <div className="text-[11px] text-muted-foreground">{l}</div>
    <div className="truncate font-semibold">{v}</div>
  </div>
);

export function AuditTab({ orgId }: { orgId: string }) {
  useLang();
  const [act, setAct] = useState("");
  const [page, setPage] = useState(0);
  const q = useQuery({
    queryKey: ["au-audit", orgId, act, page],
    placeholderData: keepPreviousData,
    queryFn: () =>
      rpc<Any>("au_audit_list", {
        _org: orgId,
        _rule: null,
        _action: act || null,
        _limit: 25,
        _offset: page * 25,
      }),
  });
  const rows = (q.data?.rows ?? []) as Any[];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 rounded-2xl border bg-card p-3 shadow-sm">
        <select
          aria-label={tr("au.runs.32")}
          className={selectCls("", true)}
          value={act}
          onChange={(e) => {
            setAct(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tr("au.runs.51")}</option>
          {Object.entries(AUDIT_ACT).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <p className="self-center text-xs text-muted-foreground">{tr("au.runs.52")}</p>
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} />
      ) : rows.length === 0 ? (
        <EmptyState title={tr("au.runs.33")} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                {[
                  tr("au.channels_tab.24"),
                  tr("au.runs.34"),
                  tr("au.channels_tab.26"),
                  tr("au.runs.35"),
                  tr("au.runs.36"),
                ].map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="border-b last:border-0">
                  <td className="p-2 text-xs">{fmt(a.at)}</td>
                  <td className="p-2 font-semibold">{AUDIT_ACT[a.action] ?? a.action}</td>
                  <td className="p-2">{a.rule_name ?? "—"}</td>
                  <td className="p-2 text-xs">{a.by ?? "—"}</td>
                  <td className="p-2 text-xs text-muted-foreground">
                    {a.details?.version
                      ? tr("au.runs.37", { p1: a.details.version })
                      : a.action === "kill_switch"
                        ? a.details?.on
                          ? tr("au.runs.38", { p1: a.details?.reason ?? "" })
                          : tr("au.runs.39")
                        : a.details?.job
                          ? tr("au.runs.40", { p1: a.details.job })
                          : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} total={q.data?.total ?? 0} size={25} set={setPage} />
        </div>
      )}
    </div>
  );
}
