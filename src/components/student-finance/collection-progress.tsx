import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { readCollectionWafeqProgress } from "@/lib/wafeq-collection-progress.functions";
const TONE: Record<string, string> = {
  done: "bg-primary/10 text-primary",
  waiting: "bg-muted text-muted-foreground",
  unknown: "bg-amber-100 text-amber-900",
  blocked: "bg-destructive/10 text-destructive",
};
const WORD: Record<string, string> = {
  done: "تم",
  waiting: "لم يتم بعد",
  unknown: "غير محسوم",
  blocked: "متوقف",
};
/** Three separate facts per recorded payment; read on demand, never a send. */
export function CollectionProgress({
  studentId,
  collectionId,
}: {
  studentId: string;
  collectionId: string;
}) {
  const [opened, setOpened] = useState(false);
  const read = useServerFn(readCollectionWafeqProgress);
  const q = useQuery({
    queryKey: ["wafeq", "collection-progress-v2", studentId, collectionId],
    queryFn: () => read({ data: { studentId, collectionId } }),
    retry: false,
    enabled: opened,
    staleTime: 60_000,
  });
  if (!opened)
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpened(true)}>
        عرض حالة الربط بوافق
      </Button>
    );
  if (q.isPending) return <p className="text-xs text-muted-foreground">جارٍ قراءة حالة وافق…</p>;
  if (q.error)
    return (
      <p role="alert" className="text-xs text-destructive">
        تعذرت قراءة حالة وافق؛ لا تُعد تسجيل السداد.
      </p>
    );
  if (!q.data)
    return <p className="text-xs text-muted-foreground">لا توجد متابعة ربط بوافق لهذا السداد.</p>;
  const d = q.data;
  const chip = (label: string, state: string, note: string) => (
    <li className="flex flex-wrap items-center gap-1.5">
      <span className={`rounded-md px-2 py-0.5 text-xs ${TONE[state]}`}>
        {label}: {WORD[state]}
      </span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </li>
  );
  return (
    <ul className="space-y-1" aria-label="حالة السداد بين ركاز ووافق">
      {chip("سُجّل في ركاز", d.reversed ? "blocked" : "done", d.reversed ? "السداد ملغى" : "")}
      {chip("اعتمدت الفاتورة في وافق", d.invoice, d.invoiceNote)}
      {chip("تأكد السداد في وافق", d.payment, d.paymentNote)}
      {d.missingObligations.length > 0 && (
        <li className="text-xs">
          المرجع المطلوب: <bdi dir="ltr">{d.missingObligations.join("، ")}</bdi>
        </li>
      )}
    </ul>
  );
}
