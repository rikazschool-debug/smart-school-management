import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { ask } from "@/components/confirm";
import {
  beginGatewayVerification,
  verifyGatewayVerification,
  gatewayVerificationStatus,
  paymentRuntimeStatus,
} from "@/lib/payment-gateway.functions";
import type { GatewayConfig } from "@/lib/payment-gateway";

export function LiveGatewayVerification({
  orgId,
  gatewayId,
  config,
  disabled,
  connected,
  run,
  result,
}: {
  orgId: string;
  gatewayId: string;
  config: GatewayConfig;
  disabled: boolean;
  connected: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  result: (message: string) => void;
}) {
  const begin = useServerFn(beginGatewayVerification),
    verify = useServerFn(verifyGatewayVerification),
    status = useServerFn(gatewayVerificationStatus),
    runtime = useServerFn(paymentRuntimeStatus),
    qc = useQueryClient();
  const q = useQuery({
    queryKey: ["gateway-verification", orgId, gatewayId],
    queryFn: () => status({ data: { orgId, gatewayId } }),
    enabled: !!gatewayId,
  });
  const setup = useQuery({
    queryKey: ["payment-runtime", orgId],
    queryFn: () => runtime({ data: { orgId } }),
  });
  const create = () =>
    run(async () => {
      if (
        !(await ask(
          "سيُنشأ طلب تحقق بقيمة ريال واحد لدى المزوّد، وقد تُخصم رسوم عند إتمامه في صفحة الدفع. لا يرتبط بطالب ولا ينشئ سند تحصيل في ركاز. هل تريد المتابعة؟",
        ))
      )
        return;
      const r = await begin({ data: { orgId, gatewayId } });
      await q.refetch();
      window.open(r.url, "_blank", "noopener,noreferrer");
      result("أكمل التحقق في صفحة المزوّد ثم اضغط تحقق من النتيجة؛ لا تُنشئ محاولة أخرى.");
    });
  const check = () =>
    run(async () => {
      if (!q.data) return;
      const r = await verify({
        data: { orgId, gatewayId, probeId: q.data.id },
      });
      result(
        r.status === "paid"
          ? "نجح التحقق الخادمي من المبلغ والعملة والمرجع ومعرّف العملية؛ يمكنك اختيار المدارس للتفعيل."
          : "لم يصل تأكيد موثّق بعد؛ لا تكرر العملية.",
      );
      await q.refetch();
      await qc.invalidateQueries({ queryKey: ["payment-gateways", orgId] });
    });
  return (
    <section className="space-y-3 border-y py-3">
      <p className="text-sm">
        حفظ الإعداد واختبار الاتصال لا يفعّلان التحصيل. اعتماد بوابة الإنتاج يحتاج عملية تحقق من
        المزوّد ثم اختيار المدارس صراحةً.
      </p>
      {setup.data && !setup.data.encryptionReady && (
        <p role="alert" className="text-destructive">
          مفتاح تشفير اعتمادات الدفع غير مهيّأ على الخادم؛ تعذّر الحفظ حتى إكمال تهيئة التشغيل.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={
            disabled ||
            !gatewayId ||
            !connected ||
            config.environment !== "production" ||
            config.verification === "unsupported" ||
            (!!q.data && q.data.status !== "verified")
          }
          onClick={() => void create()}
        >
          اختبار التحقق لدى المزوّد — ريال واحد
        </Button>
        {q.data && (
          <Button variant="outline" disabled={disabled} onClick={() => void check()}>
            تحقق من النتيجة
          </Button>
        )}
      </div>
      {q.data && (
        <p role="status" className="text-sm">
          آخر اختبار:{" "}
          {q.data.status === "verified"
            ? "متحقق منه"
            : q.data.status === "unknown"
              ? "نتيجة الإنشاء غير معروفة؛ راجع المزوّد ولا تكرر الإرسال"
              : "قيد التحقق"}
          . لا يُسجّل كتحصيل طالب.
        </p>
      )}
      {q.error && <p role="alert">تعذّر قراءة حالة اختبار التحقق؛ التفعيل متوقف.</p>}
    </section>
  );
}
