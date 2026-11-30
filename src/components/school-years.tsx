import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarCheck } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { ask } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { formatAcademicYear } from "@/lib/academic-year";

export const YEAR_STATUS: Record<string, string> = { preparing: "قيد التجهيز", current: "معتمد وحالي", closed: "مغلق" };
const TONE: Record<string, string> = { preparing: "bg-warning/15 text-warning-foreground", current: "bg-success/15 text-success", closed: "bg-muted text-muted-foreground" };

export function YearBadge({ status }: { status: string }) {
  return <span className={"rounded-full px-2 py-0.5 text-xs " + (TONE[status] ?? "bg-muted")}>{YEAR_STATUS[status] ?? status}</span>;
}

export function useSchoolYears(school: string | null | undefined) {
  return useQuery({
    queryKey: ["school-years", school], enabled: !!school,
    queryFn: async () => { const { data, error } = await db.from("academic_years").select("id,name,start_date,end_date,status,is_current,approved_at").eq("school_id", school as string).eq("available", true).order("start_date", { ascending: false }); if (error) throw error; return data as Row[]; },
  });
}

/** Year shown on a school's pages: the one in `value`, otherwise the school's approved current year. */
export function YearPicker({ school, value, onChange }: { school: string; value: string | undefined; onChange: (id: string) => void }) {
  const q = useSchoolYears(school);
  const rows = q.data ?? [];
  const cur = rows.find((y) => y["is_current"]) ?? rows[0];
  const v = value && rows.some((y) => y["id"] === value) ? value : String(cur?.["id"] ?? "");
  const sel = rows.find((y) => y["id"] === v);
  if (q.isLoading || !rows.length) return null;
  return <div className="flex flex-wrap items-center gap-2">
    <label htmlFor="view-year" className="text-sm font-semibold">العام الدراسي</label>
    <select id="view-year" className={selectCls("min-w-[11rem]")} value={v} onChange={(e) => onChange(e.target.value)}>
      {rows.map((y) => <option key={y["id"]} value={y["id"]}>{formatAcademicYear(y["name"])} — {YEAR_STATUS[y["status"]] ?? ""}</option>)}
    </select>
    {sel && <YearBadge status={sel["status"]} />}
  </div>;
}

/** The school's current approved year and the one being prepared, with dates and status (read-only). */
export function SchoolYearsStatus({ school, open }: { school: string; open?: string }) {
  const q = useSchoolYears(school);
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  const rows = (q.data ?? []).filter((y) => y["status"] !== "closed");
  const openId = open ?? String((q.data ?? []).find((y) => y["is_current"])?.["id"] ?? "");
  return <section className="space-y-3 rounded-2xl border bg-card p-4">
    <div><h2 className="flex items-center gap-2 font-bold"><CalendarCheck className="size-5 text-primary" />أعوام المدرسة</h2>
      <p className="text-sm text-muted-foreground">يُنشأ العام مرة واحدة من «إدارة الأعوام الدراسية»، وتعتمده كل مدرسة عند جاهزيتها.</p></div>
    {!rows.length ? <p className="text-sm text-muted-foreground">لا يوجد عام حالي أو قيد التجهيز.</p> :
      <ul className="grid gap-3 md:grid-cols-2">{rows.map((y) => <li key={y["id"]} className={"rounded-xl border p-3 " + (y["id"] === openId ? "border-primary ring-1 ring-primary/40" : "")}>
        <div className="flex flex-wrap items-center gap-2 font-semibold">{formatAcademicYear(y["name"])} <YearBadge status={y["status"]} />{y["id"] === openId && <span className="text-xs text-primary">المفتوح في الشاشة</span>}</div>
        <div className="text-xs text-muted-foreground">{y["start_date"]} ← {y["end_date"]}</div></li>)}</ul>}
  </section>;
}

/** Owner: each school's status for every group year, and the separate «اعتماد كعام حالي» action. */
export function SchoolYearApprovals({ org }: { org: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["org-school-years", org],
    queryFn: async () => { const { data, error } = await db.from("schools").select("id,name,kind,academic_years(id,name,start_date,end_date,status,is_current,available)").eq("org_id", org).order("name"); if (error) throw error; return data as Row[]; },
  });
  const approve = async (s: Row, y: Row) => {
    if (!(await ask(`اعتماد ${formatAcademicYear(y["name"])} عامًا حاليًا لـ «${s["name"]}» وحدها؟ يُغلق عامها الحالي السابق، وتبقى بياناته متاحة للاطلاع والطباعة والتصدير.`, { ok: "اعتماد العام" }))) return;
    const { error } = await db.rpc("school_year_approve" as never, { _school: s["id"], _year: y["id"] } as never);
    if (error) return void toast.error(arabicError(error));
    toast.success("اعتُمد العام الحالي للمدرسة"); void qc.invalidateQueries();
  };
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  const schools = (q.data ?? []).filter((s) => s["kind"] !== "branch");
  return <section className="space-y-3 rounded-2xl border bg-card p-4">
    <div><h2 className="font-bold">حالة العام في كل مدرسة</h2><p className="text-sm text-muted-foreground">تجهيز العام الجديد لا يوقف العمل في العام الحالي. الاعتماد يجعل العام حاليًا للمدرسة المختارة وحدها.</p></div>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-start text-muted-foreground"><th className="p-2 text-start">المدرسة</th><th className="p-2 text-start">الأعوام</th></tr></thead>
      <tbody>{schools.map((s) => { const ys = ((s["academic_years"] ?? []) as Row[]).filter((y) => y["available"]).sort((a, b) => String(b["start_date"]).localeCompare(String(a["start_date"])));
        return <tr key={s["id"]} className="border-b align-top"><td className="p-2 font-semibold">{s["name"]}</td><td className="p-2"><div className="flex flex-wrap gap-2">{ys.length ? ys.map((y) => <span key={y["id"]} className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1">
          {formatAcademicYear(y["name"])} <YearBadge status={y["status"]} />
          {y["status"] === "preparing" && <Button size="sm" variant="outline" className="h-7" onClick={() => void approve(s, y)}>اعتماد كعام حالي</Button>}</span>) : <span className="text-muted-foreground">لا توجد أعوام</span>}</div></td></tr>; })}</tbody></table></div>
  </section>;
}
