import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, Printer } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { tl } from "@/i18n";
import { riyadhText } from "./model";
import { REC_STATE, VISIT_STATE, weekStart } from "./work-model";

type WeekRec = {
  no: number;
  action: string;
  due: string;
  state: string;
  reply: string | null;
  verification: string | null;
  remedial_title: string | null;
};
type WeekVisit = {
  id: string;
  school_id: string;
  school: string;
  teacher: string | null;
  author: string;
  at: string;
  state: string;
  kind: string;
  recommendations: WeekRec[];
};

/** Weekly supervisor report: executed/scheduled visits in the caller's work scope for one week, with each recommendation's outcome.
 * One school or all schools: the header, the counters and the exported rows all follow the same selection. */
export function WeeklyReport({
  org,
  today,
  schools,
}: {
  org: string;
  today: string;
  schools?: { id: string; name: string }[];
}) {
  const [from, setFrom] = useState(weekStart(today));
  const [school, setSchool] = useState("");
  const q = useQuery({
    queryKey: ["sv3-weekly", org, from],
    retry: false,
    queryFn: async () => {
      const r = await db.rpc("sv3_weekly_report", { _org: org, _from: from });
      if (r.error) throw r.error;
      return r.data as unknown as WeekVisit[];
    },
  });
  const all = q.data ?? [];
  const scoped = school ? all.filter((v) => v.school_id === school) : all;
  const schoolName = schools?.find((s) => s.id === school)?.name;
  const rows = scoped.flatMap((v) =>
    (v.recommendations.length ? v.recommendations : [null]).map((r) => [
      v.school,
      v.teacher ?? "—",
      v.author,
      riyadhText(v.at),
      (VISIT_STATE as Record<string, string>)[v.state] ?? v.state,
      r ? `${r.no}. ${r.action}` : "—",
      r ? (REC_STATE[r.state] ?? r.state) : "—",
      r?.reply ?? "—",
      r
        ? r.remedial_title
          ? `${tl("خطة علاجية:")} ${r.remedial_title}`
          : (r.verification ?? "—")
        : "—",
    ]),
  );
  const headers = [
    tl("المدرسة"),
    tl("المعلم"),
    tl("المشرف"),
    tl("الموعد"),
    tl("حالة الزيارة"),
    tl("التوصية"),
    tl("حالة التوصية"),
    tl("رد المعلم"),
    tl("الإغلاق أو الربط"),
  ];
  const meta = {
    title: tl("التقرير الأسبوعي للإشراف"),
    school: schoolName,
    filters: [
      `${tl("أسبوع يبدأ")} ${from}`,
      school ? (schoolName ?? "") : tl("كل المدارس المتاحة"),
    ],
  };
  const recs = scoped.flatMap((v) => v.recommendations);
  const perSchool = Array.from(new Map(all.map((v) => [v.school_id, v.school])).entries())
    .map(([id, name]) => ({
      name,
      visits: all.filter((v) => v.school_id === id).length,
      recs: all.filter((v) => v.school_id === id).reduce((n, v) => n + v.recommendations.length, 0),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          {tl("أسبوع يبدأ")}
          <Input
            type="date"
            aria-label={tl("أسبوع يبدأ")}
            value={from}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
        </label>
        {!!schools?.length && (
          <label className="text-sm">
            {tl("المدرسة")}
            <select
              className={selectCls("mt-1 block")}
              aria-label={tl("تصفية المدرسة في التقرير الأسبوعي")}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            >
              <option value="">{tl("كل المدارس المتاحة")}</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button
          variant="outline"
          disabled={!rows.length}
          onClick={() => exportXlsx(meta, headers, rows)}
        >
          <Download />
          Excel
        </Button>
        <Button
          variant="outline"
          disabled={!rows.length}
          onClick={() => void exportPdf(meta, headers, rows)}
        >
          <FileText />
          PDF
        </Button>
        <Button
          variant="outline"
          disabled={!rows.length}
          onClick={() => printReport(meta, headers, rows)}
        >
          <Printer />
          {tl("طباعة")}
        </Button>
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !scoped.length ? (
        <EmptyState title={tl("لا توجد زيارات في هذا الأسبوع")} />
      ) : (
        <>
          <p className="text-sm font-bold" data-testid="weekly-scope">
            {school ? (schoolName ?? "") : `${tl("تقرير مجمّع")} · ${tl("كل المدارس المتاحة")}`}
          </p>
          <div className="flex flex-wrap gap-4 text-sm" data-testid="weekly-totals">
            <span>
              {tl("الزيارات:")} {scoped.length}
            </span>
            <span>
              {tl("التوصيات:")} {recs.length}
            </span>
            <span>
              {tl("مغلقة:")} {recs.filter((r) => r.state === "completed").length}
            </span>
            <span>
              {tl("محالة لخطة علاجية:")} {recs.filter((r) => r.state === "referred").length}
            </span>
            <span>
              {tl("مفتوحة:")}{" "}
              {recs.filter((r) => r.state !== "completed" && r.state !== "referred").length}
            </span>
          </div>
          {!school && perSchool.length > 1 && (
            <div
              className="flex flex-wrap gap-4 text-sm text-muted-foreground"
              data-testid="weekly-per-school"
            >
              {perSchool.map((s) => (
                <span key={s.name}>
                  {s.name}: {tl("زيارات")} {s.visits} · {tl("توصيات")} {s.recs}
                </span>
              ))}
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  {headers.map((h) => (
                    <th key={h} className="p-2 text-start">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t">
                    {r.map((c, j) => (
                      <td key={j} className="p-2 align-top">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
