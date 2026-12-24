import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarClock,
  CalendarX,
  FolderOpen,
  Inbox,
  Info,
  MessageSquareWarning,
  Send,
} from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { EDU_PRIORITY } from "@/components/education/model";
import { REF_STATUS } from "./model";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/ws26";

type Item = {
  id: string;
  kind: "case" | "referral";
  ref_no: string;
  status: string;
  record_date: string;
  due_date: string | null;
  priority: string;
  person: string;
  reason: string;
};
type Board = {
  new_referrals: number;
  in_triage: number;
  needs_info: number;
  accepted: number;
  open_cases: number;
  due_today: number;
  overdue: number;
  urgent: number;
  today: string;
  items: Item[];
};
const REASON: Record<string, string> = lz(() => ({
  new: tr("ws26.guidance_referrals.395"),
  triage: tr("ws26.guidance_board.713"),
  overdue: tr("ws26.guidance_board.714"),
  today: tr("ws26.guidance_board.715"),
  urgent: tr("ws26.guidance_board.716"),
}));
const CASE_STATUS: Record<string, string> = lz(() => ({
  open: tr("ws26.guidance_cases.440"),
  following: tr("ws26.guidance_referrals.390"),
}));

export function GuidanceBoard({
  school,
  go,
}: {
  school: string;
  go: (tab: "referrals" | "cases", opts?: { status?: string; id?: string }) => void;
}) {
  const t = useT();
  const b = useQuery({
    queryKey: ["guidance-board", school],
    queryFn: async () => {
      const r = await db.rpc("edu_guidance_board", { _school: school });
      if (r.error) throw r.error;
      return r.data as Board;
    },
  });
  if (b.isLoading) return <LoadingState />;
  if (b.error || !b.data)
    return <ErrorState message={arabicError(b.error)} onRetry={() => b.refetch()} />;
  const s = b.data;
  const empty =
    !s.new_referrals &&
    !s.in_triage &&
    !s.needs_info &&
    !s.accepted &&
    !s.open_cases &&
    !s.items.length;
  const kpis = [
    {
      icon: Inbox,
      label: t("ws26.guidance_board.717"),
      n: s.new_referrals,
      def: t("ws26.guidance_board.718"),
      on: () => go("referrals", { status: "sent" }),
    },
    {
      icon: Send,
      label: t("ws26.guidance_model.299"),
      n: s.in_triage,
      def: t("ws26.guidance_board.719"),
      on: () => go("referrals", { status: "triage" }),
    },
    {
      icon: MessageSquareWarning,
      label: t("ws26.guidance_board.720"),
      n: s.needs_info,
      def: t("ws26.guidance_board.721"),
      on: () => go("referrals", { status: "needs_info" }),
    },
    {
      icon: FolderOpen,
      label: t("ws26.guidance_board.722"),
      n: s.open_cases,
      def: t("ws26.guidance_board.723"),
      on: () => go("cases"),
    },
    {
      icon: CalendarClock,
      label: t("ws26.guidance_board.724"),
      n: s.due_today,
      def: t("ws26.guidance_board.725"),
      on: () => go("cases"),
    },
    {
      icon: CalendarX,
      label: t("ws26.guidance_board.726"),
      n: s.overdue,
      def: t("ws26.guidance_board.727"),
      on: () => go("cases"),
    },
  ];
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={k.on}
            className="rounded-xl border bg-card p-4 text-start hover:border-primary/50"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{k.label}</span>
              <k.icon className="size-4 text-primary" />
            </div>
            <p className="mt-1 text-3xl font-bold">{k.n}</p>
            <p className="mt-1 text-xs text-muted-foreground">{k.def}</p>
          </button>
        ))}
      </div>
      {empty ? (
        <section className="rounded-2xl border border-dashed bg-card/50 p-6">
          <h3 className="mb-3 font-semibold">{t("ws26.guidance_board.728")}</h3>
          <ol className="list-decimal space-y-2 ps-5 text-sm leading-7">
            <li>{t("ws26.guidance_board.729")}</li>
            <li>{t("ws26.guidance_board.730")}</li>
            <li>{t("ws26.guidance_board.731")}</li>
          </ol>
          <Button
            className="mt-4"
            variant="outline"
            onClick={() => go("referrals", { status: "" })}
          >
            {t("ws26.guidance_board.732")}
          </Button>
        </section>
      ) : (
        <section className="rounded-2xl border bg-card p-5">
          <h3 className="mb-1 flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4 text-primary" />
            {t("ws26.guidance_board.733")}
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">{t("ws26.guidance_board.734")}</p>
          {!s.items.length ? (
            <p className="text-sm text-muted-foreground">{t("ws26.guidance_board.735")}</p>
          ) : (
            <ul className="divide-y">
              {s.items.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() =>
                      go(i.kind === "case" ? "cases" : "referrals", {
                        id: i.id,
                      })
                    }
                    className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-start hover:bg-muted/30"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{i.person}</p>
                      <p className="text-xs text-muted-foreground">
                        {i.ref_no} ·{" "}
                        {i.kind === "case"
                          ? (CASE_STATUS[i.status] ?? i.status)
                          : REF_STATUS[i.status]}
                        {i.due_date ? t("ws26.guidance_board.736", { p0: i.due_date }) : ""}
                        {i.priority !== "normal" ? ` · ${EDU_PRIORITY[i.priority]}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-xs">
                      {REASON[i.reason]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Info className="size-3.5" />
        {t("ws26.guidance_board.737")}
      </p>
    </div>
  );
}
