import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowUpCircle } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { LoadingState, ErrorState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { formatAcademicYear } from "@/lib/academic-year";
import { useSchoolYears, YEAR_STATUS } from "@/components/school-years";

const ACT: Record<string, string> = { promote: "ترقية", repeat: "بقاء في نفس الصف", graduate: "تخرج", exclude: "استبعاد من الدفعة" };
type Pick = { action: string; section: string };

/** «استيراد وترقية الطلاب»: preview from a source year, one decision per student, applied only by promo_apply. */
export function PromotionButton({ schoolId }: { schoolId: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="outline" onClick={() => setOpen(true)}><ArrowUpCircle className="size-4" />استيراد وترقية الطلاب</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[92vh] w-[96vw] max-w-6xl overflow-y-auto sm:max-w-6xl">
      <DialogHeader><DialogTitle>استيراد وترقية الطلاب</DialogTitle></DialogHeader>
      {open && <Promotion schoolId={schoolId} onDone={() => setOpen(false)} />}
    </DialogContent></Dialog>
  </>;
}

function Promotion({ schoolId, onDone }: { schoolId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const years = useSchoolYears(schoolId);
  const ys = years.data ?? [];
  const [to, setTo] = useState(""); const [from, setFrom] = useState("");
  const toY = to || String(ys.find((y) => y["status"] === "preparing")?.["id"] ?? "");
  const fromY = from || String(ys.find((y) => y["is_current"] && y["id"] !== toY)?.["id"] ?? ys.find((y) => y["id"] !== toY)?.["id"] ?? "");
  const pv = useQuery({ queryKey: ["promo-preview", schoolId, fromY, toY], enabled: !!fromY && !!toY && fromY !== toY, queryFn: async () => { const { data, error } = await db.rpc("promo_preview" as never, { _school: schoolId, _from_year: fromY, _to_year: toY } as never); if (error) throw error; return data as unknown as Row[]; } });
  const secs = useQuery({ queryKey: ["promo-sections", toY], enabled: !!toY, queryFn: async () => { const { data, error } = await db.from("sections").select("id,name,grade_id,capacity,enrollments(count)").eq("year_id", toY).eq("enrollments.status", "active").order("name"); if (error) throw error; return data as Row[]; } });
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [busy, setBusy] = useState(false);
  const rows = pv.data ?? [];
  const target = (r: Row, a: string) => a === "repeat" ? r["grade_id"] : a === "promote" ? r["next_grade_id"] : null;
  const pick = (r: Row): Pick => picks[r["student"]] ?? { action: r["next_grade_id"] ? "promote" : "graduate", section: "" };
  const secFor = (g: unknown) => (secs.data ?? []).filter((s) => s["grade_id"] === g);
  const pending = rows.filter((r) => !r["done"]);
  const missing = useMemo(() => pending.filter((r) => { const p = pick(r); return (p.action === "promote" || p.action === "repeat") && !target(r, p.action); }).length, [pending, picks]); // eslint-disable-line react-hooks/exhaustive-deps
  const apply = async () => {
    setBusy(true);
    const items = pending.map((r) => { const p = pick(r); return { student: r["student"], action: p.action, section: p.section || null }; });
    const { data, error } = await db.rpc("promo_apply" as never, { _school: schoolId, _from_year: fromY, _to_year: toY, _items: items } as never);
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    const d = data as unknown as { done: number; skipped: Row[] };
    toast.success(`اعتُمدت الدفعة: ${d.done} طالب${d.skipped.length ? ` — استُبعد ${d.skipped.length} (منسحب أو معالج سابقًا)` : ""}`);
    void qc.invalidateQueries(); onDone();
  };
  if (years.isLoading) return <LoadingState />;
  const yOpt = (y: Row) => <option key={y["id"]} value={y["id"]}>{formatAcademicYear(y["name"])} — {YEAR_STATUS[y["status"]]}</option>;
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5"><label htmlFor="pr-from" className="text-sm font-semibold">العام المصدر</label><select id="pr-from" className={selectCls("w-full")} value={fromY} onChange={(e) => { setFrom(e.target.value); setPicks({}); }}>{ys.filter((y) => y["id"] !== toY).map(yOpt)}</select></div>
      <div className="space-y-1.5"><label htmlFor="pr-to" className="text-sm font-semibold">العام الجديد</label><select id="pr-to" className={selectCls("w-full")} value={toY} onChange={(e) => { setTo(e.target.value); setPicks({}); }}>{ys.filter((y) => y["status"] !== "closed").map(yOpt)}</select></div>
    </div>
    {!toY || !fromY || toY === fromY ? <p className="text-sm text-muted-foreground">يلزم عام جديد مُهيّأ (قيد التجهيز) وعام مصدر مختلف.</p> :
     pv.isLoading ? <LoadingState /> : pv.error ? <ErrorState message={arabicError(pv.error)} onRetry={() => void pv.refetch()} /> : !rows.length ? <p className="text-sm text-muted-foreground">لا يوجد طلاب في العام المصدر.</p> :
     <div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm"><thead className="bg-muted/50"><tr>{["الطالب", "الصف والشعبة السابقان", "الصف المقترح", "الإجراء", "الشعبة في العام الجديد"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => { const p = pick(r); const g = target(r, p.action); const done = r["done"] as string | null;
        return <tr key={r["student"]} className="border-t align-top">
          <td className="p-2"><div className="font-semibold">{r["name"]}</div><div className="text-xs text-muted-foreground" dir="ltr">{r["national_id"] ?? ""}</div></td>
          <td className="p-2">{r["grade"]} / {r["section"]}</td>
          <td className="p-2">{r["next_grade"] ?? <span className="text-destructive">الصف التالي غير متاح في المدرسة</span>}</td>
          <td className="p-2">{done ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs">معتمد: {ACT[done]}</span> :
            <select aria-label={`إجراء ${r["name"]}`} className={selectCls("min-w-[10rem]")} value={p.action} onChange={(e) => setPicks({ ...picks, [r["student"]]: { action: e.target.value, section: "" } })}>
              {Object.entries(ACT).filter(([k]) => (k !== "promote" || r["next_grade_id"]) && (k !== "repeat" || r["repeat_offered"] !== false)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</td>
          <td className="p-2">{done ? (r["done_section"] ?? (done === "promote" || done === "repeat" ? <PlaceLater row={r} secs={secFor(r["done_grade_id"])} /> : "—")) : g ? <select aria-label={`شعبة ${r["name"]}`} className={selectCls("min-w-[10rem]")} value={p.section} onChange={(e) => setPicks({ ...picks, [r["student"]]: { ...p, section: e.target.value } })}>
              <option value="">بدون شعبة (غير مسكّن)</option>{secFor(g).map((s) => { const n = Number(s["enrollments"]?.[0]?.count ?? 0); return <option key={s["id"]} value={s["id"]} disabled={n >= Number(s["capacity"])}>{s["name"]} ({n}/{s["capacity"]})</option>; })}</select> : "—"}
            {g && !secFor(g).length && !done && <div className="text-xs text-destructive">لا توجد شعبة لهذا الصف في العام الجديد</div>}</td>
        </tr>; })}</tbody></table></div>}
    <p className="text-xs text-muted-foreground">يُنشأ قيد العام الجديد على ملف الطالب نفسه بروابط أولياء الأمور وحسابات الدخول نفسها. يستمر الطالب في شعبة العام الحالي حتى يُعتمد العام الجديد لل��درسة، وعندها فقط ينتهي قيده السابق ويبقى ضمن عامه. يمكن الاعتماد دون شعبة ثم التسكين لاحقًا. يُعاد التحقق من الانسحاب عند الاعتماد، ولا يتكرر القيد عند إعادة التنفيذ. النقل إلى مدرسة أخرى يتم بإجراء القبول أو النقل.</p>
    <Button disabled={busy || !pending.length || missing > 0} onClick={() => void apply()}>{busy ? "جارٍ الاعتماد…" : missing ? `الصف غير متاح لـ ${missing} طالب` : `اعتماد الدفعة (${pending.length})`}</Button>
  </div>;
}

/** Promoted without a section: place later in a new-year section of the target grade (promo_place re-checks grade, year and capacity). */
function PlaceLater({ row, secs }: { row: Row; secs: Row[] }) {
  const qc = useQueryClient();
  const place = async (id: string) => {
    if (!id) return;
    const { error } = await db.rpc("promo_place" as never, { _item: row["done_item"], _section: id } as never);
    if (error) return void toast.error(arabicError(error));
    toast.success("سُكّن الطالب في العام الجديد"); void qc.invalidateQueries();
  };
  return <div className="space-y-1"><span className="rounded-full bg-muted px-2 py-0.5 text-xs">غير مسكّن</span>
    <select aria-label={`تسكين ${row["name"]}`} className={selectCls("min-w-[10rem]")} defaultValue="" onChange={(e) => void place(e.target.value)}>
      <option value="">تسكين في شعبة…</option>{secs.map((s) => { const n = Number(s["enrollments"]?.[0]?.count ?? 0); return <option key={s["id"]} value={s["id"]} disabled={n >= Number(s["capacity"])}>{s["name"]} ({n}/{s["capacity"]})</option>; })}</select></div>;
}
