import { gatewayPayment } from "@/lib/student-finance/gateway-payment";
import { fmtStamp } from "./sf-i18n";

export function GatewayDetails({ row }: { row: Record<string, unknown> }) {
  const p = gatewayPayment(row);
  if (!p) return null;
  return (
    <dl className="grid min-w-0 gap-1 text-xs" data-testid="gateway-payment-details">
      <div className="flex flex-wrap gap-x-2">
        <dt className="text-muted-foreground">بوابة الدفع</dt>
        <dd className="font-medium">{p.name}</dd>
      </div>
      <div className="flex flex-wrap gap-x-2">
        <dt className="text-muted-foreground">مرجع المعاملة</dt>
        <dd dir="ltr" className="min-w-0 break-all font-mono">
          {p.transaction}
        </dd>
      </div>
      <div className="flex flex-wrap gap-x-2">
        <dt className="text-muted-foreground">تاريخ تأكيد السداد</dt>
        <dd dir="ltr" className="tabular-nums">
          {fmtStamp(p.confirmedAt, "short")}
        </dd>
        <dd>{p.currency}</dd>
      </div>
    </dl>
  );
}
