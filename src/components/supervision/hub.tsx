import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  LifeBuoy,
  BookMarked,
  ClipboardList,
  FileStack,
  GraduationCap,
  KeyRound,
  ShieldCheck,
  Users,
} from "lucide-react";
import { db } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { Assignments } from "./assign";
import { Delegations } from "./delegations";
import { FormLibrary } from "./forms";
import { Records } from "./records";
import { PlansVisits } from "./work";
import { TeachersDevelopment } from "./pd";
import { LearningOutcomes } from "./lo";
import { Resources } from "./res";
import { SupervisionHelp } from "./help";
import type { SvMe, SvSearch, SvTab } from "./model";
import { useT } from "@/i18n";
import { PageSections } from "@/components/ui/page-sections";

export function SupervisionHub({
  sp,
  go,
}: {
  sp: SvSearch;
  go: (s: SvSearch, replace?: boolean) => void;
}) {
  const tr = useT();
  const { active } = useSession();
  const org = active?.orgId;
  const me = useQuery({
    queryKey: ["sv-me", org],
    enabled: !!org,
    queryFn: async () => {
      const r = await db.rpc("sv_me", { _org: org });
      if (r.error) throw r.error;
      return r.data as SvMe;
    },
  });
  if (!org) return <EmptyState title={tr("ws19.hub.1")} />;
  if (me.isLoading) return <LoadingState />;
  if (me.error || !me.data)
    return <ErrorState message={arabicError(me.error)} onRetry={() => me.refetch()} />;
  const m = me.data;
  const anyPrincipal = m.schools.some((s) => s.principal);
  const anySup = m.schools.some((s) => s.supervisor) || m.live.length > 0;
  const tabs: {
    id: SvTab;
    label: string;
    hint: string;
    icon: typeof Users;
    on: boolean;
  }[] = [
    {
      id: "work",
      label: tr("ws19.hub.2"),
      hint: tr("ws19.hub.3"),
      icon: ClipboardList,
      on: true,
    },
    {
      id: "pd",
      label: tr("ws19.hub.4"),
      hint: tr("ws19.hub.5"),
      icon: GraduationCap,
      on: true,
    },
    {
      id: "outcomes",
      label: tr("ws19.hub.6"),
      hint: tr("ws19.hub.7"),
      icon: BarChart3,
      on: true,
    },
    {
      id: "resources",
      label: tr("ws19.hub.8"),
      hint: tr("ws19.hub.9"),
      icon: BookMarked,
      on: true,
    },
    {
      id: "records",
      label: tr("ws19.hub.10"),
      hint: tr("ws19.hub.11"),
      icon: ClipboardList,
      on: true,
    },
    {
      id: "assign",
      label: tr("ws19.hub.12"),
      hint: tr("ws19.hub.13"),
      icon: Users,
      on: m.owner || anyPrincipal || anySup || m.schools.some((s) => s.can_assign),
    },
    {
      id: "forms",
      label: tr("ws19.hub.14"),
      hint: tr("ws19.hub.15"),
      icon: FileStack,
      on: m.owner || m.forms_admin || anyPrincipal || anySup,
    },
    {
      id: "deleg",
      label: tr("ws19.hub.16"),
      hint: tr("ws19.hub.17"),
      icon: KeyRound,
      on: m.owner,
    },
    {
      id: "help",
      label: "المساعدة",
      hint: "دليل استخدام القسم خطوة بخطوة",
      icon: LifeBuoy,
      on: true,
    },
  ];
  const shown = tabs.filter((t) => t.on);
  const cur = sp.tab && shown.some((t) => t.id === sp.tab) ? sp.tab : "records";
  return (
    <div className="space-y-5">
      <PageHeader title={tr("ws19.hub.18")} desc={tr("ws19.hub.19")} />
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        {tr("ws19.hub.20")}
      </p>
      {shown.length > 1 && (
        <PageSections
          label={tr("ws19.hub.21")}
          value={cur}
          items={shown.map((t) => ({
            value: t.id,
            label: t.label,
            hint: t.hint,
            icon: t.icon,
          }))}
          onValueChange={(tab) => go({ tab })}
        />
      )}
      {cur === "records" && (
        <Records
          org={org}
          me={m}
          openId={sp.id}
          use={sp.use}
          onSel={(id) => go({ tab: "records", ...(id ? { id } : {}) }, false)}
        />
      )}
      {cur === "pd" && <TeachersDevelopment org={org} me={m} sp={sp} go={go} />}
      {cur === "outcomes" && <LearningOutcomes org={org} me={m} sp={sp} go={go} />}
      {cur === "resources" && <Resources org={org} me={m} sp={sp} go={go} />}
      {cur === "work" && <PlansVisits org={org} me={m} sp={sp} go={go} />}
      {cur === "assign" && <Assignments org={org} me={m} />}
      {cur === "forms" && <FormLibrary org={org} me={m} go={go} />}
      {cur === "deleg" && <Delegations org={org} me={m} />}
      {cur === "help" && <SupervisionHelp go={go} />}
    </div>
  );
}
