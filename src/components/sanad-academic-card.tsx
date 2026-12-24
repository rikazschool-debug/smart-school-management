import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "./ui/button";
import { executeSanadAcademic } from "@/lib/sanad.functions";
import type { SanadAcademicPreview } from "@/lib/sanad-contract";

export function SanadAcademicCard({ preview }: { preview: SanadAcademicPreview }) {
  const execute = useServerFn(executeSanadAcademic);
  const qc = useQueryClient();
  const [result, setResult] = useState<{
    status: string;
    message: string;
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
        message: "تعذر التحقق من النتيجة. لا تبدأ عملية أخرى؛ أعد التحقق من المعاينة نفسها.",
      }),
  });
  const done = result?.status === "succeeded";
  return (
    <section
      aria-label="معاينة التغيير الأكاديمي"
      className="w-full space-y-3 rounded-xl border bg-card p-4 text-sm"
    >
      <h3 className="font-bold">
        {done ? "نتيجة التنفيذ" : "معاينة — لم يُنفذ بعد"} · {preview.title}
      </h3>
      <dl className="space-y-2 border-y py-3">
        {preview.fields.map((field, i) => (
          <div key={`${field.label}-${i}`}>
            <dt className="text-xs text-muted-foreground">{field.label}</dt>
            <dd className="break-words font-medium">{field.value}</dd>
          </div>
        ))}
      </dl>
      {!done && preview.executable && (
        <Button className="w-full" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending
            ? "جارٍ التحقق والتنفيذ…"
            : result
              ? "إعادة التحقق من العملية نفسها"
              : "تأكيد وتنفيذ التغيير التجريبي"}
        </Button>
      )}
      {result && (
        <p role="status" className={done ? "text-primary" : "text-destructive"}>
          {result.message}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        الاختبار المعزول فقط. يعاد فحص الصلاحية والسجلات عند التأكيد؛ لا تُرسل مستندات إلى وافق.
      </p>
    </section>
  );
}
