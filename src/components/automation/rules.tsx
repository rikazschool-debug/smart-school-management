import { useState } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Copy,
  Archive,
  ArchiveRestore,
  History,
  PencilRuler,
  Play,
  Power,
  PowerOff,
  Send,
  CheckCircle2,
  FlaskConical,
} from "lucide-react";
import { ask } from "@/components/confirm";
import { ErrorState, LoadingState, EmptyState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { arabicError } from "@/lib/session";
import {
  can,
  fmt,
  rpc,
  useOrgSchools,
  useRegistry,
  RISK,
  RULE_ST,
  SCHED,
  AUDIT_ACT,
  type Any,
  type AuMe,
  type Caps,
} from "./lib";
import { serverMsg } from "./designer/meta";
import { tr, useLang } from "@/i18n";

const PAGE = 15;
export function RulesTab({
  orgId,
  me,
  openDesigner,
}: {
  orgId: string;
  me: AuMe;
  openDesigner: (id?: string) => void;
}) {
  useLang();
  const qc = useQueryClient();
  const reg = useRegistry(orgId);
  const schools = useOrgSchools(orgId);
  const [q, setQ] = useState("");
  const [st, setSt] = useState("");
  const [sec, setSec] = useState("");
  const [sch, setSch] = useState("");
  const [sort, setSort] = useState("updated");
  const [page, setPage] = useState(0);
  const [hist, setHist] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["au-rules", orgId, q, st, sec, sch, sort, page],
    placeholderData: keepPreviousData,
    queryFn: () =>
      rpc<Any>("au_rules_list", {
        _org: orgId,
        _q: q.trim() || null,
        _status: st || null,
        _event: null,
        _section: sec || null,
        _school: sch || null,
        _sort: sort,
        _limit: PAGE,
        _offset: page * PAGE,
      }),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["au-rules"] });
    qc.invalidateQueries({ queryKey: ["au-approvals"] });
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      refresh();
    } catch (e) {
      toast.error(serverMsg(arabicError(e)));
    }
  };
  // the list returns the parent section key; show its Arabic name from the registry, never the key itself
  const parentLabel = (k: unknown) =>
    k ? String(((reg.data?.sections ?? []) as Any[]).find((s) => s.key === k)?.label ?? "") : "";
  const secs = ((reg.data?.sections ?? []) as Any[]).filter((s) =>
    ((reg.data?.events ?? []) as Any[]).some(
      (e) => e.section === s.key && ["wired", "tested"].includes(e.status),
    ),
  );
  const rows = (list.data?.rows ?? []) as Any[];
  const total = list.data?.total ?? 0;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 shadow-sm">
        <label className="relative min-w-52 flex-1">
          <Search className="absolute end-auto start-2.5 top-2.5 size-4 text-muted-foreground" />
          <input
            aria-label={tr("au.rules.1")}
            placeholder={tr("au.rules.2")}
            className="h-9 w-full rounded-md border border-input bg-background ps-8 text-sm"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <select
          aria-label={tr("au.channels_tab.27")}
          className={selectCls("", true)}
          value={st}
          onChange={(e) => {
            setSt(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tr("au.rules.36")}</option>
          {Object.entries(RULE_ST).map(([k, v]) => (
            <option key={k} value={k}>
              {v[0]}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("au.page.72")}
          className={selectCls("max-w-48", true)}
          value={sec}
          onChange={(e) => {
            setSec(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tr("au.rules.37")}</option>
          {secs.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("au.runs.3")}
          className={selectCls("max-w-48", true)}
          value={sch}
          onChange={(e) => {
            setSch(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{tr("au.runs.44")}</option>
          {(schools.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("au.rules.3")}
          className={selectCls("", true)}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="updated">{tr("au.rules.38")}</option>
          <option value="name">{tr("au.rules.39")}</option>
          <option value="priority">{tr("au.d_props.59")}</option>
          <option value="last_run">{tr("au.rules.40")}</option>
        </select>
        {can(me, "au_manage.create") && can(me, "au_manage.designer") && (
          <button
            onClick={() => openDesigner()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
          >
            <Plus className="size-4" />
            {tr("au.d_designer.43")}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
        {Object.entries(RULE_ST).map(([k, v]) => (
          <span key={k}>
            <span className={`me-1 rounded-full px-1.5 py-0.5 font-semibold ${v[1]}`}>{v[0]}</span>
            {v[2]}
          </span>
        ))}
      </div>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} />
      ) : rows.length === 0 ? (
        <EmptyState title={tr("au.rules.4")} hint={tr("au.rules.5")} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                {[
                  tr("au.channels_tab.26"),
                  tr("au.rules.6"),
                  tr("au.templates.103"),
                  tr("au.page.14"),
                  tr("au.channels_tab.27"),
                  tr("au.d_props.59"),
                  tr("au.rules.7"),
                  tr("au.rules.8"),
                  tr("au.rules.9"),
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
                const s = RULE_ST[x.status];
                const c = (x.caps ?? {}) as Caps;
                return (
                  <tr key={x.id} className="border-b align-top last:border-0">
                    <td className="p-2">
                      <button
                        className="text-start font-semibold hover:text-primary"
                        onClick={() => (c.designer ? openDesigner(x.id) : setHist(x.id))}
                      >
                        {x.name}
                      </button>
                      {x.description && (
                        <div className="max-w-64 truncate text-xs text-muted-foreground">
                          {x.description}
                        </div>
                      )}
                      <div className="text-[11px] text-muted-foreground">{x.created_by ?? ""}</div>
                    </td>
                    <td className="p-2 text-xs">
                      <div className="font-semibold">
                        {parentLabel(x.parent) ? `${parentLabel(x.parent)} › ` : ""}
                        {x.section_label}
                      </div>
                      <div className="text-muted-foreground">{x.event_label}</div>
                    </td>
                    <td className="p-2 text-xs">
                      {x.schools?.length
                        ? (x.schools as Any[]).map((s) => s.name).join(tr("au.templates.42"))
                        : x.area === "central"
                          ? tr("au.page.137")
                          : tr("au.approvals.14")}
                    </td>
                    <td className="p-2 text-xs">{SCHED[x.schedule] ?? x.schedule}</td>
                    <td className="p-2">
                      <span
                        className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${s?.[1]}`}
                        title={s?.[2]}
                      >
                        {s?.[0]}
                      </span>
                      {RISK[x.risk] && (
                        <div className="mt-1">
                          <span
                            className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${RISK[x.risk]![1]}`}
                            title={RISK[x.risk]![2]}
                          >
                            {tr("au.approvals.21", { p1: RISK[x.risk]![0] })}
                          </span>
                        </div>
                      )}
                      {x.review_note && ["needs_changes", "rejected"].includes(x.status) && (
                        <div className="mt-0.5 max-w-48 text-[11px] text-destructive">
                          {x.review_note}
                        </div>
                      )}
                      {x.approved_version && (
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {tr("au.rules.41", { p1: x.approved_version })}
                        </div>
                      )}
                    </td>
                    <td className="p-2">{x.priority}</td>
                    <td className="p-2 text-xs">
                      {fmt(x.last_run_at)}
                      <div className="text-muted-foreground">
                        {x.next_run_at ? fmt(x.next_run_at) : "—"}
                      </div>
                    </td>
                    <td className="p-2 text-xs">
                      {x.ok} /{" "}
                      <span className={x.failed ? "font-bold text-destructive" : ""}>
                        {x.failed}
                      </span>
                    </td>
                    <td className="p-2 text-xs">{fmt(x.updated_at)}</td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        {c.designer && (
                          <IB l={tr("au.simulation.6")} onClick={() => openDesigner(x.id)}>
                            <PencilRuler className="size-4" />
                          </IB>
                        )}
                        {c.clone && (
                          <IB
                            l={tr("au.rules.10")}
                            onClick={() =>
                              act(() => rpc("au_rule_clone", { _id: x.id }), tr("au.rules.11"))
                            }
                          >
                            <Copy className="size-4" />
                          </IB>
                        )}
                        {(c.versions || c.owner) && (
                          <IB l={tr("au.rules.12")} onClick={() => setHist(x.id)}>
                            <History className="size-4" />
                          </IB>
                        )}
                        {["draft", "needs_changes", "rejected"].includes(x.status) &&
                          (c.edit || c.create) && (
                            <IB
                              l={tr("au.rules.13")}
                              onClick={() =>
                                act(() => rpc("au_rule_validate", { _id: x.id }), tr("au.rules.14"))
                              }
                            >
                              <CheckCircle2 className="size-4" />
                            </IB>
                          )}
                        {["validated", "simulated"].includes(x.status) && c.simulate && (
                          <IB
                            l={tr("au.rules.15")}
                            onClick={() =>
                              act(async () => {
                                const r = await rpc<Any>("au_rule_simulate", {
                                  _id: x.id,
                                });
                                if (!r.ok) throw new Error(r.error);
                              }, tr("au.rules.16"))
                            }
                          >
                            <FlaskConical className="size-4" />
                          </IB>
                        )}
                        {x.status === "simulated" && c.submit && (
                          <IB
                            l={tr("au.d_designer.68")}
                            onClick={async () => {
                              if (
                                await ask(
                                  tr("au.rules.19", {
                                    p1: x.risk === "low" ? tr("au.rules.17") : tr("au.rules.18"),
                                  }),
                                  { ok: tr("au.d_designer.35") },
                                )
                              )
                                void act(
                                  () => rpc("au_rule_submit", { _id: x.id }),
                                  tr("au.rules.20"),
                                );
                            }}
                          >
                            <Send className="size-4" />
                          </IB>
                        )}
                        {(x.status === "approved" || x.status === "paused") && c.activate && (
                          <IB
                            l={tr("au.d_designer.38")}
                            onClick={async () => {
                              if (
                                await ask(tr("au.rules.21"), {
                                  ok: tr("au.d_designer.38"),
                                  destructive: true,
                                })
                              )
                                void act(
                                  () =>
                                    rpc("au_rule_set_active", {
                                      _id: x.id,
                                      _on: true,
                                    }),
                                  tr("au.d_designer.39"),
                                );
                            }}
                          >
                            <Power className="size-4" />
                          </IB>
                        )}
                        {x.active && c.pause && (
                          <IB
                            l={tr("au.rules.22")}
                            onClick={() =>
                              act(
                                () =>
                                  rpc("au_rule_set_active", {
                                    _id: x.id,
                                    _on: false,
                                  }),
                                tr("au.d_designer.40"),
                              )
                            }
                          >
                            <PowerOff className="size-4" />
                          </IB>
                        )}
                        {x.active && c.rerun && (
                          <IB
                            l={tr("au.rules.23")}
                            onClick={async () => {
                              if (
                                await ask(tr("au.rules.24"), {
                                  ok: tr("au.rules.25"),
                                })
                              )
                                void act(
                                  () => rpc("au_rule_run_now", { _id: x.id }),
                                  tr("au.rules.26"),
                                );
                            }}
                          >
                            <Play className="size-4" />
                          </IB>
                        )}
                        {c.archive &&
                          (x.status === "archived" ? (
                            <IB
                              l={tr("au.rules.27")}
                              onClick={() =>
                                act(
                                  () =>
                                    rpc("au_rule_archive", {
                                      _id: x.id,
                                      _on: false,
                                    }),
                                  tr("au.rules.28"),
                                )
                              }
                            >
                              <ArchiveRestore className="size-4" />
                            </IB>
                          ) : (
                            <IB
                              l={tr("au.templates.110")}
                              onClick={async () => {
                                if (
                                  await ask(tr("au.rules.29"), {
                                    ok: tr("au.templates.110"),
                                  })
                                )
                                  void act(
                                    () =>
                                      rpc("au_rule_archive", {
                                        _id: x.id,
                                        _on: true,
                                      }),
                                    tr("au.rules.30"),
                                  );
                              }}
                            >
                              <Archive className="size-4" />
                            </IB>
                          ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pager page={page} total={total} size={PAGE} set={setPage} />
        </div>
      )}
      {hist && (
        <Versions
          id={hist}
          onClose={() => setHist(null)}
          onRestored={() => {
            refresh();
          }}
        />
      )}
    </div>
  );
}

export const IB = ({
  l,
  onClick,
  children,
}: {
  l: string;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    aria-label={l}
    title={l}
    onClick={onClick}
    className="grid size-8 place-items-center rounded-lg border hover:border-primary/50 hover:text-primary"
  >
    {children}
  </button>
);
export function Pager({
  page,
  total,
  size,
  set,
}: {
  page: number;
  total: number;
  size: number;
  set: (p: number) => void;
}) {
  useLang();
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="flex items-center justify-between border-t p-2 text-xs text-muted-foreground">
      <span>{tr("au.rules.42", { total, p2: page + 1, pages })}</span>
      <div className="flex gap-1">
        <button
          disabled={page === 0}
          onClick={() => set(page - 1)}
          className="rounded border px-2 py-1 disabled:opacity-40"
        >
          {tr("au.rules.43")}
        </button>
        <button
          disabled={page + 1 >= pages}
          onClick={() => set(page + 1)}
          className="rounded border px-2 py-1 disabled:opacity-40"
        >
          {tr("au.rules.44")}
        </button>
      </div>
    </div>
  );
}

function Versions({
  id,
  onClose,
  onRestored,
}: {
  id: string;
  onClose: () => void;
  onRestored: () => void;
}) {
  useLang();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["au-rule", id],
    queryFn: () => rpc<Any>("au_rule_get", { _id: id }),
  });
  const restore = async (v: number) => {
    if (!(await ask(tr("au.rules.31", { v }), { ok: tr("au.rules.32") }))) return;
    try {
      await rpc("au_rule_restore_version", { _id: id, _version: v });
      toast.success(tr("au.rules.33"));
      qc.invalidateQueries({ queryKey: ["au-rule", id] });
      onRestored();
    } catch (e) {
      toast.error(serverMsg(arabicError(e)));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>{q.data?.name ?? tr("au.rules.34")}</DialogTitle>
        </DialogHeader>
        {q.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={arabicError(q.error)} />
        ) : (
          <div className="space-y-4 text-sm">
            <p className="rounded-lg bg-muted/50 p-2 text-xs">{tr("au.rules.45")}</p>
            <div>
              <h4 className="mb-1 font-bold">{tr("au.rules.34")}</h4>
              {(q.data.versions as Any[]).length === 0 ? (
                <p className="text-xs text-muted-foreground">{tr("au.rules.46")}</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {(q.data.versions as Any[]).map((v) => (
                    <li key={v.version} className="flex items-center justify-between gap-2 p-2">
                      <div>
                        <span className="font-semibold">{tr("au.runs.37", { p1: v.version })}</span>
                        {v.is_live ? (
                          <span className="ms-2 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                            {tr("au.x.live")}
                          </span>
                        ) : v.is_approved ? (
                          <span className="ms-2 rounded-full bg-secondary px-2 py-0.5 text-[11px]">
                            {tr("au.x.currentApproved")}
                          </span>
                        ) : null}
                        <div className="text-xs text-muted-foreground">
                          {tr("au.rules.47", {
                            p1: v.approved_by ?? "—",
                            p2: fmt(v.approved_at),
                            p3: ((v.definition?.steps ?? []) as Any[]).length,
                          })}
                        </div>
                      </div>
                      {q.data.caps?.restore && (
                        <button
                          onClick={() => void restore(v.version)}
                          className="rounded-lg border px-2 py-1 text-xs hover:border-primary/50"
                        >
                          {tr("au.rules.48")}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4 className="mb-1 font-bold">{tr("au.rules.49")}</h4>
              <ul className="max-h-60 divide-y overflow-auto rounded-lg border text-xs">
                {(q.data.audit as Any[]).map((a, i) => (
                  <li key={i} className="flex justify-between gap-2 p-2">
                    <span>
                      {AUDIT_ACT[a.action] ?? a.action}
                      {a.details?.version ? tr("au.rules.35", { p1: a.details.version }) : ""}
                    </span>
                    <span className="text-muted-foreground">
                      {a.by ?? "—"} · {fmt(a.at)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
