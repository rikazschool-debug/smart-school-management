import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getWafeqPhase2Readiness } from "@/lib/wafeq-phase2.functions";
import { p2Row, type P2Row } from "@/lib/wafeq-phase2";
import { ErrorState, LoadingState } from "@/components/states";

export function WafeqMatchingReadinessValues({ data }: { data: P2Row }) {
  const metrics = [
    ["مستوفون لشروط بيانات المطابقة", data["ready"]],
    ["بيانات اختبار ناقصة", data["incompleteTestRecords"]],
    ["روابط نشطة", data["linked"]],
    ["روابط موثقة للمنشأة الحالية", data["documented"]],
    ["روابط غير موثقة للمنشأة الحالية", data["undocumented"]],
    ["تعارضات بيانات المطابقة", data["conflicts"]],
  ];
  return (
    <section aria-label="جاهزية مطابقة الطلاب" className="space-y-3">
      <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border bg-muted/30 p-3">
            <dt className="text-xs text-muted-foreground">{String(label)}</dt>
            <dd className="mt-1 text-xl font-bold">
              {value == null ? "غير متحقق" : String(value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        توثيق الرابط لا يعني اكتمال بيانات الطالب؛ بيانات الاختبار الناقصة ليست جاهزة للمطابقة
        المحاسبية، حتى مع وجود عميل أو رابط موثق. هذه المؤشرات تقرأ السجلات المحفوظة، ولا تنفذ
        مطابقة جديدة أو قراءة حية من وافق أو تعديلًا للطلاب والروابط.
      </p>
      <p className="text-xs text-muted-foreground">
        إجمالي الطلاب: {String(data["total"] ?? "غير متحقق")} · بلا رقم C-Smart:{" "}
        {String(data["missingNumber"] ?? "غير متحقق")}
        {" · "}العنوان الاختياري غير محفوظ: {String(data["missingAddress"] ?? "غير متحقق")}
      </p>
    </section>
  );
}

/** Owner-only aggregate read; shares the existing phase-two query cache. */
export function WafeqMatchingReadiness({
  orgId,
  connectionId,
}: {
  orgId: string;
  connectionId: string;
}) {
  const read = useServerFn(getWafeqPhase2Readiness);
  const query = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "phase2-readiness"],
    queryFn: async () => p2Row(await read({ data: { orgId, connectionId } })),
    retry: false,
  });
  if (query.isPending) return <LoadingState rows={1} />;
  if (query.isError)
    return <ErrorState message="تعذر قراءة جاهزية مطابقة الطلاب؛ لا تُعتبر الأعداد صفرًا" />;
  return <WafeqMatchingReadinessValues data={query.data} />;
}
