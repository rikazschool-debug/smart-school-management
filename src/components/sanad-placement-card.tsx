import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "./ui/button";
import { executeSanadPlacement } from "@/lib/sanad.functions";
import type { SanadPlacementPreview } from "@/lib/sanad-contract";

export function SanadPlacementCard({ preview }: { preview: SanadPlacementPreview }) {
  const execute = useServerFn(executeSanadPlacement);
  const qc = useQueryClient();
  const [result, setResult] = useState<{
    status: string;
    message: string;
    replayed?: boolean;
  } | null>(null);
  const mutation = useMutation({
    mutationFn: () => execute({ data: { actionId: preview.actionId } }),
    onSuccess: (value) => {
      setResult(value);
      if (value.status === "succeeded") void qc.invalidateQueries();
    },
    onError: () =>
      setResult({
        status: "unknown",
        message: "نتيجة التنفيذ غير معروفة؛ أعد التحقق من المعاينة نفسها ولا تبدأ عملية أخرى.",
      }),
  });
  return (
    <section
      aria-label="معاينة التسكين"
      className="w-full space-y-3 rounded-xl border bg-card p-4 text-sm"
    >
      <h3 className="font-bold">
        {result?.status === "succeeded" ? "نتيجة التسكين" : "معاينة التسكين — لم يُنفذ بعد"}
      </h3>
      <dl className="space-y-2">
        <div>
          <dt className="text-muted-foreground">الطالب</dt>
          <dd>
            {preview.studentName} · <bdi>{preview.studentNumber}</bdi>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">المدرسة</dt>
          <dd>{preview.schoolName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">الشعبة الحالية</dt>
          <dd>{preview.previousSection}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">الشعبة المطلوبة</dt>
          <dd>{preview.sectionName}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        لطالب اصطناعي في اختبار معزول فقط. تُراجع الصلاحية والسعة والعام والتسكين الحالي عند
        التأكيد.
      </p>
      {result?.status !== "succeeded" && (
        <Button className="w-full" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending
            ? "جارٍ التحقق والتنفيذ…"
            : result
              ? "إعادة التحقق من العملية نفسها"
              : "تأكيد وتنفيذ التسكين التجريبي"}
        </Button>
      )}
      {result && (
        <p role="status" className="text-sm">
          {result.message}
          {result.replayed && " تم استرجاع النتيجة دون تكرار."}
        </p>
      )}
    </section>
  );
}
