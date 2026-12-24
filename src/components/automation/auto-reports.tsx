// Automation reports: data snapshots generated on the server by approved rules (au_reports). Reading is RLS-bound:
// only people the rule shared the report with (and still active) or the system manager. PDF/Excel are rendered from the
// stored snapshot by the shared export service (src/lib/export.ts), so school branding stays the same everywhere.
import { arLoc } from "./lazy";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, FileText, ChevronLeft, Download } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { exportPdf, exportXlsx } from "@/lib/export";
import { rpc, type Any } from "@/components/automation/lib";
import { tr, useLang } from "@/i18n";
import { lazy } from "./lazy";

const fmtDate = (s: string) =>
  new Date(s).toLocaleString(arLoc("ar-SA-u-nu-latn"), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Riyadh",
  });
const cell = (v: unknown) =>
  v === null || v === undefined
    ? "—"
    : typeof v === "boolean"
      ? v
        ? tr("au.templates.37")
        : tr("au.templates.38")
      : typeof v === "number"
        ? v
        : String(v);
const SUM_LABELS = lazy<Record<string, string>>(() => ({
  days: tr("au.auto_reports.1"),
  present: tr("au.auto_reports.2"),
  late: tr("au.auto_reports.3"),
  absent: tr("au.auto_reports.4"),
  excused: tr("au.auto_reports.5"),
  total: tr("au.auto_reports.6"),
  absence_rate: tr("au.auto_reports.7"),
  count: tr("au.auto_reports.8"),
}));
export function AutoReportsList({ orgId }: { orgId: string }) {
  useLang();
  const q = useQuery({
    queryKey: ["au-reports", orgId],
    queryFn: () => rpc<Any[]>("au_reports_list", { _org: orgId }),
  });
  return (
    <div className="space-y-5">
      <PageHeader title={tr("au.auto_reports.9")} desc={tr("au.auto_reports.10")} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("au.auto_reports.11")} hint={tr("au.auto_reports.12")} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {q.data.map((r) => (
            <li key={r.id}>
              <Link
                to="/app/auto-reports/$id"
                params={{ id: r.id }}
                className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
              >
                <FileText className="size-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{r.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {[
                      r.school,
                      r.rule && tr("au.auto_reports.13", { p1: r.rule }),
                      tr("au.auto_reports.14", { p1: r.rows }),
                      fmtDate(r.created_at),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
                <ChevronLeft className="size-4 text-muted-foreground ltr:rotate-180" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Files stored by the server worker (au_files, RLS = report readers); opened only through a short-lived signed link. */
function StoredFiles({ id }: { id: string }) {
  useLang();
  const f = useQuery({
    queryKey: ["au-files", id],
    queryFn: async () =>
      (
        await supabase
          .from("au_files")
          .select("id,format,status,path,bytes,rendered_at")
          .eq("report_id", id)
          .order("format")
      ).data ?? [],
    refetchInterval: (q) =>
      ((q.state.data ?? []) as Any[]).some((x) => x.status !== "ready" && x.status !== "failed")
        ? 15000
        : false,
  });
  const open = async (path: string) => {
    const r = await supabase.storage.from("au-files").createSignedUrl(path, 60);
    if (r.error || !r.data) {
      toast.error(tr("au.auto_reports.15"));
      return;
    }
    window.open(r.data.signedUrl, "_blank", "noopener");
  };
  const files = (f.data ?? []) as Any[];
  if (!files.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 text-sm">
      <span className="font-semibold">{tr("au.auto_reports.24")}</span>
      {files.map((x) =>
        x.status === "ready" ? (
          <Button key={x.id} size="sm" variant="outline" onClick={() => void open(x.path)}>
            <Download className="size-4" />
            {x.format === "pdf" ? "PDF" : "Excel"}
          </Button>
        ) : (
          <span
            key={x.id}
            className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
          >
            {x.format === "pdf" ? "PDF" : "Excel"}:{" "}
            {x.status === "failed" ? tr("au.auto_reports.16") : tr("au.auto_reports.17")}
          </span>
        ),
      )}
    </div>
  );
}

export function AutoReportView({ id }: { id: string }) {
  useLang();
  const q = useQuery({
    queryKey: ["au-report", id],
    queryFn: () => rpc<Any>("au_report_get", { _id: id }),
    retry: false,
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={(q.error as Error | null)?.message ?? tr("au.auto_reports.18")} />;
  const r = q.data;
  if (r.summary?.doc)
    return (
      <div className="space-y-5">
        <PageHeader
          title={r.title}
          desc={[
            r.school,
            r.rule ? tr("au.auto_reports.13", { p1: r.rule }) : "",
            tr("au.auto_reports.19", { p1: fmtDate(r.created_at) }),
          ]
            .filter(Boolean)
            .join(" · ")}
        />
        <StoredFiles id={id} />
        <article className="whitespace-pre-wrap rounded-xl border border-border bg-card p-5 leading-8">
          {String(r.summary.body ?? "")}
        </article>
        <p className="text-xs text-muted-foreground">{tr("au.auto_reports.25")}</p>
      </div>
    );
  const cols: { key: string; label: string }[] = r.columns ?? [];
  const headers = cols.map((c) => c.label);
  const rows = (r.rows as Any[]).map((x) => cols.map((c) => cell(x[c.key])));
  const sum = Object.entries((r.summary ?? {}) as Record<string, unknown>);
  const meta = {
    title: r.title,
    school: r.school ?? undefined,
    filters: [
      r.rule ? tr("au.auto_reports.13", { p1: r.rule }) : "",
      r.period_from ? tr("au.auto_reports.20", { p1: r.period_from, p2: r.period_to }) : "",
      tr("au.auto_reports.19", { p1: fmtDate(r.created_at) }),
    ].filter(Boolean),
    note: r.truncated ? tr("au.auto_reports.21") : undefined,
  };
  return (
    <div className="space-y-5">
      <PageHeader
        title={r.title}
        desc={meta.filters.join(" · ")}
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => exportXlsx(meta, headers, rows)}>
              <FileSpreadsheet className="size-4" />
              Excel
            </Button>
            <Button onClick={() => exportPdf(meta, headers, rows)}>
              <FileText className="size-4" />
              PDF
            </Button>
          </div>
        }
      />
      <StoredFiles id={id} />
      {sum.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {sum.map(([k, v]) => (
            <div key={k} className="rounded-xl border border-border bg-card p-3">
              <div className="text-xs text-muted-foreground">
                {SUM_LABELS[k] ??
                  (k.startsWith("sum_")
                    ? tr("au.auto_reports.22", {
                        p1: cols.find((c) => c.key === k.slice(4))?.label ?? "",
                      })
                    : k)}
              </div>
              <div className="text-lg font-bold">{String(v ?? "—")}</div>
            </div>
          ))}
        </div>
      )}
      {!rows.length ? (
        <EmptyState title={tr("au.auto_reports.23")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/60">
              <tr>
                {headers.map((h) => (
                  <th key={h} className="px-3 py-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className="border-t border-border">
                  {row.map((c, j) => (
                    <td key={j} className="px-3 py-2">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Link to="/app/auto-reports" className="inline-block text-sm text-primary hover:underline">
        {tr("au.auto_reports.26")}
      </Link>
    </div>
  );
}
