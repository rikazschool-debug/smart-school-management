import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader, EmptyState } from "@/components/states";
import { AttHubNav, ATT_TAB_CLS } from "@/components/attendance/hub-nav";
import { RequireSchool } from "@/components/require-school";
import { AttendanceScanner } from "@/components/attendance/scanner";
import { StudentSearchCheckin } from "@/components/attendance/student-search";
import { GateTab } from "@/components/attendance/staff";
import { CallsTab } from "@/components/attendance/calls-settings";
import { FieldTestGuide } from "@/components/attendance/field-test-guide";
import { attTabsWith, canApproveAttendanceWith, canScanWith } from "@/lib/roles";
import { useSchoolPerms } from "@/lib/school-perms";
import type { AppContext } from "@/lib/session";
import { tr, useT } from "@/i18n";
import { lazyT } from "@/i18n/ws27";

export const Route = createFileRoute("/_authenticated/app/attendance-station")({
  head: () => ({
    meta: [
      { title: tr("w27.0017") },
      { name: "description", content: tr("w27.0018") },
      { property: "og:title", content: tr("w27.0017") },
      { property: "og:description", content: tr("w27.0019") },
    ],
  }),
  component: Page,
});

type T = "scan" | "gate" | "calls" | "guide";
const LABEL: Record<T, string> = lazyT(() => ({
  scan: tr("w27.0020"),
  gate: tr("w27.0006"),
  calls: tr("w27.0008"),
  guide: tr("w27.0021"),
}));

function Page() {
  const [picked, setTab] = useState<T | null>(null);
  return (
    <RequireSchool nav="attendance" extra={(p) => !!p["gate.operate"]}>
      {(ctx) => <Station ctx={ctx} picked={picked} setTab={setTab} />}
    </RequireSchool>
  );
}

function Station({
  ctx,
  picked,
  setTab,
}: {
  ctx: AppContext & { schoolId: string };
  picked: T | null;
  setTab: (t: T) => void;
}) {
  useT();
  const perms = useSchoolPerms(ctx.schoolId);
  const allowed = attTabsWith(ctx.role, perms);
  if (!allowed.includes("gate")) return <EmptyState title={tr("w27.0022")} />;
  const canApprove = canApproveAttendanceWith(ctx.role, perms);
  // scanning (camera/reader/name search) is for the gate account only — mirrors att_scanner
  const tabs: T[] = [
    ...(canScanWith(ctx.role, perms) ? (["scan"] as T[]) : []),
    "gate",
    ...(allowed.includes("calls") ? (["calls"] as T[]) : []),
    ...(canScanWith(ctx.role, perms) ? (["guide"] as T[]) : []),
  ];
  const tab: T = picked && tabs.includes(picked) ? picked : tabs[0]!;
  return (
    <>
      <PageHeader title={tr("w27.0015")} desc={tr("w27.0023")} />
      <AttHubNav current="station" station />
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
      {tab === "scan" && (
        <div className="space-y-6">
          <AttendanceScanner schoolId={ctx.schoolId} schoolName={ctx.schoolName} />
          <StudentSearchCheckin schoolId={ctx.schoolId} />
        </div>
      )}
      {tab === "gate" && <GateTab ctx={ctx} canApprove={canApprove} />}
      {tab === "calls" && <CallsTab ctx={ctx} />}
      {tab === "guide" && <FieldTestGuide schoolName={ctx.schoolName} />}
    </>
  );
}
