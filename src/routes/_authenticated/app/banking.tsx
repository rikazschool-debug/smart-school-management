import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { BankingPage, BANK_TABS, type BankTab } from "@/components/banking/page";
import { useSession } from "@/lib/session";
import { IntegrationSections } from "@/components/integrations/sections";

export const Route = createFileRoute("/_authenticated/app/banking")({
  validateSearch: (s: Record<string, unknown>): { tab?: BankTab } =>
    BANK_TABS.some((t) => t.k === s["tab"]) ? { tab: s["tab"] as BankTab } : {},
  head: () => ({
    meta: [
      { title: "إدارة الربط البنكي — ركاز" },
      {
        name: "description",
        content: "إدارة البنوك والحسابات البنكية وإعدادات الربط للمدارس ضمن التكاملات وواجهات API.",
      },
      { property: "og:title", content: "إدارة الربط البنكي — ركاز" },
      {
        property: "og:description",
        content: "إدارة البنوك والحسابات البنكية وإعدادات الربط للمدارس ضمن التكاملات وواجهات API.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BankingRoutePage,
});

function BankingRoutePage() {
  const { active } = useSession();
  const { tab } = Route.useSearch();
  if (!active) return null;
  if (active.role !== "org_owner" || !active.orgId) return <ForbiddenState />;
  return (
    <div className="space-y-5">
      <nav
        aria-label="مسار التنقل"
        className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
      >
        <Link to="/app" className="hover:text-primary">
          لوحة التحكم المركزية
        </Link>
        <span aria-hidden>←</span>
        <Link to="/app/integrations" className="hover:text-primary">
          التكاملات وواجهات API
        </Link>
        <span aria-hidden>←</span>
        <span className="font-semibold text-foreground">إدارة الربط البنكي</span>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="إدارة الربط البنكي"
          desc="البنوك والحسابات البنكية للمدارس وإعدادات الاتصال، مستقلة عن العام الدراسي."
        />
        <Button variant="outline" asChild>
          <Link to="/app/integrations">
            <ArrowRight className="size-4" />
            رجوع إلى التكاملات وواجهات API
          </Link>
        </Button>
      </div>
      <div className="integration-workspace" dir="rtl">
        <IntegrationSections value="banking" />
        <div className="integration-content space-y-4">
          <p className="text-sm text-muted-foreground" role="status">
            مجموعة العمل الحالية: {active.orgName} — الحسابات المعروضة تخص هذه المجموعة فقط.
          </p>
          <BankingPage orgId={active.orgId} tab={tab ?? "overview"} />
        </div>
      </div>
    </div>
  );
}
