import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState, PageHeader } from "@/components/states";
import { OrgYears } from "@/components/org-years";
import { OfferedGrades, SchoolYearApprovals, YearAccess } from "@/components/school-years";
import { useSession } from "@/lib/session";
import { useT, t as tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/academic-years")({
  head: () => ({ meta: [{ title: tr("ws25.ayears.1") }, { name: "description", content: tr("ws25.ayears.2") }, { property: "og:title", content: tr("ws25.ayears.1") }, { property: "og:description", content: tr("ws25.ayears.3") }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Page,
});

function Page() { const t = useT();
  const { active } = useSession();
  if (!active) return null;
  if (active.role !== "org_owner" || !active.orgId) return <ForbiddenState />;
  return <div className="space-y-6">
    <PageHeader title={t("ws25.ayears.4")} desc={t("ws25.ayears.5", { orgName: active.orgName })} />
    <OrgYears org={active.orgId} owner />
    <SchoolYearApprovals org={active.orgId} />
    <OfferedGrades org={active.orgId} />
    <YearAccess org={active.orgId} />
  </div>;
}
