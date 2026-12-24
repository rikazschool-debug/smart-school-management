import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, ExternalLink, FileText, Printer } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { SchoolExportBrand } from "@/components/student-finance/school-brand";
import { tl } from "@/i18n";
import { achievementRecords, achievementRows, type AchievementFilter } from "./achievement-model";
import { REC_STATUS, riyadhText, type SvRecord, type SvSearch } from "./model";

/** Only the existing caller-authorized record list; no private detail reads or parallel gradebook. */
export function AchievementDocuments({
  org,
  go,
}: {
  org: string;
  go: (s: SvSearch, replace?: boolean) => void;
}) {
  const q = useQuery({
    queryKey: ["sv-recs", org],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv_rec_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as SvRecord[];
    },
  });
  const [f, setF] = useState<AchievementFilter>({
    school: "",
    key: "",
    status: "",
    query: "",
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const all = achievementRecords(q.data ?? [], {
    school: "",
    key: "",
    status: "",
    query: "",
  });
  const rows = achievementRecords(all, f);
  const schools = [...new Map(all.map((r) => [r.school_id, r.school])).entries()];
  const forms = [...new Map(all.map((r) => [r.form_key, r.title])).entries()];
  const headers = [
    tl("النموذج"),
    tl("المدرسة"),
    tl("المعلم"),
    tl("الحالة"),
    tl("الإصدار"),
    tl("كاتب السجل"),
    tl("آخر تحديث"),
  ];
  const report = achievementRows(rows, (s) => REC_STATUS[s], riyadhText);
  const meta = {
    title: tl("سجلات التحصيل — نواتج التعلم"),
    school: [...new Set(rows.map((r) => r.school))].join("، "),
    filters: [
      schools.find(([id]) => id === f.school)?.[1] ?? tl("جميع المدارس المتاحة"),
      forms.find(([key]) => key === f.key)?.[1] ?? tl("جميع النماذج"),
      f.status ? REC_STATUS[f.status as SvRecord["status"]] : tl("جميع الحالات"),
      f.query,
    ].filter(Boolean),
    note: tl(
      "سجلات توثيق التحصيل؛ القياسات والفروق تؤخذ من نتائج الاختبارات المعتمدة، ولا تُستنتج من نص النموذج.",
    ),
  };
  return (
    <section
      className="min-w-0 max-w-full space-y-3 overflow-hidden"
      aria-label={tl("سجلات التحصيل")}
    >
      <SchoolExportBrand
        schoolId={f.school || null}
        name={schools.find(([id]) => id === f.school)?.[1] ?? ""}
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={selectCls()}
          aria-label={tl("مدرسة سجلات التحصيل")}
          value={f.school}
          onChange={(e) => setF({ ...f, school: e.target.value })}
        >
          <option value="">{tl("جميع المدارس المتاحة")}</option>
          {schools.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          className={selectCls("max-w-full")}
          aria-label={tl("نموذج التحصيل")}
          value={f.key}
          onChange={(e) => setF({ ...f, key: e.target.value })}
        >
          <option value="">{tl("جميع النماذج")}</option>
          {forms.map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
        <select
          className={selectCls()}
          aria-label={tl("حالة سجل التحصيل")}
          value={f.status}
          onChange={(e) => setF({ ...f, status: e.target.value })}
        >
          <option value="">{tl("جميع الحالات")}</option>
          {Object.entries(REC_STATUS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <Input
          className="w-56 max-w-full"
          aria-label={tl("بحث سجلات التحصيل")}
          placeholder={tl("بحث بالمعلم أو النموذج")}
          value={f.query}
          onChange={(e) => setF({ ...f, query: e.target.value })}
        />
        <span className="ms-auto flex">
          <Button
            variant="ghost"
            size="icon"
            title={tl("تصدير Excel")}
            aria-label={tl("تصدير سجلات التحصيل Excel")}
            disabled={!rows.length}
            onClick={() => exportXlsx(meta, headers, report)}
          >
            <Download />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={tl("تصدير PDF")}
            aria-label={tl("تصدير سجلات التحصيل PDF")}
            disabled={!rows.length}
            onClick={() => void exportPdf(meta, headers, report)}
          >
            <FileText />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={tl("طباعة")}
            aria-label={tl("طباعة سجلات التحصيل")}
            disabled={!rows.length}
            onClick={() => printReport(meta, headers, report)}
          >
            <Printer />
          </Button>
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        {tl("عدد السجلات")}: <b>{rows.length}</b>
      </p>
      {!rows.length ? (
        <EmptyState title={tl("لا توجد سجلات تحصيل مطابقة")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                {headers.map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
                <th className="p-2">
                  <span className="sr-only">{tl("فتح المصدر")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className="border-b">
                  {(report[i] ?? []).map((cell, j) => (
                    <td key={j} className="p-2">
                      {cell}
                    </td>
                  ))}
                  <td className="p-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${tl("فتح المصدر")}: ${r.title}`}
                      title={tl("فتح المصدر")}
                      onClick={() => go({ tab: "records", id: r.id }, false)}
                    >
                      <ExternalLink />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
