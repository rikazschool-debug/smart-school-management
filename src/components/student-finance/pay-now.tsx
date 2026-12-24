import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import {
  startGuardianPayment,
  verifyGuardianPayment,
  guardianLivePaymentState,
} from "@/lib/payment-gateway.functions";
import { SF_KEY, type Obligation } from "@/lib/student-finance/labels";
import { money } from "./sf-i18n";
import { isConnectionTestClient, isProductionPaymentClient } from "@/lib/connection-test-policy";

export function PayNow({
  studentId,
  obligations,
}: {
  studentId: string;
  obligations: Obligation[];
}) {
  if (isConnectionTestClient())
    return <PaymentForm studentId={studentId} obligations={obligations} />;
  return isProductionPaymentClient() ? (
    <LivePayNow studentId={studentId} obligations={obligations} />
  ) : null;
}

function LivePayNow({ studentId, obligations }: { studentId: string; obligations: Obligation[] }) {
  const state = useServerFn(guardianLivePaymentState),
    q = useQuery({
      queryKey: ["live-payment-state", studentId],
      queryFn: () => state({ data: { studentId } }),
    });
  return (
    <>
      {q.data?.pending.map((r) => (
        <PendingLivePayment key={r.id} request={r} refresh={() => q.refetch()} />
      ))}
      {q.data?.available && !q.data.pending.length && (
        <PaymentForm studentId={studentId} obligations={obligations} />
      )}
    </>
  );
}
function PendingLivePayment({
  request,
  refresh,
}: {
  request: {
    id: string;
    amount: number;
    checkout_url: string | null;
    creation_state: string;
  };
  refresh: () => Promise<unknown>;
}) {
  const verify = useServerFn(verifyGuardianPayment),
    qc = useQueryClient(),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState("");
  const check = async () => {
    setBusy(true);
    try {
      const r = await verify({ data: { requestId: request.id } });
      setResult(
        r.status === "paid"
          ? "تم التحقق من السداد وتحديث السند"
          : r.status === "pending"
            ? "لم يصل تأكيد السداد بعد؛ لا تكرر الطلب"
            : "أُغلق الطلب دون تحصيل",
      );
      await qc.invalidateQueries({ queryKey: SF_KEY });
      await refresh();
    } catch (e) {
      setResult(e instanceof Error ? e.message : "تعذّر التحقق");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-2 border-y py-3">
      <p>طلب دفع قيد التحقق: {money(request.amount)}</p>
      <div className="flex flex-wrap gap-2">
        {request.checkout_url && (
          <Button
            variant="outline"
            onClick={() => window.open(request.checkout_url!, "_blank", "noopener,noreferrer")}
          >
            متابعة صفحة الدفع
          </Button>
        )}
        <Button disabled={busy || request.creation_state !== "ready"} onClick={() => void check()}>
          تحقق من السداد
        </Button>
      </div>
      {request.creation_state !== "ready" && (
        <p className="text-sm">
          نتيجة إنشاء الدفع قيد المراجعة؛ لا تُنشئ محاولة ثانية وتواصل مع إدارة المدرسة.
        </p>
      )}
      {result && <p role="status">{result}</p>}
    </section>
  );
}
function PaymentForm({ studentId, obligations }: { studentId: string; obligations: Obligation[] }) {
  const available = obligations.filter(
    (o) => o.status === "pending" && Number(o.balance.remaining) > 0,
  );
  const [obligation, setObligation] = useState(available[0]?.id ?? ""),
    [request, setRequest] = useState(""),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState("");
  const start = useServerFn(startGuardianPayment),
    verify = useServerFn(verifyGuardianPayment),
    qc = useQueryClient();
  if (!available.length) return null;
  const selected = available.find((o) => o.id === obligation);
  const pay = async () => {
    setBusy(true);
    setResult("");
    try {
      const r = await start({
        data: {
          studentId,
          obligationId: obligation,
          key: crypto.randomUUID(),
          origin: window.location.origin,
        },
      });
      setRequest(r.id);
      window.open(r.url, "_blank", "noopener,noreferrer");
      setResult("طلب الدفع معلّق حتى التحقق من المزوّد");
    } catch (e) {
      setResult(e instanceof Error ? e.message : "تعذّر إنشاء الدفع");
    } finally {
      setBusy(false);
    }
  };
  const check = async () => {
    setBusy(true);
    try {
      const r = await verify({ data: { requestId: request } });
      setResult(
        r.status === "paid"
          ? "تم التحقق من السداد — حُدّث الرصيد والسند الداخلي"
          : r.status === "failed"
            ? "فشلت عملية الدفع"
            : r.status === "cancelled"
              ? "أُلغيت عملية الدفع"
              : "الدفع معلّق؛ لم يتغيّر الرصيد",
      );
      await qc.invalidateQueries({ queryKey: SF_KEY });
    } catch (e) {
      setResult(e instanceof Error ? e.message : "تعذّر التحقق");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-3 border-y py-3" aria-label="سداد الرسوم">
      <h4 className="font-semibold">سداد الرسوم</h4>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-44 space-y-1">
          <Label htmlFor={`due-${studentId}`}>المستحق</Label>
          <select
            id={`due-${studentId}`}
            className={selectCls("w-full")}
            value={obligation}
            onChange={(e) => setObligation(e.target.value)}
          >
            {available.map((o) => (
              <option key={o.id} value={o.id}>
                {o.kind === "tuition" ? "رسوم دراسية" : "رسوم النقل"} — الفصل {o.term} —{" "}
                {money(o.balance.remaining)}
              </option>
            ))}
          </select>
        </div>
        <Button disabled={busy || !selected} onClick={() => void pay()}>
          <CreditCard className="size-4" />
          ادفع كامل المتبقي
        </Button>
        {request && (
          <Button disabled={busy} variant="outline" onClick={() => void check()}>
            تحقق من السداد
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        يُحسب مبلغ الدفع من كامل الرصيد المتبقي للمستحق المحدد.
      </p>
      {result && (
        <p role="status" className="text-sm">
          {result}
        </p>
      )}
    </section>
  );
}
