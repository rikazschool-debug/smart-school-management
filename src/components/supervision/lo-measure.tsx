import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { ArrowRight, Download, FileText, Printer, Target, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import {
  ACTION,
  buildRows,
  countText,
  FIELD_LABEL,
  guessField,
  LO_KIND,
  mapProblems,
  meanText,
  ORIGIN,
  RES_STATUS,
  TEMPLATE_HEAD,
  type Analysis,
  type Field,
  type Item,
  type MeasureDetail as MD,
  type Preview,
  type Refs,
} from "./lo-model";
import { sv4 as call } from "./pd-api";
import { MeasureForm, useLo } from "./lo";
import { ActionForm } from "./lo-actions";
import { useT, tr } from "@/i18n";

export function MeasureDetail({
  id,
  org,
  onBack,
  onAction,
}: {
  id: string;
  org: string;
  onBack: () => void;
  onAction: (id: string) => void;
}) {
  const tr = useT();
  const q = useLo<MD>(["measure", id], "sv5_measure_get", { _id: id });
  const [editing, setEditing] = useState(false);
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const m = q.data;
  return (
    <div className="space-y-4">
      <Button variant="ghost" onClick={onBack}>
        <ArrowRight />
        {tr("ws19.lo_measure.1")}
      </Button>
      <header className="rounded-lg border p-3">
        <div className="flex flex-wrap justify-between gap-2">
          <h3 className="text-lg font-bold">{m.title}</h3>
          <span className="rounded bg-muted px-2 text-sm leading-7">{LO_KIND[m.kind]}</span>
        </div>
        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              [tr("ws19.lo_measure.2"), m.school],
              [tr("ws19.lo_measure.3"), `${ORIGIN[m.origin]} — ${m.source_note}`],
              [tr("ws19.lo_measure.4"), m.measured_on],
              [tr("ws19.lo_measure.5"), `${m.year}${m.term ? ` · ${m.term}` : ""}`],
              [tr("ws19.lo_measure.6"), m.period_label],
              [tr("ws19.lo_measure.7"), `${m.stage ?? ""} — ${m.grade}`],
              [
                tr("ws19.lo_measure.8"),
                m.sections.length
                  ? m.sections.join(tr("ws19.lo_measure.9"))
                  : tr("ws19.lo_measure.10"),
              ],
              [tr("ws19.lo_measure.11"), m.subject],
              [tr("ws19.lo_measure.12"), m.teacher ?? tr("ws19.lo_measure.13")],
              [
                tr("ws19.lo_measure.14"),
                tr("ws19.lo_measure.15", {
                  scale_max: String(m.scale_max),
                  p: String(m.scale_note ? ` (${m.scale_note})` : ""),
                }),
              ],
              [tr("ws19.lo_measure.16"), m.creator],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="inline font-medium">{k}: </dt>
              <dd className="inline">{v}</dd>
            </div>
          ))}
        </dl>
        {m.can_edit && m.origin === "external" && !editing && (
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setEditing(true)}>
            {tr("ws19.lo_measure.17")}
          </Button>
        )}
      </header>
      {editing && <MeasureForm org={org} m={m} onDone={() => setEditing(false)} />}
      {m.origin === "external" && m.can_edit && <ItemsEditor m={m} />}
      {m.origin === "external" && m.can_edit && <ImportPanel m={m} />}
      <AnalysisPanel m={m} org={org} onAction={onAction} />
      <ResultsPanel m={m} />
      {!!m.imports.length && (
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-semibold">
            {tr("ws19.lo_measure.18", { length: String(m.imports.length) })}
          </summary>
          <ul className="mt-2 space-y-1">
            {m.imports.map((x, i) => (
              <li key={i}>
                {tr("ws19.lo_measure.19", {
                  p: String(x.at.slice(0, 16).replace("T", " ")),
                  file: String(x.file),
                  by: String(x.by),
                  total: String(x.total),
                  imported: String(x.imported),
                  replaced: String(x.replaced),
                  failed: String(x.failed),
                  duplicates: String(x.duplicates),
                  existing: String(x.existing),
                })}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ItemsEditor({ m }: { m: MD }) {
  const tr = useT();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState(m.items_source ?? "");
  const [items, setItems] = useState<(Item & { opts: string })[]>(() =>
    m.item_list.map((i) => ({
      ...i,
      opts: i.options.join(tr("ws19.lo_measure.20")),
    })),
  );
  const blank = {
    code: "",
    skill: "",
    max_score: 1,
    mcq: false,
    options: [],
    answer_key: null,
    opts: "",
  };
  async function save() {
    try {
      await call(
        "sv5_items_save",
        {
          _measure: m.id,
          _rev: m.rev,
          _source: src,
          _items: items.map((i) => ({
            ...i,
            options: i.mcq
              ? i.opts
                  .split(/[،,]/)
                  .map((x) => x.trim())
                  .filter(Boolean)
              : [],
          })),
        },
        tr("ws19.lo_measure.21"),
      );
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["sv5"] });
    } catch {
      /* shown */
    }
  }
  return (
    <section className="rounded-lg border p-3" aria-label={tr("ws19.lo_measure.22")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{tr("ws19.lo_measure.22")}</h4>
        <Button size="sm" variant="outline" onClick={() => setOpen(!open)}>
          {open
            ? tr("ws19.lo_measure.23")
            : m.items
              ? tr("ws19.lo_measure.24", { items: String(m.items) })
              : tr("ws19.lo_measure.25")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {m.items_source
          ? tr("ws19.lo_measure.26", { items_source: String(m.items_source) })
          : tr("ws19.lo_measure.27")}
      </p>
      {open && (
        <div className="mt-2 space-y-2">
          <Input
            aria-label={tr("ws19.lo_measure.28")}
            placeholder={tr("ws19.lo_measure.29")}
            value={src}
            onChange={(e) => setSrc(e.target.value)}
          />
          {items.map((it, i) => {
            const up = (p: Partial<typeof it>) =>
              setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 border-b pb-2">
                <Input
                  className="w-20"
                  aria-label={tr("ws19.lo_measure.30")}
                  placeholder={tr("ws19.lo_measure.31")}
                  value={it.code}
                  onChange={(e) => up({ code: e.target.value })}
                />
                <Input
                  className="w-48"
                  aria-label={tr("ws19.lo_measure.32")}
                  placeholder={tr("ws19.lo_measure.33")}
                  value={it.skill}
                  onChange={(e) => up({ skill: e.target.value })}
                />
                <Input
                  className="w-20"
                  inputMode="decimal"
                  aria-label={tr("ws19.lo_measure.34")}
                  value={String(it.max_score)}
                  onChange={(e) => up({ max_score: Number(e.target.value) || 0 })}
                />
                <label className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={it.mcq}
                    onChange={(e) => up({ mcq: e.target.checked })}
                  />
                  {tr("ws19.lo_measure.35")}
                </label>
                {it.mcq && (
                  <>
                    <Input
                      className="w-36"
                      aria-label={tr("ws19.lo_measure.36")}
                      placeholder={tr("ws19.lo_measure.37")}
                      value={it.opts}
                      onChange={(e) => up({ opts: e.target.value })}
                    />
                    <Input
                      className="w-20"
                      aria-label={tr("ws19.lo_measure.38")}
                      placeholder={tr("ws19.lo_measure.39")}
                      value={it.answer_key ?? ""}
                      onChange={(e) => up({ answer_key: e.target.value })}
                    />
                  </>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setItems(items.filter((_, j) => j !== i))}
                >
                  {tr("ws19.lo_measure.40")}
                </Button>
              </div>
            );
          })}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setItems([...items, { ...blank }])}>
              {tr("ws19.lo_measure.41")}
            </Button>
            <Button size="sm" onClick={save}>
              {tr("ws19.lo_measure.42")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function ImportPanel({ m }: { m: MD }) {
  const tr = useT();
  const qc = useQueryClient();
  const codes = m.item_list.map((i) => i.code);
  const [sheet, setSheet] = useState<{
    name: string;
    data: unknown[][];
  } | null>(null);
  const [map, setMap] = useState<Field[]>([]);
  const [replace, setReplace] = useState(false);
  const [pv, setPv] = useState<Preview | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const head = sheet?.data[0] ?? [];
  const rows = sheet ? buildRows(sheet.data, 0, map) : [];
  const probs = sheet ? mapProblems(map) : [];
  async function read(f: File) {
    const wb = XLSX.read(await f.arrayBuffer());
    const ws = wb.Sheets[wb.SheetNames[0]!]!;
    const data = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: false,
      defval: "",
    });
    setSheet({ name: f.name, data });
    setMap((data[0] ?? []).map((h) => guessField(String(h), codes)));
    setPv(null);
    setDone(null);
  }
  function template() {
    const ws = XLSX.utils.aoa_to_sheet([[...TEMPLATE_HEAD, ...codes]]);
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, tr("ws19.lo_measure.43"));
    XLSX.writeFile(wb, tr("ws19.lo_measure.44", { title: String(m.title) }));
  }
  async function preview() {
    setBusy(true);
    try {
      setPv(
        (await call("sv5_import_preview", {
          _measure: m.id,
          _rows: rows,
          _replace: replace,
        })) as Preview,
      );
      setDone(null);
    } catch {
      setPv(null);
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!pv || !sheet) return;
    setBusy(true);
    try {
      const r = (await call("sv5_import_confirm", {
        _measure: m.id,
        _rows: rows,
        _replace: replace,
        _fp: pv.fp,
        _file: sheet.name,
      })) as { inserted: number; replaced: number };
      setDone(
        tr("ws19.lo_measure.45", {
          inserted: String(r.inserted),
          replaced: String(r.replaced),
        }),
      );
      await qc.invalidateQueries({ queryKey: ["sv5"] });
    } catch {
      /* shown */
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-lg border p-3" aria-label={tr("ws19.lo_measure.46")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{tr("ws19.lo_measure.47")}</h4>
        <Button size="sm" variant="outline" onClick={template}>
          <Download />
          {tr("ws19.lo_measure.48")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{tr("ws19.lo_measure.49")}</p>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
        <Upload className="size-4" />
        {tr("ws19.lo_measure.50")}
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          className="sr-only"
          aria-label={tr("ws19.lo_measure.51")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void read(f);
            e.target.value = "";
          }}
        />
      </label>
      {sheet && (
        <>
          <p className="text-sm">
            {tr("ws19.lo_measure.52", {
              name: String(sheet.name),
              length: String(rows.length),
            })}
          </p>
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr>
                  {head.map((h, i) => (
                    <th key={i} className="p-1 text-start font-medium">
                      {String(h) || tr("ws19.lo_measure.53", { p: String(i + 1) })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {head.map((_, i) => (
                    <td key={i} className="p-1">
                      <select
                        className={selectCls("min-w-32", true)}
                        aria-label={tr("ws19.lo_measure.54", {
                          p: String(String(head[i]) || i + 1),
                        })}
                        value={map[i] ?? "skip"}
                        onChange={(e) => {
                          setMap(map.map((x, j) => (j === i ? (e.target.value as Field) : x)));
                          setPv(null);
                        }}
                      >
                        {Object.entries(FIELD_LABEL).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                        {codes.map((c) => (
                          <option key={c} value={`item:${c}`}>
                            {tr("ws19.lo_measure.55", { c: String(c) })}
                          </option>
                        ))}
                      </select>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          {!!probs.length && (
            <ul className="list-disc ps-5 text-sm text-destructive">
              {probs.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={replace}
              onChange={(e) => {
                setReplace(e.target.checked);
                setPv(null);
              }}
            />
            {tr("ws19.lo_measure.56")}
          </label>
          <Button disabled={busy || !!probs.length || !rows.length} onClick={preview}>
            {tr("ws19.lo_measure.57")}
          </Button>
        </>
      )}
      {pv && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            {tr("ws19.lo_measure.58", {
              total: String(pv.summary.total),
              insert: String(pv.summary.insert),
              replace: String(pv.summary.replace),
              keep: String(pv.summary.keep),
              skip: String(pv.summary.skip),
              reject: String(pv.summary.reject),
              duplicates: String(pv.summary.duplicates),
              warnings: String(pv.summary.warnings),
            })}
          </p>
          <div className="max-h-96 overflow-auto rounded border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background">
                <tr className="border-b">
                  {[
                    tr("ws19.lo_measure.59"),
                    tr("ws19.lo_measure.60"),
                    tr("ws19.lo_measure.61"),
                    tr("ws19.lo_measure.62"),
                    tr("ws19.lo_measure.63"),
                    tr("ws19.lo_measure.64"),
                  ].map((h) => (
                    <th key={h} className="p-1 text-start">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pv.rows.map((r) => (
                  <tr key={r.row} className="border-b" data-action={r.action}>
                    <td className="p-1">{r.row}</td>
                    <td className="p-1">{r.student ?? "—"}</td>
                    <td className="p-1">{r.status ? (RES_STATUS[r.status] ?? r.status) : "—"}</td>
                    <td className="p-1">
                      {r.score ?? "—"}
                      {r.existing
                        ? tr("ws19.lo_measure.65", {
                            p: String(
                              r.existing_score ?? RES_STATUS[r.existing_status ?? ""] ?? "—",
                            ),
                          })
                        : ""}
                    </td>
                    <td
                      className={`p-1 ${r.action === "reject" ? "font-semibold text-destructive" : ""}`}
                    >
                      {ACTION[r.action]}
                    </td>
                    <td className="p-1">{r.error ?? r.warning ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy || pv.summary.insert + pv.summary.replace === 0}
              onClick={confirm}
            >
              {tr("ws19.lo_measure.66", {
                p: String(pv.summary.insert + pv.summary.replace),
              })}
            </Button>
            <Button variant="ghost" onClick={() => setPv(null)}>
              {tr("ws19.lo_measure.67")}
            </Button>
          </div>
        </div>
      )}
      {done && (
        <p role="status" className="text-sm font-medium">
          {done}
        </p>
      )}
    </section>
  );
}

function AnalysisPanel({
  m,
  org,
  onAction,
}: {
  m: MD;
  org: string;
  onAction: (id: string) => void;
}) {
  const tr = useT();
  const [act, setAct] = useState(false);
  const refs = useLo<Refs>(["refs", org], "sv5_refs", { _org: org });
  const [ms, setMs] = useState("");
  const [sec, setSec] = useState("");
  const q = useLo<Analysis>(["analysis", m.id, m.rev, ms, sec], "sv5_analysis", {
    _measure: m.id,
    _mastery: ms || null,
    _section: sec || null,
  });
  const secOpts = (refs.data?.sections ?? []).filter((s) =>
    m.section_ids.length
      ? m.section_ids.includes(s.id)
      : s.grade_id === m.grade_id && s.year_id === m.year_id,
  );
  const a = q.data;
  const T = (n: number) => countText(n, a?.targeted ?? 0);
  function report(): {
    meta: Parameters<typeof exportXlsx>[0];
    head: string[];
    rows: (string | number)[][];
  } {
    const x = a!;
    const rows: (string | number)[][] = [
      [tr("ws19.lo_measure.68"), T(x.targeted)],
      [tr("ws19.lo_measure.69"), T(x.present)],
      [tr("ws19.lo_measure.70"), T(x.absent)],
      [tr("ws19.lo_measure.71"), T(x.exempt)],
      [tr("ws19.lo_measure.72"), T(x.missing)],
      [tr("ws19.lo_measure.73"), meanText(x)],
      [tr("ws19.lo_measure.74"), x.median ?? tr("ws19.lo_measure.75")],
      [tr("ws19.lo_measure.76"), x.present ? `${x.min} / ${x.max}` : tr("ws19.lo_measure.75")],
      ...x.distribution.map(
        (d) =>
          [
            tr("ws19.lo_measure.77", {
              from: String(d.from),
              p: String(Math.floor(d.to)),
            }),
            d.n,
          ] as (string | number)[],
      ),
      ...(x.mastery
        ? x.mastery.levels.map((l) => [
            tr("ws19.lo_measure.78", {
              label: String(l.label),
              min_pct: String(l.min_pct),
            }),
            l.n,
          ])
        : [[tr("ws19.lo_measure.79"), tr("ws19.lo_measure.80")]]),
      ...(x.skills
        ? x.skills.map((s) => [
            tr("ws19.lo_measure.81", { skill: String(s.skill) }),
            s.mean_pct === null
              ? tr("ws19.lo_measure.75")
              : tr("ws19.lo_measure.82", {
                  mean_pct: String(s.mean_pct),
                  students: String(s.students),
                  items: String(s.items),
                }),
          ])
        : [[tr("ws19.lo_measure.83"), tr("ws19.lo_measure.84")]]),
    ];
    return {
      meta: {
        title: tr("ws19.lo_measure.85", { title: String(m.title) }),
        school: m.school,
        filters: [
          tr("ws19.lo_measure.86", { p: String(LO_KIND[m.kind]) }),
          tr("ws19.lo_measure.87", { subject: String(m.subject) }),
          tr("ws19.lo_measure.88", { grade: String(m.grade) }),
          sec
            ? tr("ws19.lo_measure.89", {
                p: String(secOpts.find((s) => s.id === sec)?.name ?? ""),
              })
            : tr("ws19.lo_measure.90"),
          tr("ws19.lo_measure.91", { period_label: String(m.period_label) }),
          tr("ws19.lo_measure.92", { measured_on: String(m.measured_on) }),
        ],
        note: tr("ws19.lo_measure.93", {
          scale_max: String(m.scale_max),
          p: String(
            x.mastery
              ? tr("ws19.lo_measure.130", {
                  title: String(x.mastery.title),
                  version: String(x.mastery.version),
                  p: String(x.mastery.published_at.slice(0, 10)),
                })
              : "",
          ),
          p2: String(x.small_sample ? tr("ws19.lo_measure.131") : ""),
        }),
      },
      head: [tr("ws19.lo_measure.94"), tr("ws19.lo_measure.95")],
      rows,
    };
  }
  return (
    <section className="space-y-3 rounded-lg border p-3" aria-label={tr("ws19.lo_measure.96")}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="me-auto font-semibold">{tr("ws19.lo_measure.97")}</h4>
        <select
          className={selectCls(undefined, true)}
          aria-label={tr("ws19.lo_measure.98")}
          value={sec}
          onChange={(e) => setSec(e.target.value)}
        >
          <option value="">{tr("ws19.lo_measure.90")}</option>
          {secOpts.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          className={selectCls(undefined, true)}
          aria-label={tr("ws19.lo_measure.79")}
          value={ms}
          onChange={(e) => setMs(e.target.value)}
        >
          <option value="">{tr("ws19.lo_measure.99")}</option>
          {(refs.data?.mastery ?? []).map((x) => (
            <option key={x.id} value={x.id}>
              {tr("ws19.lo_measure.100", {
                title: String(x.title),
                version: String(x.version),
              })}
            </option>
          ))}
        </select>
        {a && (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.lo_measure.101")}
              onClick={() => {
                const r = report();
                exportXlsx(r.meta, r.head, r.rows);
              }}
            >
              <Download />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.lo_measure.102")}
              onClick={() => {
                const r = report();
                void exportPdf(r.meta, r.head, r.rows);
              }}
            >
              <FileText />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.lo_measure.103")}
              onClick={() => {
                const r = report();
                printReport(r.meta, r.head, r.rows);
              }}
            >
              <Printer />
            </Button>
          </>
        )}
        {a && m.can_edit && a.present > 0 && !act && (
          <Button size="sm" variant="outline" onClick={() => setAct(true)}>
            <Target />
            {tr("ws19.lo_measure.104")}
          </Button>
        )}
      </div>
      {act && a && (
        <ActionForm
          measureId={m.id}
          analysis={a}
          mastery={ms}
          section={sec}
          onDone={(id) => {
            setAct(false);
            if (id) onAction(id);
          }}
        />
      )}
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : q.error || !a ? (
        <ErrorState message={arabicError(q.error)} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                [tr("ws19.lo_measure.68"), T(a.targeted)],
                [tr("ws19.lo_measure.69"), T(a.present)],
                [tr("ws19.lo_measure.70"), T(a.absent)],
                [tr("ws19.lo_measure.71"), T(a.exempt)],
                [tr("ws19.lo_measure.75"), T(a.missing)],
                [tr("ws19.lo_measure.73"), meanText(a)],
              ] as const
            ).map(([l, v]) => (
              <div key={l} className="rounded-lg border p-2">
                <div className="text-xs text-muted-foreground">{l}</div>
                <div className="font-bold">{v}</div>
              </div>
            ))}
          </div>
          {a.small_sample && a.present > 0 && (
            <p className="text-sm text-muted-foreground">
              {tr("ws19.lo_measure.105", { present: String(a.present) })}
            </p>
          )}
          {a.outside > 0 && (
            <p className="text-sm text-muted-foreground">
              {tr("ws19.lo_measure.106", { outside: String(a.outside) })}
            </p>
          )}
          {a.present > 0 && (
            <div aria-label={tr("ws19.lo_measure.107")}>
              <p className="text-sm font-medium">{tr("ws19.lo_measure.108")}</p>
              <div className="mt-1 grid gap-1">
                {a.distribution.map((d) => (
                  <div key={d.from} className="flex items-center gap-2 text-xs">
                    <span className="w-16 shrink-0">
                      {tr("ws19.lo_measure.109", {
                        from: String(d.from),
                        p: String(Math.floor(d.to)),
                      })}
                    </span>
                    <span
                      className="h-3 rounded bg-primary"
                      style={{
                        width: `${(d.n / a.present) * 100}%`,
                        minWidth: d.n ? 4 : 0,
                      }}
                    />
                    <span>{d.n}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {a.mastery ? (
            <div className="text-sm">
              <p className="font-medium">
                {tr("ws19.lo_measure.110", {
                  title: String(a.mastery.title),
                  version: String(a.mastery.version),
                  p: String(a.mastery.published_at.slice(0, 10)),
                })}
              </p>
              <ul>
                {a.mastery.levels.map((l) => (
                  <li key={l.label}>
                    {tr("ws19.lo_measure.111", {
                      label: String(l.label),
                      min_pct: String(l.min_pct),
                      n: String(l.n),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{tr("ws19.lo_measure.112")}</p>
          )}
          {a.by_section.length > 1 && (
            <div className="text-sm">
              <p className="font-medium">{tr("ws19.lo_measure.113")}</p>
              <ul>
                {a.by_section.map((s) => (
                  <li key={s.section}>
                    {tr("ws19.lo_measure.132", {
                      section: String(s.section),
                      targeted: String(s.targeted),
                      present: String(s.present),
                      p: String(
                        s.mean_pct === null
                          ? tr("ws19.lo_measure.75")
                          : tr("ws19.lo_measure.115", {
                              mean_pct: String(s.mean_pct),
                            }),
                      ),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {a.skills ? (
            <div className="text-sm">
              <p className="font-medium">
                {tr("ws19.lo_measure.116", { mapping: String(a.mapping) })}
              </p>
              <ul>
                {a.skills.map((s) => (
                  <li key={s.skill}>
                    {tr("ws19.lo_measure.133", {
                      skill: String(s.skill),
                      p: String(
                        s.mean_pct === null
                          ? tr("ws19.lo_measure.75")
                          : tr("ws19.lo_measure.115", {
                              mean_pct: String(s.mean_pct),
                            }),
                      ),
                      students: String(s.students),
                      items: String(s.items),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{tr("ws19.lo_measure.118")}</p>
          )}
          {a.items && (
            <div className="overflow-x-auto">
              <p className="text-sm font-medium">{tr("ws19.lo_measure.119")}</p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    {[
                      tr("ws19.lo_measure.120"),
                      tr("ws19.lo_measure.32"),
                      tr("ws19.lo_measure.121"),
                      tr("ws19.lo_measure.122"),
                      tr("ws19.lo_measure.123"),
                      tr("ws19.lo_measure.124"),
                    ].map((h) => (
                      <th key={h} className="p-1 text-start">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.items.map((i) => (
                    <tr key={i.code} className="border-b">
                      <td className="p-1">{i.code}</td>
                      <td className="p-1">{i.skill}</td>
                      <td className="p-1">{i.answered}</td>
                      <td className="p-1">
                        {i.p === null
                          ? tr("ws19.lo_measure.75")
                          : tr("ws19.lo_measure.125", {
                              p: String(Math.round(i.p * 100)),
                            })}
                      </td>
                      <td className="p-1">{i.discrimination ?? tr("ws19.lo_measure.126")}</td>
                      <td className="p-1">
                        {i.options
                          ? Object.entries(i.options)
                              .map(([o, n]) => `${o}${o === i.key ? "✓" : ""}: ${n}`)
                              .join(" · ")
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ResultsPanel({ m }: { m: MD }) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const q = useLo<
    {
      student: string;
      section: string | null;
      status: string;
      score: number | null;
    }[]
  >(["results", m.id, m.rev], "sv5_result_list", { _measure: m.id }, open);
  return (
    <details
      className="rounded-lg border p-3"
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary className="cursor-pointer font-semibold">
        {tr("ws19.lo_measure.127", { targeted: String(m.counts.targeted) })}
      </summary>
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("ws19.lo_measure.128")} />
      ) : (
        <div className="mt-2 max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                {[
                  tr("ws19.lo_measure.60"),
                  tr("ws19.lo_measure.98"),
                  tr("ws19.lo_measure.61"),
                  tr("ws19.lo_measure.62"),
                ].map((h) => (
                  <th key={h} className="p-1 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.map((r, i) => (
                <tr key={i} className="border-b">
                  <td className="p-1">{r.student}</td>
                  <td className="p-1">{r.section ?? tr("ws19.lo_measure.129")}</td>
                  <td className="p-1">{RES_STATUS[r.status]}</td>
                  <td className="p-1">
                    {r.score ?? (r.status === "missing" ? tr("ws19.lo_measure.75") : "—")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
