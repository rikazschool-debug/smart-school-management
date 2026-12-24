import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { db } from "@/components/crud-page";
import { verifyGuardianPayment } from "@/lib/payment-gateway.functions";
import { SF_KEY } from "@/lib/student-finance/labels";
import { money } from "./sf-i18n";
import { isConnectionTestClient } from "@/lib/connection-test-policy";

export function PaymentTest({ requestId }: { requestId: string }) {
  return isConnectionTestClient() ? (
    <TestPayment requestId={requestId} />
  ) : (
    <main dir="rtl" className="mx-auto max-w-xl space-y-5 py-10">
      <h1 className="text-2xl font-bold">الدفع التجريبي</h1>
      <p role="status">
        هذه الصفحة للمحاكاة في بيئة الاختبار فقط. للدفع الفعلي استخدم رابط بوابة الدفع في الحسابات
        المالية.
      </p>
    </main>
  );
}

function TestPayment({ requestId }: { requestId: string }) {
  const q = useQuery({
    queryKey: ["payment-request", requestId],
    queryFn: async () => {
      const r = await db.rpc("pg_request_get", { _request: requestId });
      if (r.error) throw new Error("غير مصرح بفتح طلب الدفع");
      return r.data as { id: string; amount: number; status: string };
    },
  });
  const fn = useServerFn(verifyGuardianPayment),
    qc = useQueryClient(),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState("");
  const act = async (simulation: "paid" | "failed" | "cancelled") => {
    setBusy(true);
    try {
      const r = await fn({ data: { requestId, simulation } });
      setResult(
        r.status === "paid"
          ? "سداد الاختبار متحقق منه — سند داخلي واحد"
          : r.status === "cancelled"
            ? "أُلغيت العملية دون تحصيل"
            : "فشلت العملية دون تحصيل",
      );
      await q.refetch();
      await qc.invalidateQueries({ queryKey: SF_KEY });
    } catch (e) {
      setResult(e instanceof Error ? e.message : "تعذّر التأكيد");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main dir="rtl" className="mx-auto max-w-xl space-y-5 py-10">
      <h1 className="text-2xl font-bold">ركاز — صفحة دفع محاكاة</h1>
      <p className="text-sm text-warning-foreground">اختبار فقط — لا يُخصم مبلغ فعلي</p>
      {q.error ? (
        <p role="alert">{q.error.message}</p>
      ) : q.data ? (
        <>
          <dl className="space-y-2 border-y py-4">
            <div>
              المبلغ: <b>{money(q.data.amount)}</b>
            </div>
            <div>الحالة: {q.data.status}</div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void act("paid")}>
              سداد تجريبي ناجح
            </Button>
            <Button disabled={busy} variant="outline" onClick={() => void act("cancelled")}>
              إلغاء الدفع
            </Button>
            <Button disabled={busy} variant="outline" onClick={() => void act("failed")}>
              محاكاة فشل الدفع
            </Button>
          </div>
        </>
      ) : (
        <p>جارٍ فتح الطلب…</p>
      )}
      {result && <p role="status">{result}</p>}
      <Link to="/app/family-finance" className="text-primary underline">
        العودة للحسابات المالية
      </Link>
    </main>
  );
}
