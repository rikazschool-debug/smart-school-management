import { createFileRoute } from "@tanstack/react-router";
import { AttHubNav, ATT_TAB_CLS } from "@/components/attendance/hub-nav";
import { useState } from "react";
import { TickStatus } from "@/components/attendance/tick-status";
import { ForbiddenState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import {
  CompareTab,
  CardsTab,
  FollowupTab,
  PickupsTab,
  RecordsTab,
  TodayTab,
} from "@/components/attendance/staff";
import { SettingsTab } from "@/components/attendance/calls-settings";
import { LessonsSchoolTab, LessonsTab } from "@/components/attendance/lessons";
import { ATT_GRANTS, attTabsWith, canApproveAttendanceWith, type AttTab } from "@/lib/roles";
import { useSchoolPerms } from "@/lib/school-perms";
import { useOpsStaff } from "@/lib/ops-staff";
import { useSession } from "@/lib/session";
import type { AppContext } from "@/lib/session";
import { tr, useT } from "@/i18n";
import { lazyT } from "@/i18n/ws27";

export const Route = createFileRoute("/_authenticated/app/attendance")({
  head: () => ({
    meta: [
      { title: tr("w27.0001") },
      { name: "description", content: tr("w27.0002") },
      { property: "og:title", content: tr("w27.0001") },
      { property: "og:description", content: tr("w27.0003") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const LABEL: Record<AttTab, string> = lazyT(() => ({
  lessons: tr("w27.0004"),
  today: tr("w27.0005"),
  gate: tr("w27.0006"),
  pickups: tr("w27.0007"),
  calls: tr("w27.0008"),
  cards: tr("w27.0009"),
  records: tr("w27.0010"),
  followup: tr("w27.0011"),
  settings: tr("w27.0012"),
  compare: tr("w27.0013"),
}));

function Page() {
  return (
    <RequireSchool nav="attendance" extra={(p) => ATT_GRANTS.some((k) => !!p[k])}>
      {(ctx) => <Att ctx={ctx} />}
    </RequireSchool>
  );
}

function Att({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  useT();
  const perms = useSchoolPerms(ctx.schoolId);
  const { user } = useSession();
  const ops = useOpsStaff(ctx, user?.id);
  // administrative assistant (no teacher record): no lesson sheets or pickup preparation, only today's board and records
  const all = attTabsWith(ctx.role, perms).filter(
    (t) => !ops.asst || (t !== "lessons" && t !== "pickups"),
  );
  const station = all.includes("gate");
  const tabs = all.filter((t) => t !== "gate" && t !== "calls");
  const [picked, setTab] = useState<AttTab | null>(null);
  // tabs depend on permissions that load after the first render; fall back to the first allowed tab
  const tab: AttTab = picked && (tabs as AttTab[]).includes(picked) ? picked : (tabs[0] ?? "today");
  // Effective permission only; a policy role or the active display role is not approval authority.
  const canApprove = canApproveAttendanceWith(ctx.role, perms);
  const gate = ctx.role === "org_owner" || !!perms?.["gate.operate"] || canApprove;
  if (!perms && ctx.role !== "org_owner") return <LoadingState />;
  if (!tabs.length) return <ForbiddenState />;
  return (
    <>
      <PageHeader
        title={ctx.role === "teacher" && !ops.asst ? tr("w27.0014") : tr("w27.0015")}
        desc={tr("w27.0016")}
      />
      <AttHubNav current="main" station={station} />
      {tabs.length > 1 && (
        <div
          role="tablist"
          className="mb-5 flex flex-wrap gap-1 rounded-full border bg-card p-1 shadow-sm"
        >
          {tabs.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={ATT_TAB_CLS(tab === t)}
            >
              {LABEL[t]}
            </button>
          ))}
        </div>
      )}
      {tab === "lessons" &&
        (ctx.role === "teacher" ? <LessonsTab /> : <LessonsSchoolTab schoolId={ctx.schoolId} />)}
      {tab === "today" && (
        <>
          {gate && <TickStatus schoolId={ctx.schoolId} />}
          <TodayTab
            ctx={ctx}
            canApprove={canApprove}
            canRecord={!canApprove && !!perms?.["attendance.record"]}
          />
        </>
      )}
      {tab === "pickups" && <PickupsTab ctx={ctx} canApprove={canApprove} gate={gate} />}
      {tab === "cards" && <CardsTab ctx={ctx} />}
      {tab === "records" && <RecordsTab ctx={ctx} canCorrect={gate} />}
      {tab === "followup" && <FollowupTab ctx={ctx} />}
      {tab === "settings" && <SettingsTab ctx={ctx} />}
      {tab === "compare" && <CompareTab ctx={ctx} />}
    </>
  );
}
