import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState, PageHeader } from "@/components/states";
import { OrgYears } from "@/components/org-years";
import { OfferedGrades, SchoolYearApprovals, YearAccess } from "@/components/school-years";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/_authenticated/app/academic-years")({
  head: () => ({ meta: [{ title: "إدارة الأعوام الدراسية — ركاز" }, { name: "description", content: "إنشاء العام الدراسي وفصوله مرة واحدة للمجموعة واعتماده لكل مدرسة." }, { property: "og:title", content: "إدارة الأعوام الدراسية — ركاز" }, { property: "og:description", content: "الأعوام والفصول وحالة كل مدرسة." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Page,
});

function Page() {
  const { active } = useSession();
  if (!active) return null;
  if (active.role !== "org_owner" || !active.orgId) return <ForbiddenState />;
  return <div className="space-y-6">
    <PageHeader title="إدارة الأعوام الدراسية" desc={`${active.orgName} — العام وفصوله يُنشآن مرة واحدة، وتعتمده كل مدرسة عند جاهزيتها`} />
    <OrgYears org={active.orgId} owner />
    <SchoolYearApprovals org={active.orgId} />
    <OfferedGrades org={active.orgId} />
    <YearAccess org={active.orgId} />
  </div>;
}
