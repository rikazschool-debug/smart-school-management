import { useQuery } from "@tanstack/react-query";
import { Inbox, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import { db } from "@/components/crud-page";
import { ErrorState, LoadingState } from "@/components/states";
import { sar, type Row } from "@/components/procurement/shared";
import { arabicError } from "@/lib/session";
import { tl } from "@/i18n";

/** «ملخص العهد والمشتريات»: four indicators from real records (pc_overview); each opens its list. */
export function ProcOverview({
  orgId,
  go,
}: {
  orgId: string;
  go: (tab: "custodies" | "invoices" | "requests") => void;
}) {
  const q = useQuery({
    queryKey: ["pc-overview", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_overview", { _org: orgId });
      if (error) throw error;
      return data as Row;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const o = q.data;
  const cards: [string, string, string, typeof Wallet, "custodies" | "invoices" | "requests"][] = [
    [
      tl("أرصدة العهد المفتوحة"),
      sar(o.custody_balance),
      `${o.open_custodies} ${tl("عهدة مفتوحة")}`,
      Wallet,
      "custodies",
    ],
    [
      tl("تعزيزات العهد"),
      sar(o.topups),
      `${o.topup_count} ${tl("تعزيز")}`,
      TrendingUp,
      "custodies",
    ],
    [
      tl("إجمالي المشتريات المعتمدة"),
      sar(o.purchases),
      `${o.purchase_count} ${tl("فاتورة")}`,
      ReceiptText,
      "invoices",
    ],
    [
      tl("طلبات الصرف الجارية"),
      String(o.disb_running),
      tl("بانتظار المراجعة والاعتماد"),
      Inbox,
      "requests",
    ],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(([label, value, hint, Icon, tab]) => (
        <button
          key={label}
          type="button"
          onClick={() => go(tab)}
          className="flex items-start gap-3 rounded-2xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-xs text-muted-foreground">{label}</span>
            <span className="block text-lg font-bold tabular-nums">{value}</span>
            <span className="block text-xs text-muted-foreground">{hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
