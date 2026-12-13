import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState, PageHeader } from "@/components/states";
import { IntegrationsPage, INT_TABS, type IntTab } from "@/components/integrations/page";
import { useSession } from "@/lib/session";
import { tr } from "@/i18n";
import { isService, type ServiceKey } from "@/lib/integration-services";
import { useSchoolPerms } from "@/lib/school-perms";
import { WafeqWorkspace } from "@/components/integrations/wafeq";

export const Route = createFileRoute("/_authenticated/app/integrations")({
  validateSearch: (s: Record<string, unknown>): { tab?: IntTab; svc?: ServiceKey; wf_school?: string; wf_from?: string; wf_to?: string; wf_operation?: string; wf_offset?: string } => {
    const tab = INT_TABS.some((t) => t.k === s["tab"]) ? (s["tab"] as IntTab) : undefined;
    const filters = Object.fromEntries(["wf_school", "wf_from", "wf_to", "wf_operation", "wf_offset"].flatMap(k => typeof s[k] === "string" ? [[k, s[k]]] : []));
    return { ...filters, ...(tab ? { tab } : {}), ...(tab === "services" && isService(s["svc"]) ? { svc: s["svc"] } : {}) };
  },
  head: () => ({ meta: [{ title: tr("ws24.integrations.1468") }, { name: "description", content: tr("ws24.integrations.1469") }, { property: "og:title", content: tr("ws24.integrations.1468") }, { property: "og:description", content: tr("ws24.integrations.1470") }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: function Page() {
    const { active } = useSession();
    const { tab, svc } = Route.useSearch();
    const delegated = !!active && active.role !== "org_owner" && active.role !== "platform_admin";
    const perms = useSchoolPerms(delegated ? active?.schoolId : null);
    if (!active) return null;
    if (active.role === "org_owner" || active.role === "platform_admin") return (
      <div className="space-y-5">
        <PageHeader title={tr("ws24.ownerportal.411")} desc={tr("ws24.integrations.1471")} />
        <IntegrationsPage orgId={active.orgId!} tab={tab ?? "overview"} svc={svc} />
      </div>
    );
    if (tab === "services" && svc === "wafeq" && active.orgId && perms?.["wafeq.view"]) return <WafeqWorkspace orgId={active.orgId} delegated />;
    return <ForbiddenState />;
  },
});
