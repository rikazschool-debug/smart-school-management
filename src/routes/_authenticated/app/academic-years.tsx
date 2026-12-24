import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState, PageHeader } from "@/components/states";
import { OrgYears } from "@/components/org-years";
import { SchoolYearApprovals, YearAccess } from "@/components/school-years";
import { YearsStagesTab } from "@/components/years-stages-tab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/lib/session";
import { useRouterState } from "@tanstack/react-router";
import { FeeCentral } from "@/components/student-finance/fee-central";
import { useT, t as tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/academic-years")({
  head: () => ({
    meta: [
      { title: tr("ws25.ayears.1") },
      { name: "description", content: tr("ws25.ayears.2") },
      { property: "og:title", content: tr("ws25.ayears.1") },
      { property: "og:description", content: tr("ws25.ayears.3") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const t = useT();
  const { active } = useSession();
  const search = useRouterState({
    select: (st) => st.location.search as Record<string, unknown>,
  });
  const q = (k: string) => String(search[k] ?? "");
  if (!active) return null;
  if (active.role !== "org_owner" || !active.orgId) return <ForbiddenState />;
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("ws25.ayears.4")}
        desc={t("ws25.ayears.5", { orgName: active.orgName })}
      />
      <Tabs defaultValue={q("tab") === "fees" ? "fees" : "years"} dir="rtl">
        <TabsList className="flex h-auto w-full justify-start gap-2 overflow-x-auto rounded-2xl border bg-card p-2 [scrollbar-width:none]">
          <TabsTrigger value="years" className="shrink-0 px-4 py-2 text-sm font-bold">
            الأعوام والفصول
          </TabsTrigger>
          <TabsTrigger value="approve" className="shrink-0 px-4 py-2 text-sm font-bold">
            اعتماد الأعوام للمدارس
          </TabsTrigger>
          <TabsTrigger value="stages" className="shrink-0 px-4 py-2 text-sm font-bold">
            المراحل والصفوف
          </TabsTrigger>
          <TabsTrigger value="access" className="shrink-0 px-4 py-2 text-sm font-bold">
            صلاحيات الأعوام السابقة
          </TabsTrigger>
          <TabsTrigger value="fees" className="shrink-0 px-4 py-2 text-sm font-bold">
            الرسوم والخصومات
          </TabsTrigger>
        </TabsList>
        <TabsContent value="years" className="mt-4">
          <OrgYears org={active.orgId} owner />
        </TabsContent>
        <TabsContent value="approve" className="mt-4">
          <SchoolYearApprovals org={active.orgId} />
        </TabsContent>
        <TabsContent value="stages" className="mt-4">
          <YearsStagesTab org={active.orgId} />
        </TabsContent>
        <TabsContent value="access" className="mt-4">
          <YearAccess org={active.orgId} />
        </TabsContent>
        <TabsContent value="fees" className="mt-4">
          <FeeCentral
            org={active.orgId}
            initialSchool={q("s")}
            initialYear={q("y")}
            section={q("sec") || "tuition"}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
