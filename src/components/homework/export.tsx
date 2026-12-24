import { useState } from "react";
import { selectCls } from "@/components/ui/native-select";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx } from "@/lib/export";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/ws26";

export const REPORT_LABEL: Record<string, string> = lz(() => ({
  homework: tr("ws26.homework_export.1139"),
  submissions: tr("ws26.homework_export.1140"),
  pending: tr("ws26.homework_export.1141"),
  results: tr("ws26.homework_export.1142"),
  family: tr("ws26.homework_export.1143"),
}));

const ORDER = lz(() => [
  tr("ws26.guidance_reports.329"),
  tr("ws26.homework_export.1144"),
  tr("ws26.guidance_reports.330"),
  tr("ws26.homework_export.1145"),
  tr("ws26.guidance_cases.490"),
  tr("ws26.homework_export.1146"),
  tr("ws26.homework_new.254"),
  tr("ws26.homework_id.177"),
  tr("ws26.homework_export.1147"),
  tr("ws26.homework_list.1012"),
  tr("ws26.homework_export.1148"),
  tr("ws26.homework_id.189"),
  tr("ws26.homework_export.1149"),
  tr("ws26.homework_export.1150"),
  tr("ws26.homework_new.263"),
  tr("ws26.homework_export.1151"),
  tr("ws26.homework_export.1152"),
]);
const VALUE_AR: Record<string, string> = lz(() => ({
  draft: tr("ws26.guidance_model.297"),
  scheduled: tr("ws26.homework_export.1153"),
  published: tr("ws26.homework_export.1154"),
  closed: tr("ws26.homework_export.1155"),
  archived: tr("ws26.homework_export.1156"),
  cancelled: tr("ws26.guidance_case_model.698"),
  none: tr("ws26.homework_export.1157"),
  submitted: tr("ws26.homework_export.1158"),
  resubmitted: tr("ws26.homework_export.1159"),
  returned: tr("ws26.homework_export.1160"),
  paper: tr("ws26.homework_export.1161"),
  late: tr("ws26.homework_list.1012"),
}));
const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (VALUE_AR[s]) s = VALUE_AR[s]!;
  if (/^-?\d+\.00$/.test(s)) s = s.slice(0, -3);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s; // spreadsheet formula injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const cols = (rows: Row[]) => {
  const keys = Object.keys(rows[0] ?? {});
  const rank = (k: string) => {
    const i = ORDER.indexOf(k);
    return i < 0 ? 99 : i;
  };
  return [...keys].sort((a, b) => rank(a) - rank(b));
};
const plain = (v: unknown) => {
  if (v == null) return null;
  if (typeof v === "number") return v;
  const s = String(v);
  return VALUE_AR[s] ?? (/^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s);
};
/** Header + typed rows for XLSX/PDF (same ordering/translation as CSV). */
export function toTable(rows: Row[]) {
  const c = cols(rows);
  return { headers: c, body: rows.map((r) => c.map((k) => plain(r[k]))) };
}

/** CSV (UTF-8 with BOM so Excel shows Arabic). Rows come from homework_report, which enforces scope on the server. */
export function toCsv(rows: Row[]): string {
  if (!rows.length) return "\uFEFF";
  const keys = Object.keys(rows[0]!);
  const rank = (k: string) => {
    const i = ORDER.indexOf(k);
    return i < 0 ? 99 : i;
  };
  const cols = [...keys].sort((a, b) => rank(a) - rank(b));
  return (
    "\uFEFF" +
    [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n")
  );
}

export function ExportBar({
  course,
  kinds,
  note,
}: {
  course: string | null;
  kinds: string[];
  note?: string;
}) {
  const t = useT();
  const [kind, setKind] = useState(kinds[0]!);
  const [preview, setPreview] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    const { data, error } = await db.rpc("homework_report", {
      _course: course,
      _kind: kind,
    });
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      return null;
    }
    setPreview(data as Row[]);
    return data as Row[];
  }
  function download(rows: Row[]) {
    const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rikaz-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  const meta = () => ({
    title: REPORT_LABEL[kind] ?? t("ws26.guidance_case_model.672"),
    filters: [REPORT_LABEL[kind] ?? kind],
    note: kind === "family" ? t("ws26.homework_export.1162") : t("ws26.homework_export.1163"),
  });
  return (
    <div className="mb-4 space-y-2 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">{t("ws26.homework_export.1164")}</span>
        <select
          aria-label={t("ws26.homework_export.1165")}
          className={selectCls(undefined, true)}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setPreview(null);
          }}
        >
          {kinds.map((k) => (
            <option key={k} value={k}>
              {REPORT_LABEL[k]}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" disabled={busy} onClick={load}>
          {t("ws26.homework_export.1166")}
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            const r = preview ?? (await load());
            if (r) {
              const t = toTable(r);
              exportXlsx(meta(), t.headers, t.body);
            }
          }}
        >
          <Download className="size-4" /> Excel
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={async () => {
            const r = preview ?? (await load());
            if (r) {
              const t = toTable(r);
              setBusy(true);
              try {
                await exportPdf(meta(), t.headers, t.body);
              } finally {
                setBusy(false);
              }
            }
          }}
        >
          <Download className="size-4" /> PDF
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            const r = preview ?? (await load());
            if (r) download(r);
          }}
        >
          CSV
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{note ?? t("ws26.homework_export.1167")}</p>
      {preview && (
        <p className="text-xs">
          {preview.length} {t("ws26.homework_export.1168")}
          {preview.length
            ? t("ws26.homework_export.1169", {
                p0: Object.keys(preview[0]!).join(t("ws26.classrooms_section_id.62")),
              })
            : ""}
        </p>
      )}
    </div>
  );
}
