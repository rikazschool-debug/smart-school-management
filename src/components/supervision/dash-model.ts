// Supervision dashboard (sv5_dash) — client helpers. Every number comes from the server over rows the caller may read.
import type { SvSearch } from "./model";
import { tr } from "@/i18n";
import { lz } from "@/i18n/lazy";

export type IndState = "value" | "zero" | "no_data" | "not_measured";
export type IndRow = {
  id: string;
  title: string;
  school: string;
  date: string | null;
  status: string;
  hit: boolean;
  upd: string | null;
  hours?: number;
  program_id?: string;
  diff?: number | null;
};
export type Indicator = {
  key: string;
  label: string;
  definition: string;
  denominator_def: string | null;
  unit: "ratio" | "count" | "hours";
  num: number;
  den: number | null;
  count: number;
  state: IndState;
  last_update: string | null;
  rows: IndRow[];
  truncated: boolean;
};
export type Dash = {
  scope: string;
  from: string;
  to: string;
  generated_at: string;
  schools: { id: string; name: string; role: string }[];
  indicators: Indicator[];
};

export const IND_STATE: Record<IndState, string> = lz(() => ({
  value: "",
  zero: tr("ws19.dash_model.1"),
  no_data: tr("ws19.dash_model.2"),
  not_measured: tr("ws19.dash_model.3"),
}));
export const DASH_NOTE = () => tr("ws19.dash_model.4");

/** Display value: never shows 0 for «لا توجد بيانات»/«لم يُقس». */
export function indValue(i: Pick<Indicator, "state" | "unit" | "num" | "den">): string {
  if (i.state === "no_data" || i.state === "not_measured") return IND_STATE[i.state];
  const n = Number.isInteger(i.num) ? String(i.num) : i.num.toFixed(2);
  if (i.unit === "hours") return tr("ws19.dash_model.5", { n: String(n) });
  if (i.unit === "ratio" && i.den)
    return tr("ws19.dash_model.6", {
      n: String(n),
      den: String(i.den),
      p: String(Math.round((i.num / i.den) * 100)),
    });
  return n;
}

export function rowLink(key: string, r: Pick<IndRow, "id" | "program_id">): SvSearch | null {
  switch (key) {
    case "records":
      return { tab: "records", id: r.id };
    case "visits":
      return { tab: "work", view: "visits", id: r.id };
    case "dev_plans":
      return { tab: "pd", pd: "devplans", id: r.id };
    case "pd_hours":
      return r.program_id ? { tab: "pd", pd: "programs", id: r.program_id } : null;
    case "measures":
      return { tab: "outcomes", lo: "measures", id: r.id };
    case "actions":
    case "impact":
      return { tab: "outcomes", lo: "actions", id: r.id };
    case "portfolio":
      return { tab: "resources", rs: "portfolio" };
    case "resources":
      return { tab: "resources", rs: "library", id: r.id };
    default:
      return null;
  }
}

export const SUMMARY_HEADERS = lz(() => [
  tr("ws19.dash_model.7"),
  tr("ws19.dash_model.8"),
  tr("ws19.dash_model.9"),
  tr("ws19.dash_model.10"),
  tr("ws19.dash_model.11"),
  tr("ws19.dash_model.12"),
  tr("ws19.dash_model.13"),
  tr("ws19.dash_model.14"),
]);
export function summaryRows(d: Dash, fmt: (iso: string | null) => string): (string | number)[][] {
  return d.indicators.map((i) => [
    i.label,
    indValue(i),
    i.state === "no_data" || i.state === "not_measured" ? "—" : i.num,
    i.den ?? "—",
    i.denominator_def ?? tr("ws19.dash_model.15"),
    IND_STATE[i.state] || tr("ws19.dash_model.16"),
    i.definition,
    fmt(i.last_update),
  ]);
}
export const ROW_HEADERS = lz(() => [
  tr("ws19.dash_model.17"),
  tr("ws19.dash_model.18"),
  tr("ws19.dash_model.19"),
  tr("ws19.dash_model.12"),
  tr("ws19.dash_model.20"),
]);
/** «+20 نقطة» — the measured point difference of a finished action, shown beside its effect status. */
export function diffText(d: number): string {
  return tr("ws19.dash_model.24", { p: String(d > 0 ? "+" + d : d) });
}
/** The status cell, shared by the on-screen table and the exported report so the two can never disagree. */
export function statusCell(
  i: Pick<Indicator, "key">,
  r: IndRow,
  status: (s: string) => string,
): string {
  return (
    status(r.status) +
    (i.key === "impact" && typeof r.diff === "number" ? ` (${diffText(r.diff)})` : "")
  );
}
export function detailRows(i: Indicator, status: (s: string) => string): (string | number)[][] {
  return i.rows.map((r) => [
    r.title,
    r.school,
    r.date ?? "—",
    statusCell(i, r, status),
    i.unit === "hours"
      ? tr("ws19.dash_model.21", { p: String(r.hours ?? 0) })
      : r.hit
        ? tr("ws19.dash_model.22")
        : tr("ws19.dash_model.23"),
  ]);
}
