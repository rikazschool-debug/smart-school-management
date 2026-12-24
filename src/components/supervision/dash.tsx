import { useState } from "react";
import { Download, ExternalLink, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport, type ExportMeta } from "@/lib/export";
import { riyadhText, type SvSearch } from "./model";
import { useLo } from "./lo";
import {
  DASH_NOTE,
  detailRows,
  IND_STATE,
  indValue,
  ROW_HEADERS,
  rowLink,
  statusCell,
  SUMMARY_HEADERS,
  summaryRows,
  type Dash,
  type Indicator,
} from "./dash-model";
import { useT, tr, tl } from "@/i18n";
import { lz } from "@/i18n/lazy";

type Go = (s: SvSearch, replace?: boolean) => void;
const STATUS: Record<string, string> = lz(() => ({
  approved: tr("ws19.dash.1"),
  submitted: tr("ws19.dash.2"),
  needs_info: tr("ws19.dash.3"),
  executed: tr("ws19.dash.4"),
  scheduled: tr("ws19.dash.5"),
  missed: tr("ws19.dash.6"),
  present: tr("ws19.dash.7"),
  done: tr("ws19.dash.8"),
  running: tr("ws19.dash.9"),
  not_measured: tr("ws19.dash.10"),
  met: tr("ws19.dash.11"),
  partial: tr("ws19.dash.12"),
  not_met: tr("ws19.dash.13"),
  not_comparable: tr("ws19.dash.14"),
  proposed: tr("ws19.dash.15"),
  returned: tr("ws19.dash.16"),
  verified: tr("ws19.dash.17"),
  school: tr("ws19.dash.18"),
  diagnostic: tr("ws19.dash.19"),
  formative: tr("ws19.dash.20"),
  final: tr("ws19.dash.21"),
  nafes: tr("ws19.dash.22"),
  qudrat: tr("ws19.dash.23"),
  tahsili: tr("ws19.dash.24"),
  bulletin: tr("ws19.dash.25"),
  guide: tr("ws19.dash.26"),
  strategy: tr("ws19.dash.27"),
  assessment_tool: tr("ws19.dash.28"),
  template: tr("ws19.dash.29"),
  training: tr("ws19.dash.30"),
}));
const st = (s: string) => STATUS[s] ?? s;
const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });

/** «لوحة المؤشرات» — scoped indicators; each opens its own records. Numbers come only from sv5_dash. */
export function Dashboard({ org, go }: { org: string; go: Go }) {
  const tr = useT();
  const [f, setF] = useState(() => {
    const t = new Date();
    return {
      school: "",
      from: day(new Date(t.getTime() - 120 * 864e5)),
      to: day(t),
    };
  });
  const [openKey, setOpenKey] = useState<string | null>(null);
  const q = useLo<Dash>(
    ["dash", org, f],
    "sv5_dash",
    { _org: org, _school: f.school || null, _from: f.from, _to: f.to },
    !!f.from && !!f.to,
  );
  const d = q.data;
  const meta = (title: string): ExportMeta => ({
    title,
    school: d?.schools.map((s) => s.name).join(tr("ws19.dash.31")),
    filters: [
      tr("ws19.dash.32", { from: String(f.from), to: String(f.to) }),
      f.school
        ? tr("ws19.dash.33", {
            p: String(d?.schools.find((s) => s.id === f.school)?.name ?? ""),
          })
        : tr("ws19.dash.34"),
      tr("ws19.dash.35", { p: String(d?.scope ?? "") }),
      tr("ws19.dash.36", { p: String(riyadhText(d?.generated_at)) }),
    ],
    note: DASH_NOTE(),
  });
  const open = d?.indicators.find((i) => i.key === openKey) ?? null;
  return (
    <div className="space-y-4">
      <Button variant="outline" onClick={() => go({ tab: "outcomes", lo: "documents" }, false)}>
        <FileText />
        {tl("سجلات التحصيل")}
      </Button>
      <p className="rounded bg-muted px-3 py-2 text-sm">{DASH_NOTE()}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          <span>{tr("ws19.dash.37")}</span>
          <Input
            type="date"
            aria-label={tr("ws19.dash.38")}
            value={f.from}
            onChange={(e) => setF({ ...f, from: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span>{tr("ws19.dash.39")}</span>
          <Input
            type="date"
            aria-label={tr("ws19.dash.40")}
            value={f.to}
            onChange={(e) => setF({ ...f, to: e.target.value })}
          />
        </label>
        {(d?.schools.length ?? 0) > 1 || f.school ? (
          <label className="grid gap-1 text-sm">
            <span>{tr("ws19.dash.41")}</span>
            <select
              aria-label={tr("ws19.dash.42")}
              className={selectCls()}
              value={f.school}
              onChange={(e) => {
                setF({ ...f, school: e.target.value });
                setOpenKey(null);
              }}
            >
              <option value="">{tr("ws19.dash.34")}</option>
              {(d?.schools ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {d && (
          <span className="ms-auto flex">
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.dash.43")}
              onClick={() =>
                exportXlsx(meta(tr("ws19.dash.44")), SUMMARY_HEADERS, summaryRows(d, riyadhText))
              }
            >
              <Download />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.dash.45")}
              onClick={() =>
                void exportPdf(
                  meta(tr("ws19.dash.44")),
                  SUMMARY_HEADERS,
                  summaryRows(d, riyadhText),
                )
              }
            >
              <FileText />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("ws19.dash.46")}
              onClick={() =>
                printReport(meta(tr("ws19.dash.44")), SUMMARY_HEADERS, summaryRows(d, riyadhText))
              }
            >
              <Printer />
            </Button>
          </span>
        )}
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : (
        d && (
          <>
            <p className="text-sm">
              <b>{tr("ws19.dash.47")}</b> {d.scope}
            </p>
            <ul
              className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
              aria-label={tr("ws19.dash.48")}
            >
              {d.indicators.map((i) => (
                <IndCard
                  key={i.key}
                  i={i}
                  from={d.from}
                  to={d.to}
                  active={openKey === i.key}
                  onOpen={() => setOpenKey(openKey === i.key ? null : i.key)}
                />
              ))}
            </ul>
            {open && <IndRows i={open} go={go} meta={meta} />}
          </>
        )
      )}
    </div>
  );
}

function IndCard({
  i,
  from,
  to,
  active,
  onOpen,
}: {
  i: Indicator;
  from: string;
  to: string;
  active: boolean;
  onOpen: () => void;
}) {
  const tr = useT();
  const empty = i.state === "no_data" || i.state === "not_measured";
  return (
    <li
      className={`flex flex-col gap-1 rounded-lg border bg-card p-3 ${active ? "border-primary" : ""}`}
    >
      <div className="flex justify-between gap-2">
        <b>{i.label}</b>
        {i.state !== "value" && (
          <span className="rounded bg-muted px-2 text-xs leading-6">{IND_STATE[i.state]}</span>
        )}
      </div>
      <p className={`text-xl font-bold ${empty ? "text-muted-foreground" : ""}`}>{indValue(i)}</p>
      <p className="text-xs text-muted-foreground">{i.definition}</p>
      <p className="text-xs">
        {tr("ws19.dash.68", {
          p: String(i.denominator_def ?? tr("ws19.dash.50")),
          from: String(from),
          to: String(to),
        })}
      </p>
      <p className="text-xs text-muted-foreground">
        {tr("ws19.dash.51", {
          p: String(i.last_update ? riyadhText(i.last_update) : "—"),
        })}
      </p>
      <Button
        size="sm"
        variant="outline"
        className="mt-auto self-start"
        disabled={!i.count}
        onClick={onOpen}
      >
        {active ? tr("ws19.dash.52") : tr("ws19.dash.53", { count: String(i.count) })}
      </Button>
    </li>
  );
}

function IndRows({ i, go, meta }: { i: Indicator; go: Go; meta: (t: string) => ExportMeta }) {
  const tr = useT();
  const m = () => {
    const b = meta(tr("ws19.dash.54", { label: String(i.label) }));
    return {
      ...b,
      details: [
        ...b.filters,
        tr("ws19.dash.55", { p: String(indValue(i)) }),
        tr("ws19.dash.56", { definition: String(i.definition) }),
        tr("ws19.dash.57", {
          p: String(i.denominator_def ?? tr("ws19.dash.69")),
        }),
      ],
    };
  };
  return (
    <section
      aria-label={tr("ws19.dash.58", { label: String(i.label) })}
      className="space-y-2 rounded-lg border p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-semibold">
          {tr("ws19.dash.59", {
            label: String(i.label),
            count: String(i.count),
          })}
        </h4>
        <span className="ms-auto flex">
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("ws19.dash.60")}
            onClick={() => exportXlsx(m(), ROW_HEADERS, detailRows(i, st))}
          >
            <Download />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("ws19.dash.61")}
            onClick={() => void exportPdf(m(), ROW_HEADERS, detailRows(i, st))}
          >
            <FileText />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("ws19.dash.62")}
            onClick={() => printReport(m(), ROW_HEADERS, detailRows(i, st))}
          >
            <Printer />
          </Button>
        </span>
      </div>
      {i.truncated && <p className="text-xs text-destructive">{tr("ws19.dash.63")}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-start">
              {ROW_HEADERS.map((h) => (
                <th key={h} className="p-1 text-start">
                  {h}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {i.rows.map((r) => {
              const l = rowLink(i.key, r);
              return (
                <tr key={r.id} className="border-b">
                  <td className="p-1">{r.title}</td>
                  <td className="p-1">{r.school}</td>
                  <td className="p-1">{r.date ?? "—"}</td>
                  <td className="p-1">{statusCell(i, r, st)}</td>
                  <td className="p-1">
                    {i.unit === "hours"
                      ? tr("ws19.dash.64", { p: String(r.hours ?? 0) })
                      : r.hit
                        ? tr("ws19.dash.65")
                        : tr("ws19.dash.66")}
                  </td>
                  <td className="p-1">
                    {l && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={tr("ws19.dash.67", {
                          title: String(r.title),
                        })}
                        onClick={() => go(l, false)}
                      >
                        <ExternalLink />
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
