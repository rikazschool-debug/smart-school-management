import { cloneElement, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Files, GitCompareArrows, Layers, Plus, Target } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import type { SvMe, SvSearch } from "./model";
import {
  LO_KIND,
  LO_VIEWS,
  ORIGIN,
  pctChangeText,
  type Compare,
  type LoView,
  type Mastery,
  type Measure,
  type Refs,
} from "./lo-model";
import { sv4 as call } from "./pd-api";
import { MeasureDetail } from "./lo-measure";
import { ActionsView } from "./lo-actions";
import { AchievementDocuments } from "./achievement";
import type { Action } from "./act-model";
import { useT, tr } from "@/i18n";

export function useLo<T>(
  key: unknown[],
  fn: string,
  args: Record<string, unknown>,
  enabled = true,
) {
  return useQuery({
    queryKey: ["sv5", ...key],
    enabled,
    retry: false,
    queryFn: async () => {
      const r = await db.rpc(fn, args);
      if (r.error) throw r.error;
      return r.data as T;
    },
  });
}

/** «نواتج التعلم» — measures from existing tests or documented files; every number comes from sv5_* on the server. */
export function LearningOutcomes({
  org,
  me,
  sp,
  go,
}: {
  org: string;
  me: SvMe;
  sp: SvSearch;
  go: (s: SvSearch, replace?: boolean) => void;
}) {
  const tr = useT();
  const view: LoView = sp.lo ?? "measures";
  const list = useLo<Measure[]>(
    ["list", org],
    "sv5_measure_list",
    { _org: org },
    view !== "documents",
  );
  const acts = useLo<Action[]>(["acts", org], "sv5_act_list", { _org: org }, view === "actions");
  const icons = {
    measures: BarChart3,
    compare: GitCompareArrows,
    mastery: Layers,
    actions: Target,
    documents: Files,
  };
  return (
    <div className="space-y-4">
      <nav aria-label={tr("ws19.lo.1")} className="flex flex-wrap gap-2 border-b pb-3">
        {(Object.keys(LO_VIEWS) as LoView[]).map((v) => {
          const I = icons[v];
          return (
            <Button
              key={v}
              variant={view === v ? "default" : "ghost"}
              onClick={() => go({ tab: "outcomes", lo: v })}
            >
              <I />
              {LO_VIEWS[v]}
            </Button>
          );
        })}
      </nav>
      <p className="text-sm text-muted-foreground">{tr("ws19.lo.2")}</p>
      {view === "documents" ? (
        <AchievementDocuments org={org} go={go} />
      ) : list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : (
        <>
          {view === "measures" &&
            (sp.id ? (
              <MeasureDetail
                id={sp.id}
                org={org}
                onBack={() => go({ tab: "outcomes", lo: "measures" }, false)}
                onAction={(id) => go({ tab: "outcomes", lo: "actions", id }, false)}
              />
            ) : (
              <Measures
                org={org}
                me={me}
                list={list.data ?? []}
                open={(id) => go({ tab: "outcomes", lo: "measures", id }, false)}
              />
            ))}
          {view === "compare" && <CompareView list={list.data ?? []} />}
          {view === "mastery" && <MasteryView org={org} me={me} />}
          {view === "actions" &&
            (acts.isLoading ? (
              <LoadingState />
            ) : acts.error ? (
              <ErrorState message={arabicError(acts.error)} onRetry={() => acts.refetch()} />
            ) : (
              <ActionsView
                org={org}
                me={me}
                list={acts.data ?? []}
                id={sp.id}
                open={(id) => go({ tab: "outcomes", lo: "actions", ...(id ? { id } : {}) }, false)}
              />
            ))}
        </>
      )}
    </div>
  );
}

function Measures({
  org,
  me,
  list,
  open,
}: {
  org: string;
  me: SvMe;
  list: Measure[];
  open: (id: string) => void;
}) {
  const tr = useT();
  const [mode, setMode] = useState<"" | "file" | "test">("");
  const [f, setF] = useState({ school: "", kind: "", q: "" });
  const canCreate = me.owner || me.schools.some((s) => s.principal) || me.live.length > 0;
  const rows = list.filter(
    (m) =>
      (!f.school || m.school_id === f.school) &&
      (!f.kind || m.kind === f.kind) &&
      (!f.q || `${m.title} ${m.subject} ${m.grade} ${m.teacher ?? ""}`.includes(f.q)),
  );
  return (
    <div className="space-y-3">
      {canCreate && !mode && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setMode("file")}>
            <Plus />
            {tr("ws19.lo.3")}
          </Button>
          <Button variant="outline" onClick={() => setMode("test")}>
            <Plus />
            {tr("ws19.lo.4")}
          </Button>
        </div>
      )}
      {mode === "file" && (
        <MeasureForm
          org={org}
          onDone={(id) => {
            setMode("");
            if (id) open(id);
          }}
        />
      )}
      {mode === "test" && (
        <FromTest
          org={org}
          onDone={(id) => {
            setMode("");
            if (id) open(id);
          }}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <select
          className={selectCls()}
          aria-label={tr("ws19.lo.5")}
          value={f.school}
          onChange={(e) => setF({ ...f, school: e.target.value })}
        >
          <option value="">{tr("ws19.lo.6")}</option>
          {me.schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          className={selectCls()}
          aria-label={tr("ws19.lo.7")}
          value={f.kind}
          onChange={(e) => setF({ ...f, kind: e.target.value })}
        >
          <option value="">{tr("ws19.lo.8")}</option>
          {Object.entries(LO_KIND).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <Input
          className="w-56"
          placeholder={tr("ws19.lo.9")}
          aria-label={tr("ws19.lo.10")}
          value={f.q}
          onChange={(e) => setF({ ...f, q: e.target.value })}
        />
      </div>
      {!rows.length ? (
        <EmptyState title={tr("ws19.lo.11")} hint={tr("ws19.lo.12")} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((m) => (
            <li key={m.id} className="rounded-lg border p-3">
              <div className="flex flex-wrap justify-between gap-2">
                <b>{m.title}</b>
                <span className="rounded bg-muted px-2 text-xs leading-6">{LO_KIND[m.kind]}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {m.school} · {m.subject} · {m.grade}
                {m.sections.length ? ` (${m.sections.join(tr("ws19.lo.13"))})` : ""} ·{" "}
                {m.period_label} · {m.measured_on}
              </p>
              <p className="text-xs text-muted-foreground">
                {tr("ws19.lo.14", {
                  p: String(ORIGIN[m.origin]),
                  scale_max: String(m.scale_max),
                })}
              </p>
              <p className="mt-1 text-sm">
                {tr("ws19.lo.15", {
                  targeted: String(m.counts.targeted),
                  present: String(m.counts.present),
                  absent: String(m.counts.absent),
                  exempt: String(m.counts.exempt),
                  missing: String(m.counts.missing),
                })}
              </p>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => open(m.id)}>
                {tr("ws19.lo.16")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Field wrapper: the control gets the field name as its accessible name (a wrapping label would also read the options). */
function L({
  t,
  children,
}: {
  t: string;
  children: React.ReactElement<{ "aria-label"?: string }>;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-medium">{t}</span>
      {cloneElement(children, { "aria-label": t })}
    </label>
  );
}

export function MeasureForm({
  org,
  m,
  onDone,
}: {
  org: string;
  m?: Measure;
  onDone: (id?: string) => void;
}) {
  const tr = useT();
  const refs = useLo<Refs>(["refs", org], "sv5_refs", { _org: org });
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState(() => ({
    school_id: m?.school_id ?? "",
    kind: m?.kind ?? "",
    title: m?.title ?? "",
    source_note: m?.source_note ?? "",
    measured_on: m?.measured_on ?? "",
    year_id: m?.year_id ?? "",
    term_id: m?.term_id ?? "",
    period_label: m?.period_label ?? "",
    grade_id: m?.grade_id ?? "",
    section_ids: m?.section_ids ?? [],
    subject_id: m?.subject_id ?? "",
    course_id: m?.course_id ?? "",
    scale_max: m ? String(m.scale_max) : "",
    scale_note: m?.scale_note ?? "",
  }));
  if (refs.isLoading) return <LoadingState />;
  if (refs.error || !refs.data) return <ErrorState message={arabicError(refs.error)} />;
  const r = refs.data;
  const sch = p.school_id || (r.schools.length === 1 ? r.schools[0]!.id : "");
  const by = <T extends { school_id: string }>(xs: T[]) => xs.filter((x) => x.school_id === sch);
  const set = (k: keyof typeof p, v: unknown) => setP((x) => ({ ...x, [k]: v }));
  const secs = by(r.sections).filter((s) => s.grade_id === p.grade_id && s.year_id === p.year_id);
  const courses = by(r.courses).filter(
    (c) =>
      c.subject_id === p.subject_id &&
      (!p.section_ids.length || p.section_ids.includes(c.section_id)),
  );
  async function save() {
    setBusy(true);
    try {
      const id = (await call(
        "sv5_measure_save",
        {
          _id: m?.id ?? null,
          _rev: m?.rev ?? null,
          _p: { ...p, school_id: sch },
        },
        tr("ws19.lo.17"),
      )) as string;
      await qc.invalidateQueries({ queryKey: ["sv5"] });
      onDone(id);
    } catch {
      /* shown */
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-lg border p-3" aria-label={tr("ws19.lo.18")}>
      <h3 className="font-semibold">{m ? tr("ws19.lo.19") : tr("ws19.lo.20")}</h3>
      <p className="text-sm text-muted-foreground">{tr("ws19.lo.21")}</p>
      <div className="grid gap-3 md:grid-cols-3">
        {!m && (
          <L t={tr("ws19.lo.22")}>
            <select
              className={selectCls()}
              value={sch}
              onChange={(e) =>
                setP({
                  ...p,
                  school_id: e.target.value,
                  grade_id: "",
                  section_ids: [],
                  subject_id: "",
                  course_id: "",
                  year_id: "",
                  term_id: "",
                })
              }
            >
              <option value="">{tr("ws19.lo.23")}</option>
              {r.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </L>
        )}
        <L t={tr("ws19.lo.24")}>
          <select
            className={selectCls()}
            value={p.kind}
            onChange={(e) => set("kind", e.target.value)}
          >
            <option value="">{tr("ws19.lo.23")}</option>
            {Object.entries(LO_KIND).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </L>
        <L t={tr("ws19.lo.25")}>
          <Input value={p.title} onChange={(e) => set("title", e.target.value)} />
        </L>
        <L t={tr("ws19.lo.26")}>
          <Input
            value={p.source_note}
            onChange={(e) => set("source_note", e.target.value)}
            placeholder={tr("ws19.lo.27")}
          />
        </L>
        <L t={tr("ws19.lo.28")}>
          <Input
            type="date"
            value={p.measured_on}
            onChange={(e) => set("measured_on", e.target.value)}
          />
        </L>
        <L t={tr("ws19.lo.29")}>
          <select
            className={selectCls()}
            value={p.year_id}
            onChange={(e) =>
              setP({
                ...p,
                year_id: e.target.value,
                term_id: "",
                section_ids: [],
              })
            }
          >
            <option value="">{tr("ws19.lo.23")}</option>
            {by(r.years).map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
        </L>
        <L t={tr("ws19.lo.30")}>
          <select
            className={selectCls()}
            value={p.term_id}
            onChange={(e) => set("term_id", e.target.value)}
          >
            <option value="">—</option>
            {by(r.terms)
              .filter((t) => t.year_id === p.year_id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
        </L>
        <L t={tr("ws19.lo.31")}>
          <Input
            value={p.period_label}
            onChange={(e) => set("period_label", e.target.value)}
            placeholder={tr("ws19.lo.32")}
          />
        </L>
        <L t={tr("ws19.lo.33")}>
          <select
            className={selectCls()}
            value={p.grade_id}
            onChange={(e) => setP({ ...p, grade_id: e.target.value, section_ids: [] })}
          >
            <option value="">{tr("ws19.lo.23")}</option>
            {by(r.grades).map((g) => (
              <option key={g.id} value={g.id}>
                {g.stage} — {g.name}
              </option>
            ))}
          </select>
        </L>
        <L t={tr("ws19.lo.34")}>
          <select
            className={selectCls()}
            value={p.subject_id}
            onChange={(e) => setP({ ...p, subject_id: e.target.value, course_id: "" })}
          >
            <option value="">{tr("ws19.lo.23")}</option>
            {by(r.subjects).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </L>
        <L t={tr("ws19.lo.35")}>
          <select
            className={selectCls()}
            value={p.course_id}
            onChange={(e) => set("course_id", e.target.value)}
          >
            <option value="">{tr("ws19.lo.36")}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {secs.find((s) => s.id === c.section_id)?.name ?? tr("ws19.lo.37")} —{" "}
                {c.teacher ?? tr("ws19.lo.38")}
              </option>
            ))}
          </select>
        </L>
        <L t={tr("ws19.lo.39")}>
          <Input
            inputMode="decimal"
            value={p.scale_max}
            onChange={(e) => set("scale_max", e.target.value)}
            disabled={!!m && m.counts.present + m.counts.absent + m.counts.exempt > 0}
          />
        </L>
        <L t={tr("ws19.lo.40")}>
          <Input value={p.scale_note} onChange={(e) => set("scale_note", e.target.value)} />
        </L>
      </div>
      <fieldset className="text-sm">
        <legend className="font-medium">{tr("ws19.lo.41")}</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {secs.length ? (
            secs.map((s) => (
              <label key={s.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={p.section_ids.includes(s.id)}
                  onChange={(e) =>
                    set(
                      "section_ids",
                      e.target.checked
                        ? [...p.section_ids, s.id]
                        : p.section_ids.filter((x) => x !== s.id),
                    )
                  }
                />
                {s.name}
              </label>
            ))
          ) : (
            <span className="text-muted-foreground">{tr("ws19.lo.42")}</span>
          )}
        </div>
      </fieldset>
      <div className="flex gap-2">
        <Button disabled={busy} onClick={save}>
          {tr("ws19.lo.43")}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          {tr("ws19.lo.44")}
        </Button>
      </div>
    </section>
  );
}

function FromTest({ org, onDone }: { org: string; onDone: (id?: string) => void }) {
  const tr = useT();
  const refs = useLo<Refs>(["refs", org], "sv5_refs", { _org: org });
  const qc = useQueryClient();
  const [p, setP] = useState({ hw: "", kind: "school", period: "" });
  const [busy, setBusy] = useState(false);
  if (refs.isLoading) return <LoadingState />;
  const tests = (refs.data?.tests ?? []).filter((t) => !t.used);
  async function go() {
    setBusy(true);
    try {
      const id = (await call(
        "sv5_measure_from_test",
        { _homework: p.hw, _kind: p.kind, _period: p.period },
        tr("ws19.lo.45"),
      )) as string;
      await qc.invalidateQueries({ queryKey: ["sv5"] });
      onDone(id);
    } catch {
      /* shown */
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-lg border p-3" aria-label={tr("ws19.lo.4")}>
      <h3 className="font-semibold">{tr("ws19.lo.46")}</h3>
      <p className="text-sm text-muted-foreground">{tr("ws19.lo.47")}</p>
      {!tests.length ? (
        <EmptyState title={tr("ws19.lo.48")} />
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          <select
            className={selectCls()}
            aria-label={tr("ws19.lo.49")}
            value={p.hw}
            onChange={(e) => setP({ ...p, hw: e.target.value })}
          >
            <option value="">{tr("ws19.lo.50")}</option>
            {tests.map((t) => (
              <option key={t.id} value={t.id}>
                {tr("ws19.lo.51", {
                  title: String(t.title),
                  max_score: String(t.max_score),
                })}
              </option>
            ))}
          </select>
          <select
            className={selectCls()}
            aria-label={tr("ws19.lo.52")}
            value={p.kind}
            onChange={(e) => setP({ ...p, kind: e.target.value })}
          >
            {["school", "diagnostic", "formative", "final"].map((k) => (
              <option key={k} value={k}>
                {LO_KIND[k]}
              </option>
            ))}
          </select>
          <Input
            aria-label={tr("ws19.lo.31")}
            placeholder={tr("ws19.lo.31")}
            value={p.period}
            onChange={(e) => setP({ ...p, period: e.target.value })}
          />
        </div>
      )}
      <div className="flex gap-2">
        <Button disabled={busy || !p.hw} onClick={go}>
          {tr("ws19.lo.53")}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          {tr("ws19.lo.44")}
        </Button>
      </div>
    </section>
  );
}

function CompareView({ list }: { list: Measure[] }) {
  const tr = useT();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [res, setRes] = useState<Compare | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      setRes((await call("sv5_compare", { _a: a, _b: b })) as Compare);
    } catch {
      setRes(null);
    } finally {
      setBusy(false);
    }
  }
  const opt = list.map((m) => (
    <option key={m.id} value={m.id}>
      {m.title} — {LO_KIND[m.kind]} — {m.measured_on}
    </option>
  ));
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{tr("ws19.lo.54")}</p>
      <div className="flex flex-wrap gap-2">
        <select
          className={selectCls("min-w-64")}
          aria-label={tr("ws19.lo.55")}
          value={a}
          onChange={(e) => setA(e.target.value)}
        >
          <option value="">{tr("ws19.lo.56")}</option>
          {opt}
        </select>
        <select
          className={selectCls("min-w-64")}
          aria-label={tr("ws19.lo.57")}
          value={b}
          onChange={(e) => setB(e.target.value)}
        >
          <option value="">{tr("ws19.lo.57")}</option>
          {opt}
        </select>
        <Button disabled={!a || !b || busy} onClick={run}>
          {tr("ws19.lo.58")}
        </Button>
      </div>
      {res && (
        <section className="space-y-2 rounded-lg border p-3" aria-label={tr("ws19.lo.59")}>
          <p className={`font-semibold ${res.comparable ? "" : "text-destructive"}`}>
            {res.comparable ? tr("ws19.lo.60") : tr("ws19.lo.61")}
          </p>
          {!!res.reasons.length && (
            <ul className="list-disc ps-5 text-sm">
              {res.reasons.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-start">
                  <th className="p-1 text-start">{tr("ws19.lo.62")}</th>
                  <th className="p-1 text-start">{res.a.title}</th>
                  <th className="p-1 text-start">{res.b.title}</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    [tr("ws19.lo.63"), LO_KIND[res.a.kind], LO_KIND[res.b.kind]],
                    [
                      tr("ws19.lo.64"),
                      `${res.a.measured_on} · ${res.a.period}`,
                      `${res.b.measured_on} · ${res.b.period}`,
                    ],
                    [tr("ws19.lo.65"), res.a.scale_max, res.b.scale_max],
                    [tr("ws19.lo.66"), res.a.present, res.b.present],
                    [
                      tr("ws19.lo.67"),
                      res.a.mean ?? tr("ws19.lo.68"),
                      res.b.mean ?? tr("ws19.lo.68"),
                    ],
                  ] as const
                ).map(([l, x, y]) => (
                  <tr key={l} className="border-b">
                    <td className="p-1">{l}</td>
                    <td className="p-1">{x}</td>
                    <td className="p-1">{y}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {res.comparable && (
            <ul className="text-sm">
              <li>
                {tr("ws19.lo.69")} <b>{res.point_diff}</b> {tr("ws19.lo.70")}
              </li>
              <li>
                {tr("ws19.lo.71")} <b>{pctChangeText(res)}</b>
              </li>
              <li>
                {tr("ws19.lo.101", {
                  paired: String(res.paired),
                  p: String(
                    res.paired_point_diff !== null
                      ? tr("ws19.lo.73", {
                          paired_point_diff: String(res.paired_point_diff),
                        })
                      : "",
                  ),
                })}
              </li>
            </ul>
          )}
          {!!res.warnings.length && (
            <div className="rounded bg-muted p-2 text-sm">
              <b>{tr("ws19.lo.74")}</b>
              <ul className="list-disc ps-5">
                {res.warnings.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function MasteryView({ org, me }: { org: string; me: SvMe }) {
  const tr = useT();
  const q = useLo<Mastery[]>(["mastery", org], "sv5_mastery_list", {
    _org: org,
  });
  const qc = useQueryClient();
  const [edit, setEdit] = useState<{
    id?: string;
    rev?: number;
    from?: string;
    title: string;
    note: string;
    levels: { label: string; min_pct: string }[];
  } | null>(null);
  const canDraft = me.owner || me.schools.some((s) => s.principal);
  async function save() {
    if (!edit) return;
    try {
      await call(
        "sv5_mastery_save",
        {
          _org: org,
          _id: edit.id ?? null,
          _rev: edit.rev ?? null,
          _title: edit.title,
          _note: edit.note,
          _from: edit.from ?? null,
          _levels: edit.levels.map((l) => ({
            label: l.label,
            min_pct: Number(l.min_pct),
          })),
        },
        tr("ws19.lo.75"),
      );
      setEdit(null);
      await qc.invalidateQueries({ queryKey: ["sv5"] });
    } catch {
      /* shown */
    }
  }
  async function publish(x: Mastery) {
    try {
      await call("sv5_mastery_publish", { _id: x.id, _rev: x.rev }, tr("ws19.lo.76"));
      await qc.invalidateQueries({ queryKey: ["sv5"] });
    } catch {
      /* shown */
    }
  }
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{tr("ws19.lo.77")}</p>
      {canDraft && !edit && (
        <Button
          onClick={() =>
            setEdit({
              title: "",
              note: "",
              levels: [
                { label: tr("ws19.lo.79"), min_pct: "" },
                { label: "", min_pct: "0" },
              ],
            })
          }
        >
          <Plus />
          {tr("ws19.lo.78")}
        </Button>
      )}
      {edit && (
        <section className="space-y-2 rounded-lg border p-3" aria-label={tr("ws19.lo.80")}>
          <Input
            aria-label={tr("ws19.lo.25")}
            placeholder={tr("ws19.lo.25")}
            value={edit.title}
            onChange={(e) => setEdit({ ...edit, title: e.target.value })}
          />
          {edit.levels.map((l, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <Input
                className="w-56"
                aria-label={tr("ws19.lo.81", { p: String(i + 1) })}
                placeholder={tr("ws19.lo.82")}
                value={l.label}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    levels: edit.levels.map((x, j) =>
                      j === i ? { ...x, label: e.target.value } : x,
                    ),
                  })
                }
              />
              <Input
                className="w-32"
                inputMode="decimal"
                aria-label={tr("ws19.lo.83", { p: String(i + 1) })}
                placeholder={tr("ws19.lo.84")}
                value={l.min_pct}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    levels: edit.levels.map((x, j) =>
                      j === i ? { ...x, min_pct: e.target.value } : x,
                    ),
                  })
                }
              />
              {edit.levels.length > 2 && (
                <Button
                  variant="ghost"
                  onClick={() =>
                    setEdit({
                      ...edit,
                      levels: edit.levels.filter((_, j) => j !== i),
                    })
                  }
                >
                  {tr("ws19.lo.85")}
                </Button>
              )}
            </div>
          ))}
          {edit.levels.length < 6 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setEdit({
                  ...edit,
                  levels: [...edit.levels, { label: "", min_pct: "" }],
                })
              }
            >
              {tr("ws19.lo.86")}
            </Button>
          )}
          <Input
            aria-label={tr("ws19.lo.87")}
            placeholder={tr("ws19.lo.88")}
            value={edit.note}
            onChange={(e) => setEdit({ ...edit, note: e.target.value })}
          />
          <div className="flex gap-2">
            <Button onClick={save}>{tr("ws19.lo.89")}</Button>
            <Button variant="ghost" onClick={() => setEdit(null)}>
              {tr("ws19.lo.44")}
            </Button>
          </div>
        </section>
      )}
      {!(q.data ?? []).length ? (
        <EmptyState title={tr("ws19.lo.90")} hint={tr("ws19.lo.91")} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {(q.data ?? []).map((x) => (
            <li key={x.id} className="rounded-lg border p-3">
              <div className="flex justify-between gap-2">
                <b>{x.title}</b>
                <span className="text-xs">
                  {x.status === "published"
                    ? tr("ws19.lo.92", { version: String(x.version) })
                    : x.status === "retired"
                      ? tr("ws19.lo.93", { version: String(x.version) })
                      : tr("ws19.lo.94", { version: String(x.version) })}
                </span>
              </div>
              <ul className="mt-1 text-sm">
                {x.levels.map((l) => (
                  <li key={l.label}>
                    {tr("ws19.lo.95", {
                      label: String(l.label),
                      min_pct: String(l.min_pct),
                    })}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {tr("ws19.lo.102", {
                  creator: String(x.creator),
                  p: String(
                    x.publisher
                      ? tr("ws19.lo.97", {
                          publisher: String(x.publisher),
                          p: String(x.published_at?.slice(0, 10)),
                        })
                      : "",
                  ),
                })}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {x.status === "draft" && canDraft && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setEdit({
                        id: x.id,
                        rev: x.rev!,
                        title: x.title,
                        note: x.note ?? "",
                        levels: x.levels.map((l) => ({
                          label: l.label,
                          min_pct: String(l.min_pct),
                        })),
                      })
                    }
                  >
                    {tr("ws19.lo.98")}
                  </Button>
                )}
                {x.can_publish && (
                  <Button size="sm" onClick={() => publish(x)}>
                    {tr("ws19.lo.99")}
                  </Button>
                )}
                {x.status === "published" && canDraft && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setEdit({
                        from: x.id,
                        title: x.title,
                        note: "",
                        levels: x.levels.map((l) => ({
                          label: l.label,
                          min_pct: String(l.min_pct),
                        })),
                      })
                    }
                  >
                    {tr("ws19.lo.100")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
