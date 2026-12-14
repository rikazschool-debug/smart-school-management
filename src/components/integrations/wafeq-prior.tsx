import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";

/** «مراجعة المستندات السابقة في وافق»: one final owner decision per existing Wafeq invoice/payment (wf_prior_decide), so it is never posted or recognized again. */
const DECISION: Record<string, string> = { opening_balance: "رصيد افتتاحي", already_recognized: "معترف به مسبقًا", excluded: "مستبعد" };
const rpc = async (fn: string, args: Row) => { const { data, error } = await db.rpc(fn as never, args as never); if (error) throw error; return data as unknown; };

export function WafeqPriorReview({ orgId, connectionId, owner }: { orgId: string; connectionId: string; owner: boolean }) {
  const qc = useQueryClient(); const key = ["wafeq", orgId, "prior"];
  const q = useQuery({ queryKey: key, enabled: owner, queryFn: async () => ((await rpc("wf_prior_list", { _org: orgId })) as Row[]).filter((r) => r["connection_id"] === connectionId) });
  const m = useMutation({ mutationFn: (a: Row) => rpc("wf_prior_decide", a), onSuccess: () => { toast.success("تم حفظ القرار"); void qc.invalidateQueries({ queryKey: key }); }, onError: (e) => toast.error(arabicError(e)) });
  if (!owner) return null;
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const decide = async (r: Row, d: string) => { const reason = await askText(`قرار «${DECISION[d]}» للمستند ${r["number"]} نهائي ولا يمكن تغييره. اكتب السبب:`); if (reason) m.mutate({ _org: orgId, _connection: connectionId, _resource: r["resource"], _external: r["external_id"], _decision: d, _reason: reason }); };
  const rows = q.data ?? [];
  return <section aria-labelledby="wf-prior" className="space-y-2 rounded-2xl border bg-card p-4">
    <h3 id="wf-prior" className="font-bold">مراجعة المستندات السابقة في وافق</h3>
    <p className="text-xs text-muted-foreground">فواتير ومدفوعات موجودة في وافق قبل الربط. حدّد لكل مستند قرارًا واحدًا حتى لا يُعترف به أو يُرحَّل مرة أخرى.</p>
    {!rows.length ? <p className="text-sm text-muted-foreground">لا توجد مستندات سابقة متزامنة.</p> :
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-muted-foreground"><th className="p-2 text-start">المستند</th><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">المبلغ</th><th className="p-2 text-start">الحالة في وافق</th><th className="p-2 text-start">القرار</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={`${r["resource"]}:${r["external_id"]}`} className="border-t">
        <td className="p-2">{r["number"]}<div className="text-xs text-muted-foreground">{r["resource"] === "invoices" ? "فاتورة" : "دفعة"}</div></td>
        <td className="p-2">{r["date"] ?? "—"}</td><td className="p-2">{r["total"] ?? "—"}</td><td className="p-2 text-xs">{r["status"] ?? "—"}</td>
        <td className="p-2">{r["decision"] ? <span title={r["reason"]}>{DECISION[r["decision"]]}</span> :
          <div className="flex flex-wrap gap-1">{Object.entries(DECISION).map(([k, l]) => <Button key={k} size="sm" variant="outline" disabled={m.isPending} onClick={() => void decide(r, k)}>{l}</Button>)}</div>}</td>
      </tr>)}</tbody></table></div>}
  </section>;
}
