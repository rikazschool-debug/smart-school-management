import { WafeqSection as Card, WafeqActions } from "./wafeq-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getWafeqDocuments } from "@/lib/wafeq-documents.functions";
import {
  documentRow,
  documentRows,
  DOCUMENT_STATUS,
  type DocumentRow,
} from "@/lib/wafeq-documents";
import { WafeqDocumentDetails } from "./wafeq-documents";
import { arabicError } from "@/lib/session";

/** «مراجعة المستندات السابقة في وافق»: one final owner decision per existing Wafeq invoice/payment (wf_prior_decide), so it is never posted or recognized again. */
const DECISION: Record<string, string> = {
  opening_balance: "رصيد افتتاحي",
  already_recognized: "معترف به مسبقًا",
  excluded: "مستبعد",
};
const rpc = async (fn: string, args: Row) => {
  const { data, error } = await db.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown;
};

export function WafeqPriorReview({
  orgId,
  connectionId,
  owner,
}: {
  orgId: string;
  connectionId: string;
  owner: boolean;
}) {
  const getDocuments = useServerFn(getWafeqDocuments);
  const [view, setView] = useState<DocumentRow>();
  const readDetails = useMutation({
    mutationFn: async (r: Row) => {
      const docs = documentRows(
        documentRow(JSON.parse(await getDocuments({ data: { orgId, connectionId } })))["documents"],
      );
      const d = docs.find((d) => d["id"] === r["external_id"] && d["resource"] === r["resource"]);
      if (!d) throw new Error("المستند غير متاح ضمن النطاق المتحقق");
      return d;
    },
    onSuccess: setView,
    onError: (e) => toast.error(arabicError(e)),
  });
  const qc = useQueryClient();
  const key = ["wafeq", orgId, "prior"];
  const q = useQuery({
    queryKey: key,
    enabled: owner,
    queryFn: async () =>
      ((await rpc("wf_prior_list", { _org: orgId })) as Row[]).filter(
        (r) => r["connection_id"] === connectionId,
      ),
  });
  const m = useMutation({
    mutationFn: (a: Row) => rpc("wf_prior_decide", a),
    onSuccess: () => {
      toast.success("تم حفظ القرار");
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  if (!owner) return null;
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const decide = async (r: Row, d: string) => {
    const reason = await askText(
      `قرار «${DECISION[d]}» للمستند ${r["number"]} نهائي ولا يمكن تغييره. اكتب السبب:`,
    );
    if (reason)
      m.mutate({
        _org: orgId,
        _connection: connectionId,
        _resource: r["resource"],
        _external: r["external_id"],
        _decision: d,
        _reason: reason,
      });
  };
  const rows = q.data ?? [];
  return (
    <Card title="مراجعة المستندات السابقة في وافق">
      <p className="text-xs text-muted-foreground">
        مستندات موجودة في وافق ولا ترتبط بعملية إرسال مثبتة في ركاز؛ غياب العملية لا يثبت وقت
        الإنشاء أو المصدر. حدّد لكل مستند قرارًا واحدًا حتى لا يُعترف به أو يُرحَّل مرة أخرى.
      </p>
      {!rows.length ? (
        <p className="text-sm text-muted-foreground">لا توجد مستندات سابقة متزامنة.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground">
                <th className="p-2 text-start">المستند</th>
                <th className="p-2 text-start">التاريخ</th>
                <th className="p-2 text-start">المبلغ</th>
                <th className="p-2 text-start">الحالة في وافق</th>
                <th className="p-2 text-start">القرار</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r["resource"]}:${r["external_id"]}`} className="border-t">
                  <td className="p-2">
                    {r["number"]}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={readDetails.isPending}
                      onClick={() => readDetails.mutate(r)}
                    >
                      تفاصيل المستند السابق
                    </Button>
                    <div className="text-xs text-muted-foreground">
                      {r["resource"] === "invoices" ? "فاتورة" : "دفعة"}
                    </div>
                  </td>
                  <td className="p-2">{r["date"] ?? "—"}</td>
                  <td className="p-2">{r["total"] ?? "—"}</td>
                  <td className="p-2 text-xs">
                    {DOCUMENT_STATUS[String(r["status"])] ??
                      (r["resource"] === "payments" ? "دفعة مسجلة" : "غير متحقق")}
                  </td>
                  <td className="p-2">
                    {r["decision"] ? (
                      <span title={r["reason"]}>{DECISION[r["decision"]]}</span>
                    ) : (
                      <WafeqActions>
                        {Object.entries(DECISION).map(([k, l]) => (
                          <Button
                            key={k}
                            size="sm"
                            variant="outline"
                            disabled={m.isPending}
                            onClick={() => void decide(r, k)}
                          >
                            {l}
                          </Button>
                        ))}
                      </WafeqActions>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view && (
        <section className="rounded-xl border p-3">
          <Button variant="ghost" onClick={() => setView(undefined)}>
            إغلاق التفاصيل
          </Button>
          <WafeqDocumentDetails document={view} />
        </section>
      )}
    </Card>
  );
}
