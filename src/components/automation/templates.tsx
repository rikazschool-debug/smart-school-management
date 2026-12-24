import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Bot,
  Copy,
  Eye,
  Layers,
  Loader2,
  Search,
  Sparkles,
  Archive,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { sanadAutomationDraft } from "@/lib/sanad-automation.functions";
import { SanadInspection } from "./sanad-inspection";
import { can, fmt, rpc, useOrgSchools, useRegistry, type Any, type AuMe } from "./lib";
import { tr, useLang } from "@/i18n";
import { lazy } from "./lazy";

const RISK = lazy<Record<string, [string, string]>>(() => ({
  low: [tr("au.templates.1"), "bg-primary/10 text-primary"],
  medium: [tr("au.templates.2"), "bg-warning/15 text-warning-foreground"],
  high: [tr("au.templates.3"), "bg-destructive/10 text-destructive"],
}));
const TPL_ST = lazy<Record<string, [string, string]>>(() => ({
  ready: [tr("au.templates.4"), "bg-primary/10 text-primary"],
  draft: [tr("au.templates.5"), "bg-muted text-muted-foreground"],
  archived: [tr("au.templates.6"), "bg-muted text-muted-foreground"],
}));
const OPS = lazy<Record<string, string>>(() => ({
  eq: tr("au.templates.7"),
  neq: tr("au.templates.8"),
  gt: tr("au.templates.9"),
  lt: tr("au.templates.10"),
  gte: tr("au.templates.11"),
  lte: tr("au.templates.12"),
  contains: tr("au.templates.13"),
  not_contains: tr("au.templates.14"),
  in: tr("au.templates.15"),
  not_in: tr("au.templates.16"),
  between: tr("au.templates.17"),
  empty: tr("au.templates.18"),
  not_empty: tr("au.templates.19"),
  before: tr("au.templates.20"),
  after: tr("au.templates.21"),
  within_days: tr("au.templates.22"),
}));
const SCHED = lazy<Record<string, string>>(() => ({
  daily: tr("au.templates.23"),
  weekly: tr("au.templates.24"),
  monthly: tr("au.templates.25"),
  condition: tr("au.templates.26"),
  on_change: tr("au.templates.27"),
  hourly: tr("au.templates.28"),
  manual: tr("au.templates.29"),
}));
const DOW = lazy(() => [
  tr("au.templates.30"),
  tr("au.templates.31"),
  tr("au.templates.32"),
  tr("au.templates.33"),
  tr("au.templates.34"),
  tr("au.templates.35"),
  tr("au.templates.36"),
]);
const Pill = ({ s }: { s: [string, string] | undefined }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${s?.[1] ?? ""}`}
  >
    {s?.[0]}
  </span>
);

/** Human Arabic outline of a definition (same JSON the engine runs); placeholders show the customisable value names. */
function useOutline(orgId: string) {
  const reg = useRegistry(orgId);
  const vl = useMemo(
    () =>
      new Map<string, string>(
        ((reg.data?.variables ?? []) as Any[]).map((v) => [`${v.event_code}|${v.key}`, v.label]),
      ),
    [reg.data],
  );
  const rl = useMemo(
    () =>
      new Map<string, string>(
        ((reg.data?.recipients ?? []) as Any[]).map((v) => [v.code, v.label]),
      ),
    [reg.data],
  );
  const val = (v: unknown, params: Any[]) => {
    const s = typeof v === "string" ? v : JSON.stringify(v);
    const m = /^\$[pm]:(\w+)$/.exec(s ?? "");
    if (m) {
      const p = params.find((x) => x.key === m[1]);
      return `«${p?.label ?? m[1]}»`;
    }
    return v === true ? tr("au.templates.37") : v === false ? tr("au.templates.38") : s;
  };
  const cond = (ev: string, w: Any, params: Any[]): string =>
    !w
      ? ""
      : w.all
        ? (w.all as Any[]).map((x) => cond(ev, x, params)).join(tr("au.templates.39"))
        : w.any
          ? (w.any as Any[]).map((x) => cond(ev, x, params)).join(tr("au.templates.40"))
          : `${vl.get(`${ev}|${w.var}`) ?? w.var} ${OPS[w.op] ?? w.op} ${w.value === undefined ? "" : val(w.value, params)}`;
  const who = (st: Any) =>
    [
      ...((st.recipients ?? []) as string[]).map((c) => rl.get(c) ?? c),
      ...((st.groups ?? []) as Any[]).map((g) =>
        g.by === "record"
          ? (rl.get(g.code) ?? g.code)
          : g.by === "role"
            ? (rl.get(g.role) ?? g.role)
            : tr("au.templates.41"),
      ),
      ...(st.to ? [rl.get(st.to) ?? st.to] : []),
    ].join(tr("au.templates.42"));
  const steps = (ev: string, list: Any[], params: Any[], depth = 0): { d: number; t: string }[] =>
    list.flatMap((st) => {
      const me = (t: string) => ({ d: depth, t });
      switch (st.type) {
        case "notify":
          return [me(tr("au.templates.43", { p1: who(st) || "—", p2: st.title }))];
        case "reminder":
          return [me(tr("au.templates.44", { p1: who(st) || "—", p2: st.title }))];
        case "escalate":
          return [me(tr("au.templates.45", { p1: who(st) || "—", p2: st.title }))];
        case "wait":
          return [
            me(
              tr("au.templates.47", {
                p1:
                  typeof st.minutes === "number"
                    ? tr("au.templates.46", {
                        p1: Math.round(st.minutes / 1440),
                      })
                    : val(st.minutes, params),
              }),
            ),
          ];
        case "wait_until":
          return [
            me(tr("au.templates.48", { p1: cond(ev, st.when, params) })),
            ...steps(ev, st.timeout ?? [], params, depth + 1).map((x) => ({
              ...x,
              t: tr("au.templates.49", { p1: x.t }),
            })),
          ];
        case "if":
          return [
            me(tr("au.templates.50", { p1: cond(ev, st.when, params) })),
            ...steps(ev, st.then ?? [], params, depth + 1),
            ...((st.else ?? []).length
              ? [{ d: depth, t: tr("au.templates.51") }, ...steps(ev, st.else, params, depth + 1)]
              : []),
          ];
        case "stop":
          return [me(tr("au.templates.52"))];
        case "report":
          return [
            me(
              tr("au.templates.55", {
                p1: st.title,
                p2: who({ groups: st.share }) || "—",
                p3: st.notify ? tr("au.templates.53") : tr("au.templates.54"),
              }),
            ),
          ];
        case "hr_letter":
          return [me(tr("au.templates.56"))];
        case "mt_request":
          return [me(tr("au.templates.57", { p1: st.title }))];
        default:
          return [me(st.type)];
      }
    });
  return (t: { event: string; def: Any; params?: Any[] }) => {
    const p = t.params ?? [],
      s = t.def?.schedule ?? {};
    return {
      when: [
        SCHED[s.type] ?? s.type,
        s.type === "weekly"
          ? DOW[s.dow]
          : s.type === "monthly"
            ? tr("au.templates.58", { p1: s.day })
            : null,
        s.at,
      ]
        .filter(Boolean)
        .join(" · "),
      mode: t.def?.mode === "batch" ? tr("au.templates.59") : tr("au.templates.60"),
      cond: cond(t.event, t.def?.when, p),
      steps: steps(t.event, t.def?.steps ?? [], p),
    };
  };
}

function Flow({ o }: { o: ReturnType<ReturnType<typeof useOutline>> }) {
  useLang();
  return (
    <ol className="space-y-1.5 text-sm" aria-label={tr("au.templates.61")}>
      <li className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5">
        <b>{tr("au.templates.87")}</b> {o.when} — {o.mode}
      </li>
      {o.cond && (
        <li className="rounded-lg border bg-background px-3 py-1.5">
          <b>{tr("au.templates.88")}</b> {o.cond}
        </li>
      )}
      {o.steps.map((s, i) => (
        <li
          key={i}
          style={{ marginInlineStart: s.d * 18 }}
          className="rounded-lg border bg-background px-3 py-1.5"
        >
          {s.t}
        </li>
      ))}
    </ol>
  );
}

export function TemplatesTab({
  orgId,
  me,
  openDesigner,
}: {
  orgId: string;
  me: AuMe;
  openDesigner: (id: string) => void;
}) {
  useLang();
  const list = useQuery({
    queryKey: ["au-templates", orgId],
    queryFn: () => rpc<Any[]>("au_tpl_list", { _org: orgId }),
  });
  const [q, setQ] = useState(""),
    [cat, setCat] = useState(""),
    [scope, setScope] = useState(""),
    [open, setOpen] = useState<string | null>(null);
  const canUse = can(me, "au_manage.designer");
  const all = list.data ?? [];
  const cats = [...new Set(all.map((t) => t.category as string))].sort();
  const shown = all.filter(
    (t) =>
      (!cat || t.category === cat) &&
      (!scope || t.scope === scope) &&
      (!q.trim() || `${t.name} ${t.description} ${t.event_label}`.includes(q.trim())),
  );
  const sel = all.find((t) => t.id === open);
  return (
    <div className="space-y-4">
      {canUse && <SanadPanel orgId={orgId} me={me} openDesigner={openDesigner} />}
      <section className="rounded-2xl border bg-card p-4 shadow-sm">
        <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="relative block">
            <span className="sr-only">{tr("au.templates.89")}</span>
            <Search
              className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground"
              aria-hidden
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tr("au.templates.62")}
              className="h-10 w-full rounded-xl border bg-background ps-9 pe-3 text-sm"
            />
          </label>
          <select
            aria-label={tr("au.templates.63")}
            className={selectCls()}
            value={cat}
            onChange={(e) => setCat(e.target.value)}
          >
            <option value="">{tr("au.templates.90")}</option>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            aria-label={tr("au.templates.64")}
            className={selectCls()}
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">{tr("au.templates.91")}</option>
            <option value="platform">{tr("au.templates.92")}</option>
            <option value="org">{tr("au.templates.93")}</option>
          </select>
        </div>
        {list.isLoading ? (
          <LoadingState />
        ) : list.error ? (
          <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
        ) : !shown.length ? (
          <EmptyState title={tr("au.templates.65")} hint={tr("au.templates.66")} />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((t) => (
              <article
                key={t.id}
                className={`flex min-w-0 flex-col rounded-xl border bg-background p-3 ${open === t.id ? "ring-2 ring-primary" : ""}`}
              >
                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-secondary-foreground">
                    {t.category}
                  </span>
                  <Pill s={RISK[t.risk]} />
                  {t.scope === "org" && <Pill s={TPL_ST[t.status]} />}
                </div>
                <h3 className="font-bold leading-7">{t.name}</h3>
                <p className="mt-1 line-clamp-3 text-xs leading-6 text-muted-foreground">
                  {t.description}
                </p>
                <dl className="mt-2 space-y-0.5 text-[11px] text-muted-foreground">
                  <div>
                    <dt className="inline">{tr("au.templates.94")} </dt>
                    <dd className="inline">{t.event_label}</dd>
                  </div>
                  <div>
                    <dt className="inline">{tr("au.templates.95")} </dt>
                    <dd className="inline">
                      {t.version}
                      {t.used ? tr("au.templates.67", { p1: t.used }) : ""}
                    </dd>
                  </div>
                </dl>
                <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                  {t.problem ? (
                    <span className="text-[11px] font-semibold text-warning-foreground">
                      {tr("au.x.needsSetup")}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                      <CheckCircle2 className="size-3.5" />
                      {tr("au.x.ready")}
                    </span>
                  )}
                  <Button
                    size="sm"
                    variant={open === t.id ? "default" : "outline"}
                    onClick={() => setOpen(open === t.id ? null : t.id)}
                  >
                    <Eye className="size-4" />
                    {tr("au.templates.96")}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {sel && (
        <TemplateDetail
          key={sel.id}
          orgId={orgId}
          t={sel}
          me={me}
          canUse={canUse}
          openDesigner={openDesigner}
        />
      )}
      {me.owner && <OrgTemplateTools orgId={orgId} />}
    </div>
  );
}

function TemplateDetail({
  orgId,
  t,
  me,
  canUse,
  openDesigner,
}: {
  orgId: string;
  t: Any;
  me: AuMe;
  canUse: boolean;
  openDesigner: (id: string) => void;
}) {
  useLang();
  const qc = useQueryClient();
  const outline = useOutline(orgId);
  const schools = useOrgSchools(orgId);
  const params = (t.params ?? []) as Any[];
  const isChoice = (p: Any) => p.type === "letter_template" || p.type === "mt_category";
  const choices = (p: Any): Any[] =>
    (t.choices?.[p.key] ?? (p.type === "letter_template" ? t.letters : null) ?? []) as Any[];
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      params.map((p) => [p.key, isChoice(p) ? (choices(p)[0]?.id ?? "") : String(p.default ?? "")]),
    ),
  );
  const [name, setName] = useState(t.name as string),
    [school, setSchool] = useState(""),
    [busy, setBusy] = useState(false);
  async function use() {
    setBusy(true);
    try {
      const v = Object.fromEntries(
        params.map((p) => [p.key, isChoice(p) ? vals[p.key] : Number(vals[p.key])]),
      );
      const id = await rpc<string>("au_tpl_use", {
        _org: orgId,
        _id: t.id,
        _name: name,
        _schools: school ? [school] : null,
        _vals: v,
      });
      toast.success(tr("au.templates.68"));
      void qc.invalidateQueries({ queryKey: ["au-templates", orgId] });
      void qc.invalidateQueries({ queryKey: ["au-rules"] });
      openDesigner(id);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function setStatus(s: string) {
    try {
      await rpc("au_tpl_set_status", { _id: t.id, _status: s });
      toast.success(tr("au.templates.69"));
      void qc.invalidateQueries({ queryKey: ["au-templates", orgId] });
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  return (
    <section
      className="rounded-2xl border bg-card p-4 shadow-sm"
      aria-label={tr("au.templates.70", { p1: t.name })}
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          <div>
            <h3 className="text-base font-bold">{t.name}</h3>
            <p className="text-sm text-muted-foreground">
              {t.goal ? tr("au.templates.71", { p1: t.goal }) : t.description}
            </p>
          </div>
          <Flow o={outline(t)} />
          {t.changelog?.length > 0 && (
            <details className="rounded-lg border bg-background p-2 text-xs">
              <summary className="cursor-pointer font-semibold">{tr("au.templates.97")}</summary>
              <ul className="mt-2 space-y-1">
                {(t.changelog as Any[]).map((c) => (
                  <li key={c.v}>
                    {tr("au.templates.98", { p1: c.v, p2: c.note ?? "—" })}{" "}
                    <span className="text-muted-foreground">({fmt(c.at)})</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div className="min-w-0 space-y-3 rounded-xl border bg-background p-3">
          <h4 className="text-sm font-bold">{tr("au.templates.99")}</h4>
          {t.problem && (
            <p className="rounded-lg bg-warning/10 p-2 text-xs text-warning-foreground">
              {t.problem}
            </p>
          )}
          <label className="block text-xs font-semibold">
            {tr("au.templates.100")}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border bg-card px-2 text-sm font-normal"
            />
          </label>
          {params.map((p) =>
            isChoice(p) ? (
              <label key={p.key} className="block text-xs font-semibold">
                {p.label}
                <select
                  className={selectCls("mt-1 w-full")}
                  value={vals[p.key] ?? ""}
                  onChange={(e) => setVals({ ...vals, [p.key]: e.target.value })}
                >
                  <option value="">{tr("au.templates.101")}</option>
                  {choices(p).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label key={p.key} className="block text-xs font-semibold">
                {p.label}
                {p.unit ? ` (${p.unit})` : ""}
                <input
                  type="number"
                  min={p.min}
                  max={p.max}
                  step={p.type === "number" ? "any" : 1}
                  value={vals[p.key] ?? ""}
                  onChange={(e) => setVals({ ...vals, [p.key]: e.target.value })}
                  className="mt-1 h-9 w-full rounded-lg border bg-card px-2 text-sm font-normal"
                />
                <span className="mt-0.5 block font-normal text-muted-foreground">
                  {tr("au.templates.102", { p1: p.min, p2: p.max })}
                </span>
              </label>
            ),
          )}
          <label className="block text-xs font-semibold">
            {tr("au.templates.103")}{" "}
            <select
              className={selectCls("mt-1 w-full")}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            >
              <option value="">{tr("au.templates.104")}</option>
              {(schools.data ?? [])
                .filter((s) => s.is_active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          <p className="text-[11px] leading-5 text-muted-foreground">{tr("au.templates.105")}</p>
          {canUse ? (
            <Button
              className="w-full"
              disabled={busy || (!!t.problem && !params.some(isChoice))}
              onClick={() => void use()}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}
              {tr("au.templates.106")}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">{tr("au.templates.107")}</p>
          )}
          {me.owner && t.scope === "org" && (
            <div className="flex flex-wrap gap-2 border-t pt-2">
              {t.status !== "ready" && (
                <Button size="sm" variant="outline" onClick={() => void setStatus("ready")}>
                  <CheckCircle2 className="size-4" />
                  {tr("au.templates.108")}
                </Button>
              )}
              {t.status === "ready" && (
                <Button size="sm" variant="outline" onClick={() => void setStatus("draft")}>
                  <RotateCcw className="size-4" />
                  {tr("au.templates.109")}
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => void setStatus("archived")}>
                <Archive className="size-4" />
                {tr("au.templates.110")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** System manager: save an existing rule draft as a group template (new versions on each save; approval separate). */
function OrgTemplateTools({ orgId }: { orgId: string }) {
  useLang();
  const qc = useQueryClient();
  const rules = useQuery({
    queryKey: ["au-rules", orgId, "tpl-source"],
    queryFn: () => rpc<Any>("au_rules_list", { _org: orgId, _limit: 100 }),
  });
  const tpls = useQuery({
    queryKey: ["au-templates", orgId],
    queryFn: () => rpc<Any[]>("au_tpl_list", { _org: orgId }),
  });
  const [rule, setRule] = useState(""),
    [target, setTarget] = useState(""),
    [name, setName] = useState(""),
    [desc, setDesc] = useState(""),
    [cat, setCat] = useState(""),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  const orgT = (tpls.data ?? []).filter((t) => t.scope === "org");
  async function save() {
    setBusy(true);
    try {
      await rpc("au_tpl_save", {
        _org: orgId,
        _id: target || null,
        _rule: rule,
        _name: name,
        _description: desc,
        _category: cat,
        _note: note || null,
      });
      toast.success(target ? tr("au.templates.72") : tr("au.templates.73"));
      setNote("");
      void qc.invalidateQueries({ queryKey: ["au-templates", orgId] });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rounded-2xl border bg-card p-4 shadow-sm">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold">
        <Layers className="size-4 text-primary" />
        {tr("au.templates.111")}
      </summary>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <select
          aria-label={tr("au.templates.74")}
          className={selectCls()}
          value={rule}
          onChange={(e) => {
            setRule(e.target.value);
            const r = ((rules.data?.rows ?? []) as Any[]).find((x) => x.id === e.target.value);
            if (r && !name) {
              setName(r.name);
              setDesc(r.description ?? "");
            }
          }}
        >
          <option value="">{tr("au.templates.112")}</option>
          {((rules.data?.rows ?? []) as Any[]).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("au.templates.75")}
          className={selectCls()}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="">{tr("au.templates.113")}</option>
          {orgT.map((t) => (
            <option key={t.id} value={t.id}>
              {tr("au.templates.114", { p1: t.name })}
            </option>
          ))}
        </select>
        <input
          aria-label={tr("au.templates.76")}
          placeholder={tr("au.templates.76")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-10 rounded-xl border bg-background px-3 text-sm"
        />
        <input
          aria-label={tr("au.templates.63")}
          placeholder={tr("au.templates.77")}
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          className="h-10 rounded-xl border bg-background px-3 text-sm"
        />
        <textarea
          aria-label={tr("au.templates.78")}
          placeholder={tr("au.templates.78")}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          className="min-h-16 rounded-xl border bg-background p-3 text-sm md:col-span-2"
        />
        <input
          aria-label={tr("au.templates.79")}
          placeholder={tr("au.templates.80")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="h-10 rounded-xl border bg-background px-3 text-sm md:col-span-2"
        />
      </div>
      <Button
        className="mt-3"
        disabled={
          busy || !rule || name.trim().length < 3 || desc.trim().length < 5 || cat.trim().length < 2
        }
        onClick={() => void save()}
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        {tr("au.templates.115")}
      </Button>
      <p className="mt-2 text-[11px] text-muted-foreground">{tr("au.templates.116")}</p>
    </details>
  );
}

/** «سند»: Arabic description → draft checked by the engine; saved only when the user presses save, never approved or activated. */
function SanadPanel({
  orgId,
  me,
  openDesigner,
}: {
  orgId: string;
  me: AuMe;
  openDesigner: (id: string) => void;
}) {
  useLang();
  const ask = useServerFn(sanadAutomationDraft);
  const outline = useOutline(orgId);
  const qc = useQueryClient();
  const [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [res, setRes] = useState<Any>(null),
    [saving, setSaving] = useState(false);
  async function run() {
    setBusy(true);
    setRes(null);
    try {
      setRes(await ask({ data: { orgId, text } }));
    } catch (e) {
      setRes({ error: arabicError(e) });
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setSaving(true);
    try {
      const id = await rpc<string>("au_rule_save_full", {
        _org: orgId,
        _id: null,
        _name: res.name,
        _description: res.description || null,
        _event: res.event,
        _schools: null,
        _def: res.def,
        _layout: null,
      });
      toast.success(tr("au.templates.81"));
      void qc.invalidateQueries({ queryKey: ["au-rules"] });
      openDesigner(id);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <section
      className="rounded-2xl border border-primary/25 bg-primary/5 p-4 shadow-sm"
      aria-label={tr("au.templates.82")}
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
          <Bot className="size-4" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold">{tr("au.templates.117")}</h3>
          <p className="text-xs text-muted-foreground">{tr("au.templates.118")}</p>
        </div>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1200}
        aria-label={tr("au.templates.83")}
        placeholder={tr("au.templates.84")}
        className="min-h-20 w-full rounded-xl border bg-card p-3 text-sm leading-7"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button disabled={busy || text.trim().length < 10} onClick={() => void run()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {busy ? tr("au.templates.85") : tr("au.templates.86")}
        </Button>
        {busy && <span className="text-xs text-muted-foreground">{tr("au.x.mayTakeMinute")}</span>}
      </div>
      <SanadInspection orgId={orgId} me={me} />
      {res && (
        <div className="mt-3 space-y-2 rounded-xl border bg-card p-3 text-sm" aria-live="polite">
          {res.error && <p className="text-destructive">{res.error}</p>}
          {res.refused && <p className="text-destructive">{res.refused}</p>}
          {!res.def && res.questions?.length > 0 && (
            <div>
              <p className="font-semibold">{tr("au.templates.119")}</p>
              <ul className="list-disc ps-5">
                {(res.questions as string[]).map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          {res.def && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <b>{res.name}</b>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px]">
                  {res.event_label}
                </span>
                {res.ok ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                    <CheckCircle2 className="size-3.5" />
                    {tr("au.templates.120")}
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-destructive">
                    {tr("au.templates.121", { p1: res.problem })}
                  </span>
                )}
              </div>
              {res.summary && (
                <p className="whitespace-pre-line text-xs leading-6 text-muted-foreground">
                  {res.summary}
                </p>
              )}
              <Flow o={outline({ event: res.event, def: res.def })} />
              {res.questions?.length > 0 && (
                <div className="text-xs">
                  <p className="font-semibold">{tr("au.templates.122")}</p>
                  <ul className="list-disc ps-5">
                    {(res.questions as string[]).map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
              {res.similar?.length > 0 && (
                <p className="rounded-lg bg-warning/10 p-2 text-xs text-warning-foreground">
                  {tr("au.templates.123", {
                    p1: (res.similar as Any[]).map((s) => s.name).join(tr("au.templates.42")),
                  })}
                </p>
              )}
              {res.template && (
                <p className="text-xs">
                  {tr("au.templates.124")} <b>{res.template.name}</b> {tr("au.templates.125")}
                </p>
              )}
              <Button disabled={!res.ok || saving} onClick={() => void save()}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                {tr("au.templates.126")}
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
