import { arLoc } from "./lazy";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Zap,
  SlidersHorizontal,
  Play,
  Clock,
  Activity,
  Settings2,
  ListTree,
  PencilRuler,
  FlaskConical,
  OctagonAlert,
  CalendarClock,
  ScrollText,
  ShieldAlert,
  ClipboardCheck,
  UserCog,
  MessageSquareText,
  BookOpenText,
  LibraryBig,
  type LucideIcon,
} from "lucide-react";
import { AutomationNav } from "./navigation";
import { ChannelsTab } from "./channels-tab";
import { ApprovalsTab } from "./approvals";
import { AccessTab } from "./access";
import { TemplatesTab } from "./templates";
import { can, rpc as auRpc, type AuMe } from "./lib";
import { ask, askText } from "@/components/confirm";
import { Dashboard } from "./dashboard";
import { RulesTab } from "./rules";
import { RunsTab, AuditTab } from "./runs";
import { Designer } from "./designer/designer";
import { SimulationTab } from "./simulation";
import { supabase } from "@/integrations/supabase/client";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { selectCls } from "@/components/ui/native-select";
import { tr, useLang, fmtDate } from "@/i18n";
import { lazy } from "./lazy";

export type AuTab =
  | "overview"
  | "rules"
  | "designer"
  | "approvals"
  | "events"
  | "conditions"
  | "actions"
  | "schedule"
  | "simulate"
  | "monitor"
  | "failed"
  | "existing"
  | "audit"
  | "channels"
  | "access"
  | "settings"
  | "templates";
export type TabDef = { k: AuTab; l: string; i: LucideIcon };
/** Grouped so the working tabs stay scannable. */
export const AU_GROUPS = lazy<{ l: string; d: string; i: LucideIcon; tabs: TabDef[] }[]>(() => [
  {
    l: tr("au.page.1"),
    d: tr("au.page.2"),
    i: LayoutDashboard,
    tabs: [
      { k: "overview", i: LayoutDashboard, l: tr("au.page.3") },
      { k: "rules", i: ListTree, l: tr("au.page.4") },
      { k: "templates", i: LibraryBig, l: tr("au.page.5") },
      { k: "designer", i: PencilRuler, l: tr("au.page.6") },
      { k: "approvals", i: ClipboardCheck, l: tr("au.page.7") },
    ],
  },
  {
    l: tr("au.page.8"),
    d: tr("au.page.9"),
    i: BookOpenText,
    tabs: [
      { k: "events", i: Zap, l: tr("au.page.10") },
      { k: "conditions", i: SlidersHorizontal, l: tr("au.page.11") },
      { k: "actions", i: Play, l: tr("au.page.12") },
      { k: "schedule", i: Clock, l: tr("au.page.13") },
    ],
  },
  {
    l: tr("au.page.14"),
    d: tr("au.page.15"),
    i: Activity,
    tabs: [
      { k: "simulate", i: FlaskConical, l: tr("au.page.16") },
      { k: "monitor", i: Activity, l: tr("au.page.17") },
      { k: "failed", i: OctagonAlert, l: tr("au.page.18") },
      { k: "existing", i: CalendarClock, l: tr("au.page.19") },
      { k: "channels", i: MessageSquareText, l: tr("au.page.20") },
      { k: "audit", i: ScrollText, l: tr("au.page.21") },
    ],
  },
  {
    l: tr("au.page.22"),
    d: tr("au.page.23"),
    i: Settings2,
    tabs: [
      { k: "access", i: UserCog, l: tr("au.page.24") },
      { k: "settings", i: Settings2, l: tr("au.page.25") },
    ],
  },
]);
export const AU_TABS: TabDef[] = lazy<TabDef[]>(() => AU_GROUPS.flatMap((g) => g.tabs));
/** Which permission opens each tab (server re-checks every call). "owner" = system manager only, never delegable. */
const TAB_PERM: Record<AuTab, string[] | "owner"> = {
  overview: ["au_view.dashboard"],
  rules: ["au_view.rules"],
  designer: ["au_manage.designer"],
  approvals: ["au_control.review", "au_control.approve", "au_control.reject"],
  events: ["au_view.events"],
  conditions: ["au_view.conditions"],
  actions: ["au_view.actions"],
  schedule: ["au_view.schedule"],
  simulate: ["au_manage.simulate"],
  monitor: ["au_view.runs"],
  failed: ["au_view.failed"],
  existing: ["au_view.jobs"],
  channels: ["au_view.runs"],
  audit: ["au_view.audit"],
  access: "owner",
  settings: "owner",
  templates: ["au_view.center"],
};
export const tabAllowed = (me: AuMe | null | undefined, t: AuTab) => {
  const p = TAB_PERM[t];
  return !!me && (me.owner || (p !== "owner" && p.some((k) => can(me, k))));
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const EV_ST = lazy<Record<string, [string, string]>>(() => ({
  tested: [tr("au.page.26"), "bg-primary/15 text-primary"],
  wired: [tr("au.page.27"), "bg-primary/10 text-primary"],
  registered: [tr("au.page.28"), "bg-muted text-muted-foreground"],
  blocked: [tr("au.page.29"), "bg-destructive/10 text-destructive"],
}));
const AC_ST = lazy<Record<string, [string, string]>>(() => ({
  ready: [tr("au.page.30"), "bg-primary/15 text-primary"],
  registered: [tr("au.page.31"), "bg-muted text-muted-foreground"],
  forbidden: [tr("au.page.32"), "bg-destructive/10 text-destructive"],
}));
const SEC_ST = lazy<Record<string, string>>(() => ({
  wired: tr("au.page.27"),
  pending: tr("au.page.28"),
  excluded: tr("au.page.33"),
}));
const DELIV = lazy<Record<string, string>>(() => ({
  captured_instant: tr("au.page.34"),
  scheduled_scan: tr("au.page.35"),
}));
const MANAGE = lazy<Record<string, [string, string]>>(() => ({
  keep: [tr("au.page.36"), "bg-muted text-muted-foreground"],
  candidate: [tr("au.page.37"), "bg-primary/10 text-primary"],
  later: [tr("au.page.38"), "bg-muted text-muted-foreground"],
  engine: [tr("au.page.39"), "bg-primary/15 text-primary"],
}));
const SKIP = lazy<Record<string, string>>(() => ({
  not_allowed: tr("au.page.40"),
  "conflict:other_rule_first": tr("au.page.41"),
  "cap:deferred_next_day": tr("au.page.42"),
  "cap:cancelled_after_0_days": tr("au.page.43"),
  "loop_guard:automated_source": tr("au.page.44"),
  "task:no_authorized_assignee": tr("au.page.45"),
  "review:no_authorized_assignee": tr("au.page.46"),
}));
const skipLabel = (k: string) =>
  SKIP[k] ??
  (k.startsWith("not_allowed")
    ? `${SKIP["not_allowed"]} (${k.split(":")[1]})`
    : k.startsWith("cap:cancelled")
      ? tr("au.page.47")
      : k);
const SENS = lazy<Record<string, string>>(() => ({
  normal: tr("au.page.48"),
  sensitive: tr("au.page.49"),
  restricted: tr("au.page.50"),
}));
const TYPE = lazy<Record<string, string>>(() => ({
  number: tr("au.page.51"),
  percent: tr("au.page.52"),
  text: tr("au.page.53"),
  status: tr("au.page.54"),
  date: tr("au.page.55"),
  bool: tr("au.page.56"),
  uuid: tr("au.page.57"),
}));
const Badge = ({ s }: { s: [string, string] | undefined }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${s?.[1] ?? ""}`}
  >
    {s?.[0]}
  </span>
);

function DelegationNote({ me }: { me: AuMe }) {
  useLang();
  const d = me.delegations[0] as {
    all_schools: boolean;
    schools: string[];
    ends_at: string | null;
    live: boolean;
  };
  return (
    <p className="rounded-xl border border-primary/20 bg-primary/5 p-2.5 text-xs">
      {tr("au.x.delegBanner")}
      {d.all_schools
        ? tr("au.page.58")
        : d.schools.length
          ? tr("au.page.59", { p1: d.schools.join(tr("au.templates.42")) })
          : ""}
      {d.ends_at ? tr("au.page.60", { p1: fmtDate(d.ends_at) }) : ""}. {tr("au.x.delegScope")}
    </p>
  );
}
function useRegistry(orgId: string) {
  return useQuery({
    queryKey: ["au-registry", orgId],
    queryFn: async () => {
      const r = await supabase.rpc("au_registry" as never, { _org: orgId } as never);
      if (r.error) throw r.error;
      return r.data as unknown as Any;
    },
  });
}

export function AutomationPage({
  orgId,
  tab,
  rule,
  me,
}: {
  orgId: string;
  tab: AuTab;
  rule?: string | undefined;
  me: AuMe;
}) {
  useLang();
  const navigate = useNavigate();
  const q = useRegistry(orgId);
  const allowed = tabAllowed(me, tab);
  // a hidden tab opened by URL is refused here too and logged; the server would refuse its calls anyway
  useEffect(() => {
    if (!allowed)
      void auRpc("au_log_denied", { _org: orgId, _what: `tab:${tab}` }).catch(() => undefined);
  }, [allowed, orgId, tab]);
  const go = (t: AuTab, r?: string) =>
    navigate({
      to: "/app/automation",
      search: r ? { tab: t, rule: r } : { tab: t },
    });
  return (
    <div className="space-y-4">
      <AutomationNav
        groups={AU_GROUPS.map((group) => ({
          ...group,
          tabs: group.tabs.filter((item) => tabAllowed(me, item.k)),
        })).filter((group) => group.tabs.length > 0)}
        tab={tab}
        onSelect={(nextTab) => go(nextTab)}
      />
      {!me.owner && me.delegations.length > 0 && <DelegationNote me={me} />}
      {!allowed ? (
        <ForbiddenState />
      ) : (
        <>
          {tab === "overview" && (
            <>
              <Dashboard orgId={orgId} />
              {q.data && <Overview r={q.data} />}
            </>
          )}
          {tab === "rules" && (
            <RulesTab orgId={orgId} me={me} openDesigner={(id) => go("designer", id)} />
          )}
          {tab === "designer" && (
            <Designer
              key={rule ?? "new"}
              orgId={orgId}
              ruleId={rule}
              me={me}
              onRule={(id) => go("designer", id)}
            />
          )}
          {tab === "templates" && (
            <TemplatesTab orgId={orgId} me={me} openDesigner={(id) => go("designer", id)} />
          )}
          {tab === "approvals" && (
            <ApprovalsTab orgId={orgId} openDesigner={(id) => go("designer", id)} />
          )}
          {tab === "access" && <AccessTab orgId={orgId} />}
          {tab === "simulate" && (
            <SimulationTab orgId={orgId} openDesigner={(id) => go("designer", id)} />
          )}
          {tab === "monitor" && (
            <>
              <RunsTab orgId={orgId} />
              <EngineHealth orgId={orgId} />
            </>
          )}
          {tab === "failed" && <RunsTab key="failed" orgId={orgId} failed />}
          {tab === "existing" && <ExistingJobs orgId={orgId} />}
          {tab === "audit" && <AuditTab orgId={orgId} />}
          {tab === "channels" && (
            <ChannelsTab orgId={orgId} canSync={me.owner || can(me, "au_manage.designer")} />
          )}
          {tab === "settings" && <SettingsTab orgId={orgId} />}
          {["events", "conditions", "actions", "schedule"].includes(tab) &&
            (q.isLoading ? (
              <LoadingState />
            ) : q.error ? (
              <ErrorState message={arabicError(q.error)} />
            ) : (
              q.data && (
                <>
                  {tab === "events" && <Events r={q.data} />}
                  {tab === "conditions" && <Conditions r={q.data} />}
                  {tab === "actions" && <Actions r={q.data} />}
                  {tab === "schedule" && <Schedule r={q.data} />}
                </>
              )
            ))}
        </>
      )}
    </div>
  );
}

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border bg-card p-4 shadow-sm">
    <h3 className="mb-3 text-sm font-bold">{title}</h3>
    {children}
  </section>
);
const Stat = ({ l, v, hint }: { l: string; v: number | string; hint?: string | undefined }) => (
  <div className="rounded-xl border bg-background p-3">
    <div className="text-xs text-muted-foreground">{l}</div>
    <div className="mt-1 text-2xl font-bold">{v}</div>
    {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
  </div>
);

function Overview({ r }: { r: Any }) {
  useLang();
  const ev: Any[] = r.events,
    ac: Any[] = r.actions,
    sec: Any[] = r.sections,
    g = r.gaps;
  const n = (a: Any[], f: (x: Any) => boolean) => a.filter(f).length;
  const gapCount =
    g.unregistered_sections.length +
    g.sections_without_events.length +
    g.events_bad_section.length +
    g.excluded_without_reason.length;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
        {tr("au.page.131")}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          l={tr("au.page.61")}
          v={sec.length}
          hint={tr("au.page.62", {
            p1: n(sec, (s) => s.status === "wired"),
            p2: n(sec, (s) => s.status === "pending"),
            p3: n(sec, (s) => s.status === "excluded"),
          })}
        />
        <Stat
          l={tr("au.page.63")}
          v={ev.length}
          hint={tr("au.page.64", {
            p1: n(ev, (e) => ["wired", "tested"].includes(e.status)),
            p2: n(ev, (e) => e.status === "blocked"),
          })}
        />
        <Stat
          l={tr("au.page.65")}
          v={`${r.variables.length} / ${r.operators.length}`}
          hint={tr("au.page.66")}
        />
        <Stat
          l={tr("au.page.67")}
          v={ac.length}
          hint={tr("au.page.68", {
            p1: n(ac, (a) => a.readiness === "ready"),
            p2: n(ac, (a) => a.readiness === "forbidden"),
          })}
        />
      </div>
      <Card title={tr("au.page.69")}>
        {gapCount === 0 ? (
          <p className="text-sm text-muted-foreground">{tr("au.page.132")}</p>
        ) : (
          <ul className="list-disc space-y-1 ps-5 text-sm">
            {g.unregistered_sections.map((s: Any) => (
              <li key={s.key}>{tr("au.page.133", { p1: s.label })}</li>
            ))}
            {g.sections_without_events.map((s: string) => (
              <li key={s}>{tr("au.page.134", { s })}</li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Events({ r }: { r: Any }) {
  useLang();
  const [st, setSt] = useState("");
  const [area, setArea] = useState("");
  const secs = Object.fromEntries((r.sections as Any[]).map((s) => [s.key, s]));
  const rc: Record<string, string> = Object.fromEntries(
    (r.recipients as Any[]).map((x) => [x.code, x.label]),
  );
  const rows = (r.events as Any[]).filter(
    (e) => (!st || e.status === st) && (!area || e.area === area),
  );
  return (
    <Card title={tr("au.page.70", { p1: rows.length })}>
      <div className="mb-3 flex flex-wrap gap-2">
        <select className={selectCls()} value={st} onChange={(e) => setSt(e.target.value)}>
          <option value="">{tr("au.channels_tab.35")}</option>
          {Object.entries(EV_ST).map(([k, v]) => (
            <option key={k} value={k}>
              {v[0]}
            </option>
          ))}
        </select>
        <select className={selectCls()} value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">{tr("au.page.135")}</option>
          <option value="school">{tr("au.page.136")}</option>
          <option value="central">{tr("au.page.137")}</option>
          <option value="shared">{tr("au.page.138")}</option>
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b text-start">
              {[
                tr("au.page.71"),
                tr("au.page.72"),
                tr("au.templates.64"),
                tr("au.page.73"),
                tr("au.page.74"),
                tr("au.page.75"),
                tr("au.page.76"),
                tr("au.page.77"),
                tr("au.page.78"),
                tr("au.channels_tab.27"),
              ].map((h) => (
                <th key={h} className="p-2 text-start font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.code} className="border-b align-top last:border-0">
                <td className="p-2 font-semibold">
                  {e.label}
                  <div className="font-mono text-xs font-normal text-muted-foreground" dir="ltr">
                    {e.code}
                  </div>
                </td>
                <td className="p-2">{secs[e.section]?.label ?? e.section}</td>
                <td className="p-2 font-mono text-xs" dir="ltr">
                  {e.source}
                </td>
                <td className="p-2">{e.timing}</td>
                <td className="p-2 text-xs">{DELIV[e.delivery] ?? "—"}</td>
                <td className="p-2">{SENS[e.sensitivity]}</td>
                <td className="p-2 text-xs">
                  {(e.recipients ?? []).map((c: string) => rc[c] ?? c).join(tr("au.templates.42"))}
                  {(e.covered ?? []).length > 0 && (
                    <div className="text-muted-foreground">
                      {tr("au.page.139", {
                        p1: (e.covered as string[])
                          .map((c) => rc[c] ?? c)
                          .join(tr("au.templates.42")),
                      })}
                    </div>
                  )}
                </td>
                <td className="p-2 text-xs">{e.dedupe}</td>
                <td className="p-2 text-xs">
                  {e.existing ?? "—"}
                  {e.note && <div className="text-muted-foreground">{e.note}</div>}
                </td>
                <td className="p-2">
                  <Badge s={EV_ST[e.status]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Conditions({ r }: { r: Any }) {
  useLang();
  const ev = Object.fromEntries((r.events as Any[]).map((e) => [e.code, e.label]));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={tr("au.page.79")}>
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              {[tr("au.page.71"), tr("au.page.80"), tr("au.page.81"), tr("au.page.82")].map((h) => (
                <th key={h} className="p-2 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(r.variables as Any[]).map((v) => (
              <tr key={v.event_code + v.key} className="border-b last:border-0">
                <td className="p-2">{ev[v.event_code]}</td>
                <td className="p-2 font-semibold">{v.label}</td>
                <td className="p-2">{TYPE[v.type]}</td>
                <td className="p-2 text-xs" dir="ltr">
                  {(v.options ?? []).join(" · ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title={tr("au.page.83")}>
        <table className="w-full text-sm">
          <tbody>
            {(r.operators as Any[]).map((o) => (
              <tr key={o.code} className="border-b last:border-0">
                <td className="p-2 font-semibold">{o.label}</td>
                <td className="p-2 text-xs text-muted-foreground">
                  {(o.types as string[]).map((t) => TYPE[t]).join(tr("au.templates.42"))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted-foreground">{tr("au.page.140")}</p>
      </Card>
    </div>
  );
}

function Actions({ r }: { r: Any }) {
  useLang();
  return (
    <div className="space-y-4">
      <Card title={tr("au.page.67")}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                {[
                  tr("au.page.84"),
                  tr("au.page.85"),
                  tr("au.page.86"),
                  tr("au.page.87"),
                  tr("au.page.88"),
                  tr("au.page.89"),
                  tr("au.channels_tab.27"),
                ].map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(r.actions as Any[]).map((a) => (
                <tr key={a.code} className="border-b align-top last:border-0">
                  <td className="p-2 font-semibold">
                    {a.label}
                    {a.note && (
                      <div className="text-xs font-normal text-muted-foreground">{a.note}</div>
                    )}
                  </td>
                  <td className="p-2 text-xs">{a.service}</td>
                  <td className="p-2 text-xs">
                    {(a.required ?? []).join(tr("au.templates.42")) || "—"}
                  </td>
                  <td className="p-2">{a.risk}</td>
                  <td className="p-2">
                    {a.needs_human ? tr("au.templates.37") : tr("au.templates.38")}
                  </td>
                  <td className="p-2 text-xs">{a.retry ?? "—"}</td>
                  <td className="p-2">
                    <Badge s={AC_ST[a.readiness]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title={tr("au.page.76")}>
        <div className="flex flex-wrap gap-2">
          {(r.recipients as Any[]).map((x) => (
            <span
              key={x.code}
              className={`rounded-full border px-3 py-1 text-xs ${x.available ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground"}`}
            >
              {x.label}
              {x.available ? tr("au.page.90") : ""}
            </span>
          ))}
        </div>
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {(r.recipients as Any[])
            .filter(
              (x) =>
                ["teacher", "supervisor", "manager", "guardian"].includes(x.code) || !x.available,
            )
            .map((x) => (
              <li key={x.code}>
                <span className="font-semibold text-foreground">{x.label}:</span> {x.resolver}
              </li>
            ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{tr("au.page.141")}</p>
      </Card>
    </div>
  );
}

function Schedule({ r }: { r: Any }) {
  useLang();
  return (
    <Card title={tr("au.page.91")}>
      <ul className="divide-y text-sm">
        {(r.triggers as Any[]).map((t) => (
          <li key={t.code} className="flex items-start justify-between gap-3 py-2.5">
            <div>
              <div className="font-semibold">{t.label}</div>
              {t.note && <div className="text-xs text-muted-foreground">{t.note}</div>}
            </div>
            <span
              className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${t.available ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}
            >
              {t.available ? tr("au.page.92") : tr("au.page.93")}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        {tr("au.page.142", { p1: Object.values(SEC_ST).join(" / ") })}
      </p>
    </Card>
  );
}

function rpc<T>(fn: string, args: Record<string, unknown>) {
  return supabase.rpc(fn as never, args as never) as unknown as Promise<{
    data: T;
    error: { message: string } | null;
  }>;
}
const fmt = (t?: string | null) =>
  t
    ? new Date(t).toLocaleString(arLoc("ar-SA"), {
        timeZone: "Asia/Riyadh",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
const JOB_ST = lazy<Record<string, string>>(() => ({
  queued: tr("au.channels_tab.2"),
  done: tr("au.page.94"),
  cancelled: tr("au.page.95"),
  dead: tr("au.page.96"),
}));
function EngineHealth({ orgId }: { orgId: string }) {
  useLang();
  const m = useQuery({
    queryKey: ["au-monitor", orgId],
    refetchInterval: 30000,
    queryFn: async () => {
      const r = await rpc<Any>("au_monitor", { _org: orgId });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  if (m.isLoading) return <LoadingState />;
  if (m.error) return <ErrorState message={arabicError(m.error)} />;
  const d = m.data ?? {};
  return (
    <div className="space-y-4">
      <Card title={tr("au.page.97")}>
        {Object.keys(d.skips_24h ?? {}).length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr("au.page.143")}</p>
        ) : (
          <ul className="divide-y text-sm">
            {Object.entries(d.skips_24h as Record<string, number>).map(([k, n]) => (
              <li key={k} className="flex justify-between gap-3 py-2">
                <span>{skipLabel(k)}</span>
                <span className="font-bold">{n}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          {tr("au.x.deferredNow", {
            cap: d.deferred_cap ?? 0,
            pending: d.outbox_pending ?? 0,
          })}
          {d.oldest_queued_s != null ? tr("au.page.98", { p1: d.oldest_queued_s }) : ""}.
        </p>
      </Card>
      <Card title={tr("au.page.99")}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                {[
                  tr("au.channels_tab.24"),
                  tr("au.page.100"),
                  tr("au.page.101"),
                  tr("au.page.102"),
                  tr("au.page.94"),
                  tr("au.page.103"),
                  tr("au.page.104"),
                  tr("au.page.105"),
                  tr("au.page.106"),
                ].map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(d.runs ?? []).map((x: Any) => (
                <tr key={x.id} className="border-b last:border-0">
                  <td className="p-2 text-xs">{fmt(x.started_at)}</td>
                  <td className="p-2">{x.ms} ms</td>
                  <td className="p-2">{x.scanned ?? 0}</td>
                  <td className="p-2">{x.events ?? 0}</td>
                  <td className="p-2">{x.jobs_done ?? 0}</td>
                  <td className="p-2">{x.cancelled ?? 0}</td>
                  <td className="p-2">{x.deferred ?? 0}</td>
                  <td className="p-2">{x.jobs_failed ?? 0}</td>
                  <td className="p-2">{x.lat_avg_ms != null ? `${x.lat_avg_ms} ms` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function ExistingJobs({ orgId }: { orgId: string }) {
  useLang();
  const ex = useQuery({
    queryKey: ["au-existing", orgId],
    queryFn: async () => {
      const r = await rpc<Any>("au_existing_jobs", { _org: orgId });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  if (ex.isLoading) return <LoadingState />;
  if (ex.error) return <ErrorState message={arabicError(ex.error)} />;
  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
        {tr("au.page.144")}
      </p>
      <Card title={tr("au.page.107")}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                {[
                  tr("au.page.108"),
                  tr("au.page.109"),
                  tr("au.page.110"),
                  tr("au.page.111"),
                  tr("au.page.112"),
                  tr("au.page.113"),
                  tr("au.page.114"),
                  tr("au.page.115"),
                ].map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {((ex.data?.jobs ?? []) as Any[]).map((x) => (
                <tr key={x.job} className="border-b align-top last:border-0">
                  <td className="p-2 font-mono text-xs" dir="ltr">
                    {x.job}
                  </td>
                  <td className="p-2 text-xs">
                    <div className="font-semibold">{x.section ?? "—"}</div>
                    <div className="text-muted-foreground">{x.purpose}</div>
                  </td>
                  <td className="p-2 text-xs">
                    <div>{x.recipients}</div>
                    <div className="text-muted-foreground" dir="ltr">
                      {x.settings}
                    </div>
                  </td>
                  <td className="p-2 font-mono text-xs" dir="ltr">
                    {x.schedule}
                  </td>
                  <td className="p-2 text-xs">
                    {fmt(x.last?.start)} {x.last?.status === "succeeded" ? "✓" : x.last ? "✗" : ""}
                  </td>
                  <td className="p-2 text-xs">
                    {x.runs_24h} /{" "}
                    <span className={x.failed_24h ? "font-bold text-destructive" : ""}>
                      {x.failed_24h}
                    </span>
                  </td>
                  <td className="p-2 text-xs">
                    {x.avg_ms_24h != null ? `${x.avg_ms_24h} ms` : "—"}
                  </td>
                  <td className="p-2 text-xs">
                    <Badge s={MANAGE[x.manage]} />
                    <div className="mt-1 text-muted-foreground">{x.reason}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title={tr("au.page.116")}>
        <div className="grid gap-3 md:grid-cols-2">
          {((ex.data?.blocked ?? []) as Any[]).map((g) => (
            <div key={g.section} className="rounded-xl border bg-background p-3">
              <div className="mb-1 text-sm font-semibold">{g.section}</div>
              <ul className="space-y-1 text-xs">
                {(g.events as Any[]).map((e) => (
                  <li key={e.code}>
                    {e.label}{" "}
                    <span className="text-muted-foreground">— {e.existing ?? e.note ?? ""}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{tr("au.page.145")}</p>
      </Card>
    </div>
  );
}

const DOW = lazy(() => [
  tr("au.templates.30"),
  tr("au.templates.31"),
  tr("au.templates.32"),
  tr("au.templates.33"),
  tr("au.templates.34"),
  tr("au.templates.35"),
  tr("au.templates.36"),
]);
function SettingsTab({ orgId }: { orgId: string }) {
  useLang();
  const qc = useQueryClient();
  const m = useQuery({
    queryKey: ["au-monitor", orgId],
    queryFn: async () => {
      const r = await rpc<Any>("au_monitor", { _org: orgId });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  if (m.isLoading) return <LoadingState />;
  if (m.error) return <ErrorState message={arabicError(m.error)} />;
  const st = m.data?.settings ?? {};
  const kill = async (on: boolean) => {
    const reason = on
      ? await askText(tr("au.page.117"), {
          required: true,
          ok: tr("au.page.118"),
        })
      : (await ask(tr("au.page.119"), { ok: tr("au.page.120") }))
        ? ""
        : null;
    if (reason === null) return;
    const r = await rpc("au_set_kill", {
      _org: orgId,
      _on: on,
      _reason: on ? reason : null,
    });
    if (r.error) toast.error(arabicError(r.error));
    else {
      toast.success(on ? tr("au.page.121") : tr("au.page.122"));
      qc.invalidateQueries({ queryKey: ["au-monitor", orgId] });
      qc.invalidateQueries({ queryKey: ["au-dash"] });
    }
  };
  return (
    <div className="space-y-4">
      <section
        className={`rounded-2xl border p-4 shadow-sm ${st.kill_switch ? "border-destructive/40 bg-destructive/5" : "bg-card"}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <ShieldAlert className="size-4" />
              {tr("au.page.146")}
            </h3>
            <p className="text-xs text-muted-foreground">
              {st.kill_switch ? tr("au.page.123", { p1: st.reason ?? "—" }) : tr("au.page.124")}
            </p>
          </div>
          <button
            onClick={() => void kill(!st.kill_switch)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${st.kill_switch ? "border hover:border-primary/50" : "bg-destructive text-destructive-foreground"}`}
          >
            {st.kill_switch ? tr("au.page.125") : tr("au.page.126")}
          </button>
        </div>
      </section>
      <SettingsForm
        orgId={orgId}
        s={st}
        onSaved={() => qc.invalidateQueries({ queryKey: ["au-monitor", orgId] })}
      />
      <Card title={tr("au.page.127")}>
        <ul className="grid gap-2 text-sm md:grid-cols-2">
          <li>{tr("au.page.147")}</li>
          <li>{tr("au.page.148", { p1: st.per_org_batch ?? 100 })}</li>
          <li>{tr("au.page.149")}</li>
          <li>{tr("au.page.150")}</li>
          <li>{tr("au.page.151")}</li>
          <li>{tr("au.page.152")}</li>
        </ul>
      </Card>
      <Card title={tr("au.page.128")}>
        <ul className="list-disc space-y-1 ps-5 text-sm">
          <li>{tr("au.page.153")}</li>
          <li>{tr("au.page.154")}</li>
          <li>{tr("au.page.155")}</li>
          <li>{tr("au.page.156")}</li>
        </ul>
      </Card>
    </div>
  );
}
function SettingsForm({ orgId, s, onSaved }: { orgId: string; s: Any; onSaved: () => void }) {
  useLang();
  const [qs, setQs] = useState<string>(s.quiet_start?.slice(0, 5) ?? "");
  const [qe, setQe] = useState<string>(s.quiet_end?.slice(0, 5) ?? "");
  const [wd, setWd] = useState<number[]>(s.workdays ?? [0, 1, 2, 3, 4]);
  const [mx, setMx] = useState<number>(s.max_per_user_day ?? 20);
  const [busy, setBusy] = useState(false);
  const [fm, setFm] = useState<number>(s.family_max_day ?? 3);
  const [dd, setDd] = useState<number>(s.cap_defer_days ?? 3);
  const [mr, setMr] = useState<boolean>(s.merge_rules ?? true);
  const save = async () => {
    setBusy(true);
    const r = await rpc("au_settings_save", {
      _org: orgId,
      _quiet_start: qs || null,
      _quiet_end: qe || null,
      _workdays: wd,
      _max: mx,
      _family_max: fm,
      _cap_defer_days: dd,
      _merge_rules: mr,
    });
    setBusy(false);
    if (r.error) toast.error(arabicError(r.error));
    else {
      toast.success(tr("au.page.129"));
      onSaved();
    }
  };
  const inp = "rounded-lg border bg-background px-3 py-2 text-sm";
  return (
    <Card title={tr("au.page.130")}>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span className="font-semibold">{tr("au.page.157")}</span>
          <input
            type="time"
            className={`${inp} w-full`}
            value={qs}
            onChange={(e) => setQs(e.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-semibold">{tr("au.page.158")}</span>
          <input
            type="time"
            className={`${inp} w-full`}
            value={qe}
            onChange={(e) => setQe(e.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-semibold">{tr("au.page.159")}</span>
          <input
            type="number"
            min={1}
            max={200}
            className={`${inp} w-full`}
            value={mx}
            onChange={(e) => setMx(Number(e.target.value))}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-semibold">{tr("au.page.160")}</span>
          <input
            type="number"
            min={1}
            max={10}
            className={`${inp} w-full`}
            value={fm}
            onChange={(e) => setFm(Number(e.target.value))}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-semibold">{tr("au.page.161")}</span>
          <input
            type="number"
            min={0}
            max={7}
            className={`${inp} w-full`}
            value={dd}
            onChange={(e) => setDd(Number(e.target.value))}
          />
        </label>
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" checked={mr} onChange={(e) => setMr(e.target.checked)} />
          <span className="font-semibold">{tr("au.page.162")}</span>
        </label>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{tr("au.page.163")}</p>
      <div className="mt-4">
        <div className="mb-2 text-sm font-semibold">{tr("au.page.164")}</div>
        <div className="flex flex-wrap gap-2">
          {DOW.map((l, i) => {
            const on = wd.includes(i);
            return (
              <button
                key={l}
                type="button"
                onClick={() => setWd(on ? wd.filter((x) => x !== i) : [...wd, i].sort())}
                className={`rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : ""}`}
              >
                {l}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{tr("au.page.165")}</p>
      </div>
      <div className="mt-4">
        <button
          disabled={busy}
          onClick={save}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {tr("au.page.166")}
        </button>
      </div>
    </Card>
  );
}
