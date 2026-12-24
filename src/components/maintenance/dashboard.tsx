import { useQueries, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Building2, CheckCircle2, Clock, Hourglass, Wrench } from "lucide-react";
import { db } from "@/components/crud-page";
import { tl } from "@/i18n";
import type { MtSearch } from "@/components/maintenance/search";

type Card = {
  key: string;
  label: string;
  f: Record<string, unknown>;
  icon: typeof Wrench;
  tone: string;
  go?: MtSearch;
};

/** Section dashboard for building maintenance: every count is a total from mt_list (same server scope as the list), plus the property register when readable. */
export function MtDashboard({ orgId, go }: { orgId: string; go: (s: MtSearch) => void }) {
  const cards: Card[] = [
    {
      key: "open",
      label: tl("الطلبات المفتوحة"),
      f: { open: true },
      icon: Wrench,
      tone: "bg-primary/10 text-primary",
      go: {},
    },
    {
      key: "new",
      label: tl("بانتظار الإسناد"),
      f: { status: "new,awaiting_assign" },
      icon: Hourglass,
      tone: "bg-warning/15 text-warning-foreground",
      go: { status: "new,awaiting_assign" },
    },
    {
      key: "work",
      label: tl("قيد المعالجة"),
      f: {
        status: "assigned,scheduled,in_progress,waiting_parts,clarify,returned",
      },
      icon: Clock,
      tone: "bg-accent text-accent-foreground",
      go: {
        status: "assigned,scheduled,in_progress,waiting_parts,clarify,returned",
      },
    },
    {
      key: "overdue",
      label: tl("متأخرة"),
      f: { overdue: true },
      icon: AlertTriangle,
      tone: "bg-destructive/10 text-destructive",
      go: { overdue: "1" },
    },
    {
      key: "approval",
      label: tl("بانتظار تأكيد المتابعة"),
      f: { status: "awaiting_approval" },
      icon: Hourglass,
      tone: "bg-primary/10 text-primary",
      go: { status: "awaiting_approval" },
    },
    {
      key: "closed",
      label: tl("المكتملة"),
      f: { status: "closed" },
      icon: CheckCircle2,
      tone: "bg-success/10 text-success",
      go: { status: "closed" },
    },
  ];
  const counts = useQueries({
    queries: cards.map((c) => ({
      queryKey: ["mt-dash", orgId, c.key],
      queryFn: async () => {
        const { data, error } = await db.rpc("mt_list", {
          _org: orgId,
          _f: { kind: "school", ...c.f, limit: 1, offset: 0 },
        });
        if (error) throw error;
        return (data as { total: number }).total;
      },
    })),
  });
  const props = useQuery({
    queryKey: ["mt-dash-props", orgId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await db.rpc("pr_list", { _org: orgId });
      if (error) return null;
      return ((data as { rows: { archived: boolean; status: string }[] }).rows ?? []).filter(
        (r) => !r.archived,
      );
    },
  });
  const p = props.data;
  return (
    <section aria-label={tl("لوحة مؤشرات القسم")} className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {cards.map((c, i) => {
          const n = counts[i]?.data;
          const Icon = c.icon;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => c.go && go({ tab: "requests", ...c.go })}
              className="flex items-center gap-3 rounded-2xl border bg-card p-4 text-start transition-colors hover:bg-muted/40"
            >
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${c.tone}`}>
                <Icon className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs text-muted-foreground">{c.label}</span>
                <span className="block text-2xl font-bold tabular-nums">
                  {counts[i]?.isLoading ? "…" : counts[i]?.error ? "—" : n}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {p && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border bg-card p-4 text-sm">
          <span className="flex items-center gap-2 font-semibold">
            <Building2 className="size-4 text-primary" />
            {tl("العقارات")}
          </span>
          {(
            [
              [tl("الإجمالي"), p.length],
              [tl("مؤجَّرة"), p.filter((r) => r.status === "rented").length],
              [tl("شاغرة"), p.filter((r) => r.status === "vacant").length],
              [tl("تحت الصيانة"), p.filter((r) => r.status === "maintenance").length],
            ] as const
          ).map(([l, v]) => (
            <span key={l} className="text-muted-foreground">
              {l}: <b className="tabular-nums text-foreground">{v}</b>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
