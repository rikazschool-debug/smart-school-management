import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { CalendarRange, ChevronDown, Plus } from "lucide-react";
import { ForbiddenState, LoadingState, PageHeader, Section } from "@/components/states";
import { SectionLocked, useOrgSections } from "@/components/owner-portal";
import { useSession, type AppContext } from "@/lib/session";
import { StaffHome } from "@/components/dashboard/home";
import { BranchesOverview } from "@/components/dashboard/branches";
import { YearPicker } from "@/components/school-years";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/_authenticated/app/school-home")({
  validateSearch: (s: Record<string, unknown>): { s?: string; y?: string } => ({ ...(typeof s["s"] === "string" && s["s"] ? { s: s["s"] } : {}), ...(typeof s["y"] === "string" && s["y"] ? { y: s["y"] } : {}) }),
  head: () => ({ meta: [{ title: "إدارة المدارس — ركاز" }, { name: "description", content: "مدارس المجموعة وفروعها وتفاصيل كل مدرسة." }, { property: "og:title", content: "إدارة المدارس — ركاز" }, { property: "og:description", content: "مدارس المجموعة وفروعها." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Page,
});

function Page() {
  const { active, contexts, setActive } = useSession();
  const { s: picked, y } = Route.useSearch();
  const navigate = useNavigate();
  const sec = useOrgSections(active?.orgId ?? null);
  const target = picked ? contexts.find((c) => c.role === "org_owner" && c.orgId === active?.orgId && c.schoolId === picked) : undefined;
  useEffect(() => {
    if (target && active?.key !== target.key) setActive(target.key);
  }, [target, active?.key, setActive]);
  if (!active) return null;
  if (active.role !== "org_owner") return <ForbiddenState />;
  if (sec.isLoading) return <LoadingState />;
  if (sec.data?.school_admin?.["enabled"] === false) return <SectionLocked />;

  if (!picked || !target) {
    return (
      <>
        <PageHeader title="إدارة المدارس" desc={`${active.orgName} — اختر مدرسة أو فرعًا لفتح لوحته`}
          action={<div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild><Link to="/app/academic-years"><CalendarRange className="size-4" />إدارة الأعوام الدراسية</Link></Button>
            <DropdownMenu dir="rtl">
              <DropdownMenuTrigger asChild><Button><Plus className="size-4" />إضافة مدرسة أو فرع<ChevronDown className="size-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void navigate({ to: "/app/schools", search: { new: "school" } })}>إضافة مدرسة</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/app/schools", search: { new: "branch" } })}>إضافة فرع</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>} />
        {active.orgId && <>
          <Section title="المدارس" desc="المدارس ذات النشاط التعليمي، وتُفتح على عامها الحالي المعتمد."><BranchesOverview orgId={active.orgId} kind="school" /></Section>
          <Section title="الفروع" desc="الفروع وأنشطتها، ومنها غير التعليمية." className="mt-8"><BranchesOverview orgId={active.orgId} kind="branch" /></Section>
        </>}
      </>
    );
  }
  return (
    <>
      <PageHeader title={target.schoolName} desc="لوحة المدرسة"
        action={<YearPicker school={picked} value={y} onChange={(id) => void navigate({ to: "/app/school-home", search: { s: picked, y: id }, replace: true })} />} />
      {active.schoolId === picked ? <StaffHome ctx={active as AppContext & { schoolId: string }} /> : <LoadingState />}
    </>
  );
}
