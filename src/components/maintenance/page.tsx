import { MtDashboard } from "@/components/maintenance/dashboard";
import { Bus, Wrench } from "lucide-react";
import { ErrorState, ForbiddenState, LoadingState, PageHeader } from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { arabicError, useSession } from "@/lib/session";
import {
  BusesTab,
  RequestDetail,
  RequestForm,
  RequestList,
} from "@/components/maintenance/requests";
import { validateMtSearch, type MtSearch } from "@/components/maintenance/search";
export { validateMtSearch, type MtSearch };
import { canFleet, hasKind, useMtMe } from "@/components/maintenance/shared";
import { useT, tr } from "@/i18n";
import { lazyI18n } from "@/i18n/ws22";

const TITLES = lazyI18n(() => ({
  school: { title: tr("ws22.mt.page.1"), desc: tr("ws22.mt.page.2") },
  bus: { title: tr("ws22.mt.page.3"), desc: tr("ws22.mt.page.4") },
}));

/** One maintenance section: school buildings or buses — kept as two separate menu entries. */

/** One maintenance section: school buildings or buses — kept as two separate menu entries. */
export function MaintenancePage({
  kind,
  sp,
  go,
}: {
  kind: "school" | "bus";
  sp: MtSearch;
  go: (s: MtSearch) => void;
}) {
  const tt = useT();
  const { active } = useSession();
  const me = useMtMe(active?.orgId ?? null);
  if (!active) return null;
  const t = TITLES[kind];
  if (me.isLoading) return <LoadingState />;
  if (me.error)
    return <ErrorState message={arabicError(me.error)} onRetry={() => void me.refetch()} />;
  if (!me.data?.enabled)
    return (
      <>
        <PageHeader title={t.title} />
        <SectionLocked />
      </>
    );
  const can = hasKind(me.data, kind);
  const fleet = kind === "bus" && (can || canFleet(me.data));
  if (!can && !fleet) return <ForbiddenState />;
  const tab = kind === "bus" ? (sp.tab ?? (can ? "requests" : "buses")) : "requests";
  let body: React.ReactNode;
  if (sp.r) body = <RequestDetail id={sp.r} back={() => go({ tab })} />;
  else if (sp.new && can)
    body = (
      <RequestForm
        orgId={active.orgId!}
        kind={kind}
        me={me.data}
        onDone={(id) => go({ tab, r: id })}
        onCancel={() => go({ tab })}
      />
    );
  else if (tab === "buses")
    body = <BusesTab orgId={active.orgId!} orgName={active.orgName ?? ""} me={me.data} />;
  else
    body = (
      <RequestList
        key={kind + (sp.status ?? "") + (sp.mine ?? "") + (sp.overdue ?? "")}
        orgId={active.orgId!}
        orgName={active.orgName ?? ""}
        kind={kind}
        me={me.data}
        open={(id) => go({ tab, r: id })}
        onNew={me.data.caps![kind].request.length ? () => go({ tab, new: "1" }) : undefined}
        preset={{
          ...(sp.status ? { status: sp.status } : {}),
          ...(sp.mine ? { mine: sp.mine } : {}),
          ...(sp.overdue ? { overdue: sp.overdue } : {}),
        }}
      />
    );
  const tabs: ["requests" | "buses", string, typeof Wrench][] = [
    ...(can
      ? [["requests", tt("ws22.mt.page.5"), Wrench] as ["requests", string, typeof Wrench]]
      : []),
    ["buses", tt("ws22.mt.page.6"), Bus],
  ];
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={kind === "school" ? tt("ws22.mt.page.1") : tt("ws22.mt.page.7")}
        title={t.title}
        desc={t.desc}
      />
      {kind === "bus" && !sp.r && !sp.new && (
        <div role="tablist" className="flex flex-wrap gap-1 rounded-xl border bg-card p-1">
          {tabs.map(([k, label, Icon]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => go({ tab: k })}
              className={
                "flex min-h-9 items-center gap-2 rounded-lg px-4 text-sm " +
                (tab === k ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted")
              }
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>
      )}
      {kind === "school" && !sp.r && !sp.new && <MtDashboard orgId={active.orgId!} go={go} />}
      {body}
    </div>
  );
}
