import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState, PageHeader } from "@/components/states";
import { BankingPage, BANK_TABS, type BankTab } from "@/components/banking/page";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/_authenticated/app/banking")({
  validateSearch: (s: Record<string, unknown>): { tab?: BankTab } => (BANK_TABS.some((t) => t.k === s["tab"]) ? { tab: s["tab"] as BankTab } : {}),
  head: () => ({ meta: [{ title: "إدارة الربط البنكي — ركاز" }, { name: "description", content: "إدارة البنوك والحسابات البنكية وإعدادات الربط للمدارس." }] }),
  component: function Page() {
    const { active } = useSession();
    const { tab } = Route.useSearch();
    if (!active) return null;
    if (active.role !== "org_owner" || !active.orgId) return <ForbiddenState />;
    return (
      <div className="space-y-5">
        <PageHeader title="إدارة الربط البنكي" desc="البنوك والحسابات البنكية للمدارس وإعدادات الاتصال، مستقلة عن العام الدراسي." />
        <BankingPage orgId={active.orgId} tab={tab ?? "overview"} />
      </div>
    );
  },
});
