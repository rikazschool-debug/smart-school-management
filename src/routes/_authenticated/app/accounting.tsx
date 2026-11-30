import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState, PageHeader } from "@/components/states";
import { FinancePortal } from "@/components/owner-portal";
import { useSession } from "@/lib/session";
import { t as tx, useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/accounting")({
  head: () => ({ meta: [{ title: tx("sf.678") }, { name: "description", content: tx("sf.679") }, { property: "og:title", content: tx("sf.678") }, { property: "og:description", content: tx("sf.680") }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Page,
});

function Page() { const tx = useT();
  const { active } = useSession();
  if (!active) return null;
  if (active.role !== "org_owner") return <ForbiddenState />;
  return (
    <div className="space-y-5">
      <PageHeader title={tx("sf.681")} desc={tx("sf.682")} />
      <FinancePortal orgId={active.orgId ?? null} />
    </div>
  );
}
