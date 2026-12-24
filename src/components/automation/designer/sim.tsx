import { groupLabel } from "./groups";
import { CheckCircle2, XCircle, Clock, Users, AlertTriangle } from "lucide-react";
import { fmt, type Any } from "../lib";
import { serverMsg } from "./meta";
import { tr, useLang } from "@/i18n";
import { lazy } from "../lazy";

const RC = (r: Any, c: string) =>
  ((r?.recipients ?? []) as Any[]).find((x) => x.code === c)?.label ?? c;
const STEP = lazy<Record<string, string>>(() => ({
  notify: tr("au.d_sim.1"),
  reminder: tr("au.d_sim.2"),
  escalate: tr("au.d_sim.3"),
  task: tr("au.d_sim.4"),
  review: tr("au.d_sim.5"),
}));
const EXCL = lazy<Record<string, string>>(() => ({
  outside_scope: tr("au.d_sim.6"),
  condition_false: tr("au.d_sim.7"),
}));
/** Read-only rendering of au_simulate_def: the engine computed everything; nothing was sent or written. */
export function SimResult({ s, r }: { s: Any; r: Any }) {
  useLang();
  if (!s) return null;
  if (!s.ok)
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
        {tr("au.d_sim.19", { p1: serverMsg(String(s.error ?? "")) })}
      </div>
    );
  const items = (s.items ?? []) as Any[];
  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-lg border border-primary/30 bg-primary/5 p-2 text-xs">
        {tr("au.d_sim.20")}
      </div>
      {s.partial && (
        <div className="rounded-lg border border-warning/50 bg-warning/10 p-2 text-xs">
          {tr("au.x.simPartial")}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border p-2">
          <div className="text-xs text-muted-foreground">{tr("au.d_sim.21")}</div>
          <div className="text-xl font-bold">{s.matched}</div>
        </div>
        <div className="rounded-lg border p-2">
          <div className="text-xs text-muted-foreground">{tr("au.d_sim.22")}</div>
          <div className="text-xl font-bold">{s.excluded}</div>
        </div>
        <div className="rounded-lg border p-2">
          <div className="text-xs text-muted-foreground">{tr("au.d_sim.23")}</div>
          <div className="text-xs font-semibold">
            {s.next_run ? fmt(s.next_run) : tr("au.d_sim.8")}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" />
          {s.quiet?.on && s.quiet?.start
            ? tr("au.d_sim.9", {
                p1: String(s.quiet.start).slice(0, 5),
                p2: String(s.quiet.end).slice(0, 5),
              })
            : tr("au.d_sim.10")}
        </span>
        <span>
          {tr("au.d_sim.24", {
            p1: s.limits?.max_per_user_day,
            p2: s.limits?.family_max_day,
            p3: s.limits?.cap_defer_days,
          })}
        </span>
        {s.workdays_only && <span>· {tr("au.x.workdaysOnly")}</span>}
      </div>
      {(s.other_rules ?? []).length > 0 && (
        <div className="rounded-lg border border-warning/50 bg-warning/10 p-2 text-xs">
          <AlertTriangle className="me-1 inline size-3.5" />
          {tr("au.x.otherRules")}
          {(s.other_rules as Any[]).map((x, i) => (
            <span key={i} className="ms-1 font-semibold">
              {tr("au.d_sim.25", {
                p1: x.name,
                p2: x.priority,
                p3: x.active ? tr("au.d_sim.11") : "",
              })}
            </span>
          ))}
        </div>
      )}
      {(s.preview ?? []).length > 0 && (
        <div className="space-y-1">
          <div className="text-xs font-bold text-muted-foreground">{tr("au.d_sim.26")}</div>
          {(s.preview as Any[]).map((p, i) => (
            <div key={i} className="rounded-lg border bg-card p-2 shadow-sm">
              <div className="font-semibold">
                {p.step === "escalate" ? tr("au.d_props.43") : ""}
                {p.title}
              </div>
              <div className="text-xs text-muted-foreground">{p.body}</div>
              {p.wa_text && (
                <div className="mt-2 border-t pt-2">
                  <span className="text-xs font-semibold">
                    {tr("au.d_sim.27", { p1: p.wa_template })}
                  </span>
                  <p className="whitespace-pre-wrap text-sm leading-6">{p.wa_text}</p>
                </div>
              )}
              {p.wa_missing?.length > 0 && (
                <p className="mt-1 text-xs text-destructive">
                  {tr("au.d_sim.28", {
                    p1: (p.wa_missing as string[]).join(tr("au.templates.42")),
                  })}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      <div>
        <div className="mb-1 text-xs font-bold text-muted-foreground">
          {tr("au.x.matchedRecs")}{" "}
          {s.matched > items.length ? tr("au.d_sim.12", { p1: items.length }) : ""}
        </div>
        {items.length === 0 ? (
          <p className="text-xs text-muted-foreground">{tr("au.d_sim.29")}</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-auto">
            {items.map((it, i) => (
              <li key={i} className="rounded-md border p-2">
                <div className="flex items-center gap-1 font-semibold">
                  <CheckCircle2 className="size-3.5 text-primary" />
                  {it.label}
                  <span className="ms-auto text-xs font-normal text-muted-foreground">
                    {it.school ?? tr("au.page.137")}
                  </span>
                </div>
                {it.grouped && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {tr("au.d_sim.30", {
                      p1: it.count,
                      p2: it.partial ? tr("au.d_sim.13") : "",
                      p3: it.total,
                    })}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap gap-1">
                  {(it.recipients as Any[]).map((x, j) => (
                    <span
                      key={j}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${x.eligible ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
                    >
                      <Users className="size-3" />
                      {STEP[x.step] ?? x.step}:{" "}
                      {x.group
                        ? tr("au.d_sim.14", {
                            p1: x.group,
                            p2: groupLabel(x.via),
                            p3: x.names?.length
                              ? " — " + (x.names as string[]).join(tr("au.templates.42"))
                              : "",
                          })
                        : RC(r, x.code)}{" "}
                      — {tr("au.x.eligible", { n: x.eligible })}
                      {x.none ? tr("au.d_sim.15") : ""}
                      {x.excluded ? tr("au.d_sim.16", { p1: x.excluded }) : ""}
                      {x.would_defer ? tr("au.d_sim.17", { p1: x.would_defer }) : ""}
                      {x.conflicts ? tr("au.d_sim.18", { p1: x.conflicts }) : ""}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {(s.excluded_items ?? []).length > 0 && (
        <details className="rounded-md border p-2">
          <summary className="cursor-pointer text-xs font-bold text-muted-foreground">
            {tr("au.d_sim.31")}
          </summary>
          <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto text-xs">
            {(s.excluded_items as Any[]).map((x, i) => (
              <li key={i} className="flex gap-1">
                <XCircle className="size-3.5 text-muted-foreground" />
                {x.label} — {EXCL[x.reason] ?? x.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
