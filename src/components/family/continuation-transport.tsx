import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bus, Check } from "lucide-react";
import { toast } from "sonner";
import type { Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { CR_KEY, crRpc, stamp, TRANSPORT } from "@/lib/continuation";
import { ask } from "@/components/confirm";
export function ContinuationTransport({ orgId }: { orgId?: string }) {
  const { active } = useSession(); const org = orgId || active?.orgId;
  const q = useQuery({ queryKey: [...CR_KEY, "transport", org], enabled: !!org, queryFn: () => crRpc<Row[]>("cr_transport_list", { _org: org }), retry: false });
  if (q.isLoading) return <LoadingState />; if (q.error) return <ErrorState message={arabicError(q.error)} />;
  return <section className="space-y-4"><h2 className="flex items-center gap-2 text-lg font-bold"><Bus className="size-5" />رغبات المواصلات للعام الجديد</h2>{!q.data?.length ? <p className="py-8 text-center text-muted-foreground">لا توجد رغبات مواصلات في نطاقك</p> : <div className="grid gap-4 lg:grid-cols-2">{q.data.map((r) => <TransportIntent key={`${r["id"]}:${r["rev"]}`} row={r} />)}</div>}</section>;
}
function TransportIntent({ row }: { row: Row }) {
  const [bus, setBus] = useState(""); const [term, setTerm] = useState("1"); const [busy, setBusy] = useState(false); const qc = useQueryClient();
  const confirm = async () => {
    if (!(await ask("تأكيد الاشتراك وحجز المقعد وإنشاء رسوم الفصل من المسار المعتمد؟"))) return;
    setBusy(true);
    try { await crRpc("cr_transport_confirm", { _response: row["id"], _rev: row["rev"], _bus: bus, _term: Number(term) }); toast.success("تأكد الاشتراك من السجل المعتمد"); await qc.invalidateQueries(); }
    catch (e) { toast.error(arabicError(e)); } finally { setBusy(false); }
  };
  return <article className="space-y-3 rounded-lg border bg-card p-4"><h3 className="font-bold">{row["student"]}</h3><p className="text-sm text-muted-foreground">{row["school"]} · {row["year"]}</p><p className="text-sm font-semibold">{TRANSPORT[String(row["transport_type"])]} · {row["transport_state"] === "confirmed" ? "اشتراك مؤكد" : row["transport_state"] === "reconfirm" ? "بانتظار إعادة تأكيد ولي الأمر" : "رغبة اشتراك — بانتظار التأكيد"}</p><dl className="grid grid-cols-2 gap-2 text-sm"><div><dt className="text-muted-foreground">نقطة الذهاب</dt><dd>{row["outbound_point"] || "غير مسكّن"}</dd></div><div><dt className="text-muted-foreground">نقطة العودة</dt><dd>{row["return_point"] || "غير مسكّن"}</dd></div></dl><p className="text-xs text-muted-foreground">آخر رد: {stamp(row["updated_at"])}</p>
    {row["can_confirm"] && <div className="flex flex-wrap items-center gap-2 border-t pt-3"><select aria-label={`باص ${row["student"]}`} className={selectCls("flex-1")} value={bus} onChange={(e) => setBus(e.target.value)}><option value="">اختر الباص والمسار</option>{((row["buses"] ?? []) as Row[]).map((b) => <option key={b["id"]} value={b["id"]}>{b["code"]} · السعة {b["capacity"]}</option>)}</select><select aria-label={`فصل ${row["student"]}`} className={selectCls("sm:w-auto")} value={term} onChange={(e) => setTerm(e.target.value)}><option value="1">الفصل الأول</option><option value="2">الفصل الثاني</option></select><Button disabled={busy || !bus || row["transport_state"] === "reconfirm"} onClick={() => void confirm()}><Check className="size-4" />تأكيد الاشتراك</Button>{!row["buses"]?.length && <p className="w-full text-xs text-warning-foreground">لم تُجهّز الباصات والمسارات بعد</p>}</div>}
  </article>;
}