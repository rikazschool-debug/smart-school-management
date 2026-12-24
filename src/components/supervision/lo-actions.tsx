import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Download, FileText, Link2, Plus, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import {
  ACT_STATUS,
  actMissing,
  evidenceText,
  IMPACT,
  LINK_KIND,
  LOG_KIND,
  overdue,
  TARGET,
  type Action,
  type ActionDetail as AD,
  type Indicator,
} from "./act-model";
import { LO_KIND, type Analysis } from "./lo-model";
import { riyadhText, type SvMe } from "./model";
import { sv4 as call } from "./pd-api";
import { useLo } from "./lo";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/lazy";

const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
type Pool = {
  students: {
    id: string;
    name: string;
    section_id: string | null;
    section: string | null;
    status: string;
    pct: number | null;
  }[];
  people: { user_id: string; name: string; role: string }[];
};
const ROLE: Record<string, string> = lz(() => ({
  principal: tr("ws19.lo_actions.1"),
  supervisor: tr("ws19.lo_actions.2"),
  teacher: tr("ws19.lo_actions.3"),
  owner: tr("ws19.lo_actions.4"),
}));

/** Create (from a measure's analysis) or edit a draft improvement action. Drafts may be incomplete; submit is checked on the server. */
export function ActionForm({
  measureId,
  analysis,
  mastery,
  section,
  a,
  onDone,
}: {
  measureId: string;
  analysis?: Analysis;
  mastery?: string;
  section?: string;
  a?: AD;
  onDone: (id?: string) => void;
}) {
  const tr = useT();
  const pool = useLo<Pool>(["actpool", measureId], "sv5_act_students", {
    _measure: measureId,
  });
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState(() => ({
    title: a?.title ?? "",
    evidence: a?.evidence ?? (analysis ? evidenceText(analysis as never, analysis.scale_max) : ""),
    target_kind: a?.target_kind ?? "measure",
    section_ids: a?.section_ids ?? [],
    student_ids: a?.students.map((s) => s.id) ?? [],
    goals: a?.goals ?? "",
    indicators:
      a?.indicators ?? ([{ label: "", baseline: "", target: "", unit: "" }] as Indicator[]),
    due_on: a?.due_on ?? "",
    owner_id: a?.owner_id ?? "",
  }));
  if (pool.isLoading) return <LoadingState rows={2} />;
  if (pool.error || !pool.data) return <ErrorState message={arabicError(pool.error)} />;
  const secs = [
    ...new Map(
      pool.data.students
        .filter((s) => s.section_id)
        .map((s) => [s.section_id!, s.section ?? tr("ws19.lo_actions.5")]),
    ).entries(),
  ];
  const miss = actMissing({
    ...p,
    due_on: p.due_on || null,
    owner_id: p.owner_id || null,
  });
  const setI = (i: number, k: keyof Indicator, v: string) =>
    setP({
      ...p,
      indicators: p.indicators.map((x, j) => (j === i ? { ...x, [k]: v } : x)),
    });
  async function save() {
    setBusy(true);
    try {
      const id = (await call(
        "sv5_act_save",
        {
          _id: a?.id ?? null,
          _rev: a?.rev ?? null,
          _p: {
            ...p,
            measure_id: measureId,
            mastery_id: mastery || null,
            section_id: section || null,
          },
        },
        tr("ws19.lo_actions.6"),
      )) as string;
      await qc.invalidateQueries({ queryKey: ["sv5"] });
      onDone(id);
    } catch {
      /* shown; text kept */
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="space-y-3 rounded-lg border border-primary/40 p-3"
      aria-label={tr("ws19.lo_actions.7")}
    >
      <h4 className="font-semibold">{a ? tr("ws19.lo_actions.8") : tr("ws19.lo_actions.9")}</h4>
      {!a && (
        <p className="text-sm text-muted-foreground">
          {tr("ws19.lo_actions.153", {
            p: String(section ? tr("ws19.lo_actions.11") : ""),
          })}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{tr("ws19.lo_actions.12")}</span>
          <Input
            aria-label={tr("ws19.lo_actions.12")}
            value={p.title}
            onChange={(e) => setP({ ...p, title: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{tr("ws19.lo_actions.13")}</span>
          <select
            aria-label={tr("ws19.lo_actions.13")}
            className={selectCls()}
            value={p.owner_id}
            onChange={(e) => setP({ ...p, owner_id: e.target.value })}
          >
            <option value="">{tr("ws19.lo_actions.14")}</option>
            {pool.data.people.map((x) => (
              <option key={x.user_id} value={x.user_id}>
                {x.name} — {ROLE[x.role] ?? x.role}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm md:col-span-2">
          <span className="font-medium">{tr("ws19.lo_actions.15")}</span>
          <Textarea
            aria-label={tr("ws19.lo_actions.15")}
            rows={2}
            value={p.evidence}
            onChange={(e) => setP({ ...p, evidence: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{tr("ws19.lo_actions.16")}</span>
          <select
            aria-label={tr("ws19.lo_actions.16")}
            className={selectCls()}
            value={p.target_kind}
            onChange={(e) => setP({ ...p, target_kind: e.target.value })}
          >
            {Object.entries(TARGET).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{tr("ws19.lo_actions.17")}</span>
          <Input
            aria-label={tr("ws19.lo_actions.17")}
            type="date"
            value={p.due_on}
            onChange={(e) => setP({ ...p, due_on: e.target.value })}
          />
        </label>
      </div>
      {p.target_kind === "sections" && (
        <fieldset className="text-sm">
          <legend className="font-medium">{tr("ws19.lo_actions.18")}</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {secs.map(([id, n]) => (
              <label key={id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={p.section_ids.includes(id)}
                  onChange={(e) =>
                    setP({
                      ...p,
                      section_ids: e.target.checked
                        ? [...p.section_ids, id]
                        : p.section_ids.filter((x) => x !== id),
                    })
                  }
                />
                {n}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {p.target_kind === "students" && (
        <fieldset className="text-sm">
          <legend className="font-medium">
            {tr("ws19.lo_actions.19", { length: String(p.student_ids.length) })}
          </legend>
          <div className="mt-1 grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {pool.data.students.map((s) => (
              <label key={s.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={p.student_ids.includes(s.id)}
                  onChange={(e) =>
                    setP({
                      ...p,
                      student_ids: e.target.checked
                        ? [...p.student_ids, s.id]
                        : p.student_ids.filter((x) => x !== s.id),
                    })
                  }
                />
                {s.name}{" "}
                <span className="text-xs text-muted-foreground">
                  ({s.section ?? "—"} ·{" "}
                  {s.pct === null
                    ? s.status === "absent"
                      ? tr("ws19.lo_actions.20")
                      : s.status === "exempt"
                        ? tr("ws19.lo_actions.21")
                        : tr("ws19.lo_actions.22")
                    : tr("ws19.lo_actions.23", { pct: String(s.pct) })}
                  )
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="grid gap-1 text-sm">
        <span className="font-medium">{tr("ws19.lo_actions.24")}</span>
        <Textarea
          aria-label={tr("ws19.lo_actions.24")}
          rows={2}
          value={p.goals}
          onChange={(e) => setP({ ...p, goals: e.target.value })}
        />
      </label>
      <fieldset className="space-y-2 text-sm">
        <legend className="font-medium">{tr("ws19.lo_actions.25")}</legend>
        {p.indicators.map((x, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <Input
              className="w-56"
              aria-label={tr("ws19.lo_actions.26", { p: String(i + 1) })}
              placeholder={tr("ws19.lo_actions.27")}
              value={x.label}
              onChange={(e) => setI(i, "label", e.target.value)}
            />
            <Input
              className="w-32"
              aria-label={tr("ws19.lo_actions.28", { p: String(i + 1) })}
              placeholder={tr("ws19.lo_actions.29")}
              value={x.baseline}
              onChange={(e) => setI(i, "baseline", e.target.value)}
            />
            <Input
              className="w-32"
              aria-label={tr("ws19.lo_actions.30", { p: String(i + 1) })}
              placeholder={tr("ws19.lo_actions.31")}
              value={x.target}
              onChange={(e) => setI(i, "target", e.target.value)}
            />
            <Input
              className="w-24"
              aria-label={tr("ws19.lo_actions.32", { p: String(i + 1) })}
              placeholder={tr("ws19.lo_actions.33")}
              value={x.unit ?? ""}
              onChange={(e) => setI(i, "unit", e.target.value)}
            />
            {p.indicators.length > 1 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={tr("ws19.lo_actions.34", { p: String(i + 1) })}
                onClick={() =>
                  setP({
                    ...p,
                    indicators: p.indicators.filter((_, j) => j !== i),
                  })
                }
              >
                <X />
              </Button>
            )}
          </div>
        ))}
        {p.indicators.length < 8 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setP({
                ...p,
                indicators: [...p.indicators, { label: "", baseline: "", target: "", unit: "" }],
              })
            }
          >
            {tr("ws19.lo_actions.35")}
          </Button>
        )}
      </fieldset>
      {!!miss.length && (
        <p className="text-sm text-muted-foreground">
          {tr("ws19.lo_actions.154", {
            p: String(miss.join(tr("ws19.lo_actions.37"))),
          })}
        </p>
      )}
      <div className="flex gap-2">
        <Button disabled={busy || p.title.trim().length < 3} onClick={save}>
          {tr("ws19.lo_actions.38")}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          {tr("ws19.lo_actions.39")}
        </Button>
      </div>
    </section>
  );
}

function listReport(
  rows: Action[],
  filters: string[],
): [Parameters<typeof exportXlsx>[0], string[], (string | number)[][]] {
  return [
    {
      title: tr("ws19.lo_actions.40"),
      filters,
      note: tr("ws19.lo_actions.41"),
    },
    [
      tr("ws19.lo_actions.42"),
      tr("ws19.lo_actions.43"),
      tr("ws19.lo_actions.44"),
      tr("ws19.lo_actions.45"),
      tr("ws19.lo_actions.46"),
      tr("ws19.lo_actions.17"),
      tr("ws19.lo_actions.47"),
      tr("ws19.lo_actions.48"),
    ],
    rows.map((a) => [
      a.title,
      a.school,
      a.subject,
      `${a.measure.title} (${a.measure.measured_on})`,
      a.owner ?? "—",
      a.due_on ?? "—",
      ACT_STATUS[a.status] ?? a.status,
      IMPACT[a.impact_status] ?? a.impact_status,
    ]),
  ];
}

export function ActionsView({
  me,
  list,
  id,
  open,
}: {
  org: string;
  me: SvMe;
  list: Action[];
  id?: string | undefined;
  open: (id?: string) => void;
}) {
  const tr = useT();
  const [f, setF] = useState({ status: "", school: "", impact: "", q: "" });
  if (id) return <ActionDetail id={id} onBack={() => open()} />;
  const t = today();
  const rows = list.filter(
    (a) =>
      (!f.school || a.school_id === f.school) &&
      (!f.status || (f.status === "overdue" ? overdue(a, t) : a.status === f.status)) &&
      (!f.impact || a.impact_status === f.impact) &&
      (!f.q || `${a.title} ${a.subject} ${a.owner ?? ""} ${a.measure.title}`.includes(f.q)),
  );
  const filters = [
    f.school
      ? tr("ws19.lo_actions.49", {
          name: String(me.schools.find((s) => s.id === f.school)?.name),
        })
      : tr("ws19.lo_actions.50"),
    ...(f.status
      ? [
          tr("ws19.lo_actions.51", {
            p: String(f.status === "overdue" ? tr("ws19.lo_actions.155") : ACT_STATUS[f.status]),
          }),
        ]
      : []),
    ...(f.impact ? [tr("ws19.lo_actions.52", { p: String(IMPACT[f.impact]) })] : []),
    ...(f.q ? [tr("ws19.lo_actions.53", { q: String(f.q) })] : []),
  ];
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{tr("ws19.lo_actions.54")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={selectCls()}
          aria-label={tr("ws19.lo_actions.55")}
          value={f.school}
          onChange={(e) => setF({ ...f, school: e.target.value })}
        >
          <option value="">{tr("ws19.lo_actions.50")}</option>
          {me.schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          className={selectCls()}
          aria-label={tr("ws19.lo_actions.56")}
          value={f.status}
          onChange={(e) => setF({ ...f, status: e.target.value })}
        >
          <option value="">{tr("ws19.lo_actions.57")}</option>
          {Object.entries(ACT_STATUS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
          <option value="overdue">{tr("ws19.lo_actions.58")}</option>
        </select>
        <select
          className={selectCls()}
          aria-label={tr("ws19.lo_actions.59")}
          value={f.impact}
          onChange={(e) => setF({ ...f, impact: e.target.value })}
        >
          <option value="">{tr("ws19.lo_actions.60")}</option>
          {Object.entries(IMPACT).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <Input
          className="w-56"
          aria-label={tr("ws19.lo_actions.61")}
          placeholder={tr("ws19.lo_actions.62")}
          value={f.q}
          onChange={(e) => setF({ ...f, q: e.target.value })}
        />
        {!!rows.length && (
          <span className="ms-auto flex">
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.lo_actions.63")}
              onClick={() => exportXlsx(...listReport(rows, filters))}
            >
              <Download />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.lo_actions.64")}
              onClick={() => void exportPdf(...listReport(rows, filters))}
            >
              <FileText />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.lo_actions.65")}
              onClick={() => printReport(...listReport(rows, filters))}
            >
              <Printer />
            </Button>
          </span>
        )}
      </div>
      {!rows.length ? (
        <EmptyState
          title={list.length ? tr("ws19.lo_actions.66") : tr("ws19.lo_actions.67")}
          hint={list.length ? undefined : tr("ws19.lo_actions.68")}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((a) => (
            <li key={a.id} className="rounded-lg border p-3">
              <div className="flex flex-wrap justify-between gap-2">
                <b>{a.title}</b>
                <span className="rounded bg-muted px-2 text-xs leading-6">
                  {ACT_STATUS[a.status]}
                  {overdue(a, t) ? tr("ws19.lo_actions.69") : ""}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {tr("ws19.lo_actions.70", {
                  school: String(a.school),
                  subject: String(a.subject),
                  title: String(a.measure.title),
                  p: String(LO_KIND[a.measure.kind]),
                  measured_on: String(a.measure.measured_on),
                })}
              </p>
              <p className="text-sm">
                {tr("ws19.lo_actions.156", {
                  p: String(a.owner ?? tr("ws19.lo_actions.72")),
                  p2: String(a.due_on ?? "—"),
                  p3: String(IMPACT[a.impact_status]),
                })}
              </p>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => open(a.id)}>
                {tr("ws19.lo_actions.73")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ActionDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const tr = useT();
  const q = useLo<AD>(["action", id], "sv5_act_get", { _id: id });
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [imp, setImp] = useState({
    measure: "",
    status: "",
    note: "",
    values: [] as string[],
  });
  const [links, setLinks] = useState<Record<
    string,
    { id: string; title: string | null; status: string }[]
  > | null>(null);
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const a = q.data;
  const s = a.result_snapshot;
  async function run(fn: string, args: Record<string, unknown>, msg: string) {
    setBusy(true);
    try {
      await call(fn, { _id: a.id, _rev: a.rev, ...args }, msg);
      await qc.invalidateQueries({ queryKey: ["sv5"] });
      return true;
    } catch {
      await q.refetch();
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function withNote(fn: string, args: Record<string, unknown>, label: string, msg: string) {
    const n = await askText(label, { required: true, long: true });
    if (n === null) return;
    await run(fn, { ...args, _note: n }, msg);
  }
  async function loadLinks() {
    try {
      setLinks((await call("sv5_act_link_refs", { _id: a.id })) as typeof links);
    } catch {
      /* shown */
    }
  }
  function report(): [Parameters<typeof exportXlsx>[0], string[], (string | number)[][]] {
    const c = a.impact_snapshot?.compare;
    return [
      {
        title: tr("ws19.lo_actions.74", { title: String(a.title) }),
        school: a.school,
        filters: [],
        details: [
          tr("ws19.lo_actions.75", {
            title: String(a.measure.title),
            p: String(LO_KIND[a.measure.kind]),
            measured_on: String(a.measure.measured_on),
          }),
          tr("ws19.lo_actions.76", {
            subject: String(a.subject),
            grade: String(a.measure.grade),
          }),
          tr("ws19.lo_actions.77", {
            p: String(ACT_STATUS[a.status]),
            p2: String(IMPACT[a.impact_status]),
          }),
        ],
        count: false,
        note: tr("ws19.lo_actions.78"),
      },
      [tr("ws19.lo_actions.79"), tr("ws19.lo_actions.80")],
      [
        [tr("ws19.lo_actions.81"), a.evidence],
        [
          tr("ws19.lo_actions.16"),
          `${TARGET[a.target_kind]}${a.sections.length ? `: ${a.sections.join(tr("ws19.lo_actions.37"))}` : ""}${a.target_kind === "students" ? tr("ws19.lo_actions.82", { student_count: String(a.student_count) }) : ""}`,
        ],
        [tr("ws19.lo_actions.24"), a.goals],
        ...a.indicators.map(
          (i, n) =>
            [
              tr("ws19.lo_actions.83", {
                p: String(n + 1),
                label: String(i.label),
              }),
              tr("ws19.lo_actions.84", {
                baseline: String(i.baseline),
                target: String(i.target),
                p: String(i.unit ? ` ${i.unit}` : ""),
                p2: String(
                  a.impact_snapshot?.values[n]?.actual
                    ? tr("ws19.lo_actions.157", {
                        actual: String(a.impact_snapshot.values[n]!.actual),
                      })
                    : "",
                ),
              }),
            ] as (string | number)[],
        ),
        [tr("ws19.lo_actions.46"), a.owner ?? "—"],
        [tr("ws19.lo_actions.17"), a.due_on ?? "—"],
        [tr("ws19.lo_actions.85"), a.creator],
        [
          tr("ws19.lo_actions.86"),
          a.reviewer ? `${a.reviewer} — ${riyadhText(a.reviewed_at)}` : tr("ws19.lo_actions.87"),
        ],
        [
          tr("ws19.lo_actions.88"),
          c
            ? `${c.a.title} ← ${c.b.title}: ${c.comparable ? tr("ws19.lo_actions.89", { point_diff: String(c.point_diff), p: String(c.pct_change ?? tr("ws19.lo_actions.158")) }) : tr("ws19.lo_actions.90", { p: String(c.reasons.join(tr("ws19.lo_actions.159"))) })}`
            : tr("ws19.lo_actions.22"),
        ],
        ...a.log.map(
          (g) =>
            [
              tr("ws19.lo_actions.91", {
                p: String(LOG_KIND[g.kind] ?? g.kind),
              }),
              `${g.by} — ${riyadhText(g.at)}${g.note ? ` — ${g.note}` : ""}`,
            ] as (string | number)[],
        ),
      ],
    ];
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" onClick={onBack}>
          <ArrowRight />
          {tr("ws19.lo_actions.92")}
        </Button>
        <span className="ms-auto flex">
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("ws19.lo_actions.93")}
            onClick={() => exportXlsx(...report())}
          >
            <Download />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("ws19.lo_actions.94")}
            onClick={() => void exportPdf(...report())}
          >
            <FileText />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("ws19.lo_actions.95")}
            onClick={() => printReport(...report())}
          >
            <Printer />
          </Button>
        </span>
      </div>
      <header className="rounded-lg border p-3">
        <div className="flex flex-wrap justify-between gap-2">
          <h3 className="text-lg font-bold">{a.title}</h3>
          <span className="rounded bg-muted px-2 text-sm leading-7">
            {ACT_STATUS[a.status]}
            {overdue(a, today()) ? tr("ws19.lo_actions.96") : ""}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {tr("ws19.lo_actions.160", {
            school: String(a.school),
            subject: String(a.subject),
            grade: String(a.measure.grade),
            p: String(a.teacher ? ` · ${a.teacher}` : ""),
            creator: String(a.creator),
            p2: String(a.owner ?? tr("ws19.lo_actions.72")),
            p3: String(a.due_on ?? "—"),
          })}
        </p>
        {a.review_note && (
          <p className="mt-1 text-sm">
            {tr("ws19.lo_actions.98", {
              reviewer: String(a.reviewer),
              review_note: String(a.review_note),
            })}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {a.can_edit && !edit && (
            <Button size="sm" variant="outline" onClick={() => setEdit(true)}>
              {tr("ws19.lo_actions.99")}
            </Button>
          )}
          {a.can_edit && (
            <Button
              size="sm"
              disabled={busy || !!a.missing.length}
              title={
                a.missing.length
                  ? tr("ws19.lo_actions.101", {
                      p: String(a.missing.join(tr("ws19.lo_actions.159"))),
                    })
                  : undefined
              }
              onClick={() => run("sv5_act_submit", {}, tr("ws19.lo_actions.102"))}
            >
              {tr("ws19.lo_actions.100")}
            </Button>
          )}
          {a.can_review && (
            <>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  run(
                    "sv5_act_review",
                    { _decision: "approve", _note: "" },
                    tr("ws19.lo_actions.104"),
                  )
                }
              >
                {tr("ws19.lo_actions.103")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  withNote(
                    "sv5_act_review",
                    { _decision: "return" },
                    tr("ws19.lo_actions.106"),
                    tr("ws19.lo_actions.107"),
                  )
                }
              >
                {tr("ws19.lo_actions.105")}
              </Button>
            </>
          )}
          {a.can_progress && a.status === "approved" && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() =>
                run("sv5_act_progress", { _kind: "start", _note: "" }, tr("ws19.lo_actions.109"))
              }
            >
              {tr("ws19.lo_actions.108")}
            </Button>
          )}
          {a.can_progress && a.status === "running" && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  withNote(
                    "sv5_act_progress",
                    { _kind: "followup" },
                    tr("ws19.lo_actions.111"),
                    tr("ws19.lo_actions.112"),
                  )
                }
              >
                {tr("ws19.lo_actions.110")}
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  withNote(
                    "sv5_act_progress",
                    { _kind: "done" },
                    tr("ws19.lo_actions.114"),
                    tr("ws19.lo_actions.115"),
                  )
                }
              >
                {tr("ws19.lo_actions.113")}
              </Button>
            </>
          )}
          {a.can_cancel && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                withNote(
                  "sv5_act_progress",
                  { _kind: "cancel" },
                  tr("ws19.lo_actions.117"),
                  tr("ws19.lo_actions.118"),
                )
              }
            >
              {tr("ws19.lo_actions.116")}
            </Button>
          )}
        </div>
        {a.can_edit && !!a.missing.length && (
          <p className="mt-1 text-xs text-muted-foreground">
            {tr("ws19.lo_actions.161", {
              p: String(a.missing.join(tr("ws19.lo_actions.37"))),
            })}
          </p>
        )}
      </header>
      {edit && <ActionForm measureId={a.measure_id} a={a} onDone={() => setEdit(false)} />}
      <section className="rounded-lg border p-3 text-sm" aria-label={tr("ws19.lo_actions.120")}>
        <h4 className="mb-1 font-semibold">{tr("ws19.lo_actions.15")}</h4>
        <p>{a.evidence || "—"}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {tr("ws19.lo_actions.162", {
            targeted: String(s.targeted),
            present: String(s.present),
            absent: String(s.absent),
            exempt: String(s.exempt),
            missing: String(s.missing),
            p: String(
              s.present
                ? tr("ws19.lo_actions.122", {
                    mean: String(s.mean),
                    scale_max: String(a.measure.scale_max),
                  })
                : tr("ws19.lo_actions.22"),
            ),
            p2: String(s.small_sample ? tr("ws19.lo_actions.123") : ""),
          })}
        </p>
        <h4 className="mb-1 mt-3 font-semibold">{tr("ws19.lo_actions.16")}</h4>
        <p>
          {TARGET[a.target_kind]}
          {a.sections.length ? `: ${a.sections.join(tr("ws19.lo_actions.37"))}` : ""}
        </p>
        {!!a.students.length && (
          <ul className="mt-1 flex flex-wrap gap-2">
            {a.students.map((x) => (
              <li key={x.id} className="rounded bg-muted px-2">
                {x.name} ({x.section ?? "—"})
              </li>
            ))}
          </ul>
        )}
        <h4 className="mb-1 mt-3 font-semibold">{tr("ws19.lo_actions.24")}</h4>
        <p className="whitespace-pre-wrap">{a.goals || "—"}</p>
      </section>
      <section
        className="overflow-x-auto rounded-lg border p-3"
        aria-label={tr("ws19.lo_actions.124")}
      >
        <h4 className="mb-1 font-semibold">{tr("ws19.lo_actions.124")}</h4>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="p-1 text-start">{tr("ws19.lo_actions.27")}</th>
              <th className="p-1 text-start">{tr("ws19.lo_actions.29")}</th>
              <th className="p-1 text-start">{tr("ws19.lo_actions.31")}</th>
              <th className="p-1 text-start">{tr("ws19.lo_actions.125")}</th>
            </tr>
          </thead>
          <tbody>
            {a.indicators.map((i, n) => (
              <tr key={n} className="border-b">
                <td className="p-1">{i.label}</td>
                <td className="p-1">
                  {i.baseline} {i.unit}
                </td>
                <td className="p-1">
                  {i.target} {i.unit}
                </td>
                <td className="p-1">
                  {a.impact_snapshot?.values[n]?.actual || tr("ws19.lo_actions.22")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section
        className="space-y-2 rounded-lg border p-3 text-sm"
        aria-label={tr("ws19.lo_actions.88")}
      >
        <h4 className="font-semibold">
          {tr("ws19.lo_actions.126", { p: String(IMPACT[a.impact_status]) })}
        </h4>
        <p className="text-muted-foreground">{tr("ws19.lo_actions.127")}</p>
        {a.impact_snapshot && (
          <div className="rounded bg-muted p-2">
            <p>
              {tr("ws19.lo_actions.128", {
                title: String(a.impact_snapshot.compare.a.title),
                title2: String(a.impact_snapshot.compare.b.title),
                impact_by: String(a.impact_by),
                p: String(riyadhText(a.impact_at)),
              })}
            </p>
            {a.impact_snapshot.compare.comparable ? (
              <p>
                {tr("ws19.lo_actions.129")} <b>{a.impact_snapshot.compare.point_diff}</b>{" "}
                {tr("ws19.lo_actions.130")}{" "}
                <b>
                  {a.impact_snapshot.compare.pct_change === null
                    ? tr("ws19.lo_actions.132")
                    : tr("ws19.lo_actions.133", {
                        pct_change: String(a.impact_snapshot.compare.pct_change),
                      })}
                </b>{" "}
                {tr("ws19.lo_actions.131", {
                  paired: String(a.impact_snapshot.compare.paired),
                })}
              </p>
            ) : (
              <p className="text-destructive">
                {tr("ws19.lo_actions.163", {
                  p: String(a.impact_snapshot.compare.reasons.join(tr("ws19.lo_actions.37"))),
                })}
              </p>
            )}
            {!!a.impact_snapshot.compare.warnings.length && (
              <p className="text-xs">
                {tr("ws19.lo_actions.164", {
                  p: String(a.impact_snapshot.compare.warnings.join(tr("ws19.lo_actions.37"))),
                })}
              </p>
            )}
            <p>
              {tr("ws19.lo_actions.136", {
                impact_note: String(a.impact_note),
              })}
            </p>
          </div>
        )}
        {a.can_impact && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <select
                aria-label={tr("ws19.lo_actions.137")}
                className={selectCls("min-w-64")}
                value={imp.measure}
                onChange={(e) => setImp({ ...imp, measure: e.target.value })}
              >
                <option value="">{tr("ws19.lo_actions.137")}</option>
                {a.impact_choices.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} — {LO_KIND[m.kind]} — {m.measured_on}
                  </option>
                ))}
              </select>
              <select
                aria-label={tr("ws19.lo_actions.138")}
                className={selectCls()}
                value={imp.status}
                onChange={(e) => setImp({ ...imp, status: e.target.value })}
              >
                <option value="">{tr("ws19.lo_actions.138")}</option>
                {["met", "partial", "not_met", "not_comparable"].map((k) => (
                  <option key={k} value={k}>
                    {IMPACT[k]}
                  </option>
                ))}
              </select>
            </div>
            {a.indicators.map((i, n) => (
              <Input
                key={n}
                className="w-72"
                aria-label={tr("ws19.lo_actions.139", {
                  label: String(i.label),
                })}
                placeholder={tr("ws19.lo_actions.139", {
                  label: String(i.label),
                })}
                value={imp.values[n] ?? ""}
                onChange={(e) => {
                  const v = [...imp.values];
                  v[n] = e.target.value;
                  setImp({ ...imp, values: v });
                }}
              />
            ))}
            <Textarea
              aria-label={tr("ws19.lo_actions.140")}
              placeholder={tr("ws19.lo_actions.140")}
              rows={2}
              value={imp.note}
              onChange={(e) => setImp({ ...imp, note: e.target.value })}
            />
            <Button
              size="sm"
              disabled={busy || !imp.measure || !imp.status}
              onClick={async () => {
                if (
                  await run(
                    "sv5_act_impact",
                    {
                      _measure: imp.measure,
                      _status: imp.status,
                      _note: imp.note,
                      _values: imp.values,
                    },
                    tr("ws19.lo_actions.142"),
                  )
                )
                  setImp({ measure: "", status: "", note: "", values: [] });
              }}
            >
              {tr("ws19.lo_actions.141")}
            </Button>
          </div>
        )}
      </section>
      <section
        className="space-y-2 rounded-lg border p-3 text-sm"
        aria-label={tr("ws19.lo_actions.143")}
      >
        <h4 className="font-semibold">{tr("ws19.lo_actions.144")}</h4>
        {!a.link_list.length ? (
          <p className="text-muted-foreground">{tr("ws19.lo_actions.145")}</p>
        ) : (
          <ul className="space-y-1">
            {a.link_list.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2">
                <Link2 className="size-4" />
                {LINK_KIND[l.kind]}: {l.title ?? tr("ws19.lo_actions.146")}{" "}
                <span className="text-xs text-muted-foreground">— {l.by}</span>
                {a.can_link && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      run(
                        "sv5_act_link",
                        { _kind: l.kind, _ref: l.ref_id, _remove: true },
                        tr("ws19.lo_actions.147"),
                      )
                    }
                  >
                    {tr("ws19.lo_actions.39")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {a.can_link &&
          (links ? (
            <div className="flex flex-wrap gap-2">
              {Object.keys(LINK_KIND).map((k) => (
                <select
                  key={k}
                  aria-label={tr("ws19.lo_actions.148", {
                    p: String(LINK_KIND[k]),
                  })}
                  className={selectCls()}
                  value=""
                  onChange={async (e) => {
                    if (
                      e.target.value &&
                      (await run(
                        "sv5_act_link",
                        { _kind: k, _ref: e.target.value, _remove: false },
                        tr("ws19.lo_actions.149"),
                      ))
                    )
                      setLinks(null);
                  }}
                >
                  <option value="">
                    {(links[k] ?? []).length
                      ? tr("ws19.lo_actions.148", { p: String(LINK_KIND[k]) })
                      : tr("ws19.lo_actions.150", { p: String(LINK_KIND[k]) })}
                  </option>
                  {(links[k] ?? [])
                    .filter((x) => !a.link_list.some((l) => l.ref_id === x.id))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title ?? "—"}
                      </option>
                    ))}
                </select>
              ))}
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={loadLinks}>
              <Plus />
              {tr("ws19.lo_actions.151")}
            </Button>
          ))}
      </section>
      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-semibold">
          {tr("ws19.lo_actions.152", { length: String(a.log.length) })}
        </summary>
        <ul className="mt-2 space-y-1">
          {a.log.map((g, i) => (
            <li key={i}>
              {riyadhText(g.at)} · {g.by}: {LOG_KIND[g.kind] ?? g.kind}
              {g.note && !["link", "unlink"].includes(g.kind) ? ` — ${g.note}` : ""}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
