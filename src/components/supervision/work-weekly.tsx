import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, Printer } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { tl } from "@/i18n";
import { riyadhText } from "./model";
import { REC_STATE, VISIT_STATE, weekStart } from "./work-model";

type WeekRec = { no: number; action: string; due: string; state: string; reply: string | null; verification: string | null; remedial_title: string | null };
type WeekVisit = { id: string; school: string; teacher: string | null; author: string; at: string; state: string; kind: string; recommendations: WeekRec[] };

/** Weekly supervisor report: executed/scheduled visits in the caller's work scope for one week, with each recommendation's outcome. */
export function WeeklyReport({ org, today }: { org: string; today: string }) {
  const [from, setFrom] = useState(weekStart(today));
  const q = useQuery({ queryKey: ["sv3-weekly", org, from], retry: false, queryFn: async () => { const r = await db.rpc("sv3_weekly_report", { _org: org, _from: from }); if (r.error) throw r.error; return r.data as unknown as WeekVisit[]; } });
  const rows = (q.data ?? []).flatMap((v) => (v.recommendations.length ? v.recommendations : [null]).map((r) => [v.school, v.teacher ?? "—", v.author, riyadhText(v.at), (VISIT_STATE as Record<string, string>)[v.state] ?? v.state, r ? `${r.no}. ${r.action}` : "—", r ? REC_STATE[r.state] ?? r.state : "—", r?.reply ?? "—", r ? (r.remedial_title ? `${tl("خطة علاجية:")} ${r.remedial_title}` : r.verification ?? "—") : "—"]));
  const headers = [tl("المدرسة"), tl("المعلم"), tl("المشرف"), tl("الموعد"), tl("حالة الزيارة"), tl("التوصية"), tl("حالة التوصية"), tl("رد المعلم"), tl("الإغلاق أو الربط")];
  const meta = { title: tl("التقرير الأسبوعي للإشراف"), filters: [`${tl("أسبوع يبدأ")} ${from}`] };
  const recs = (q.data ?? []).flatMap((v) => v.recommendations);
  return <section className="space-y-3">
    <div className="flex flex-wrap items-end gap-2"><label className="text-sm">{tl("أسبوع يبدأ")}<Input type="date" aria-label={tl("أسبوع يبدأ")} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
      <Button variant="outline" disabled={!rows.length} onClick={() => exportXlsx(meta, headers, rows)}><Download />Excel</Button>
      <Button variant="outline" disabled={!rows.length} onClick={() => void exportPdf(meta, headers, rows)}><FileText />PDF</Button>
      <Button variant="outline" disabled={!rows.length} onClick={() => printReport(meta, headers, rows)}><Printer />{tl("طباعة")}</Button></div>
    {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title={tl("لا توجد زيارات في هذا الأسبوع")} /> : <>
      <div className="flex flex-wrap gap-4 text-sm" data-testid="weekly-totals"><span>{tl("الزيارات:")} {q.data.length}</span><span>{tl("التوصيات:")} {recs.length}</span><span>{tl("مغلقة:")} {recs.filter((r) => r.state === "completed").length}</span><span>{tl("محالة لخطة علاجية:")} {recs.filter((r) => r.state === "referred").length}</span><span>{tl("مفتوحة:")} {recs.filter((r) => r.state !== "completed" && r.state !== "referred").length}</span></div>
      <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-muted"><tr>{headers.map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className="p-2 align-top">{c}</td>)}</tr>)}</tbody></table></div></>}
  </section>;
}
