import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { CalendarRange, ChevronDown, Plus } from "lucide-react";
import { ForbiddenState, LoadingState, PageHeader, Section } from "@/components/states";
import { SectionLocked, useOrgSections } from "@/components/owner-portal";
import { useSession, type AppContext } from "@/lib/session";
import { StaffHome } from "@/components/dashboard/home";
import { BranchesOverview } from "@/components/dashboard/branches";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/school-home")({
  validateSearch: (s: Record<string, unknown>): { s?: string; y?: string } => ({
    ...(typeof s["s"] === "string" && s["s"] ? { s: s["s"] } : {}),
    ...(typeof s["y"] === "string" && s["y"] ? { y: s["y"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "إدارة المدارس والفروع — ركاز" },
      {
        name: "description",
        content: "مدارس المجموعة وفروعها وتفاصيل كل مدرسة.",
      },
      { property: "og:title", content: "إدارة المدارس والفروع — ركاز" },
      { property: "og:description", content: "مدارس المجموعة وفروعها." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const t = useT();
  const { active, contexts, setActive } = useSession();
  const { s: picked } = Route.useSearch();
  const navigate = useNavigate();
  const sec = useOrgSections(active?.orgId ?? null);
  const target = picked
    ? contexts.find(
        (c) => c.role === "org_owner" && c.orgId === active?.orgId && c.schoolId === picked,
      )
    : undefined;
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
        <PageHeader
          title={t("w28.942")}
          desc={t("w28.2168", { orgName: active.orgName })}
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <Link to="/app/academic-years">
                  <CalendarRange className="size-4" />
                  {t("w28.2169")}
                </Link>
              </Button>
              <DropdownMenu dir="rtl">
                <DropdownMenuTrigger asChild>
                  <Button>
                    <Plus className="size-4" />
                    {t("w28.2170")}
                    <ChevronDown className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() =>
                      void navigate({
                        to: "/app/schools",
                        search: { new: "school" },
                      })
                    }
                  >
                    {t("w28.2171")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      void navigate({
                        to: "/app/schools",
                        search: { new: "branch" },
                      })
                    }
                  >
                    {t("w28.2172")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          }
        />
        {active.orgId && (
          <>
            <Section title={t("w28.934")} desc={t("w28.2173")}>
              <BranchesOverview orgId={active.orgId} kind="school" />
            </Section>
            <Section title={t("w28.branches_other")} desc={t("w28.2174")} className="mt-8">
              <BranchesOverview orgId={active.orgId} kind="branch" />
            </Section>
          </>
        )}
      </>
    );
  }
  return (
    <>
      <PageHeader title={target.schoolName} desc={t("w28.2175")} />
      {active.schoolId === picked ? (
        <StaffHome ctx={active as AppContext & { schoolId: string }} />
      ) : (
        <LoadingState />
      )}
    </>
  );
}
