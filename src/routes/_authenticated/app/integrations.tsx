import { channelSearch } from "@/components/student-finance/channel-workspace-state";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { ForbiddenState, PageHeader } from "@/components/states";
import { IntegrationsPage, INT_TABS, type IntTab } from "@/components/integrations/page";
import { useSession } from "@/lib/session";
import { tr } from "@/i18n";
import { isService, type ServiceKey } from "@/lib/integration-services";
import { useSchoolPerms } from "@/lib/school-perms";
import { wafeqSearch, wafeqDestination, type WafeqFilters } from "@/lib/wafeq-model";

export const Route = createFileRoute("/_authenticated/app/integrations")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    tab?: IntTab;
    svc?: ServiceKey;
    oauth?: string;
    cp?: string;
    wf_school?: string;
    wf_from?: string;
    wf_to?: string;
    wf_operation?: string;
    wf_offset?: string;
  } & WafeqFilters &
    ReturnType<typeof channelSearch> => {
    const tab = INT_TABS.some((t) => t.k === s["tab"]) ? (s["tab"] as IntTab) : undefined;
    const filters = wafeqSearch(s);
    return {
      ...filters,
      ...channelSearch(s),
      ...(typeof s["oauth"] === "string" ? { oauth: s["oauth"] } : {}),
      ...(tab ? { tab } : {}),
      ...(tab === "services" && isService(s["svc"]) ? { svc: s["svc"] } : {}),
      ...(tab === "services" && s["svc"] === "cpay" && typeof s["cp"] === "string"
        ? { cp: s["cp"] }
        : {}),
    };
  },
  head: () => ({
    meta: [
      { title: tr("ws24.integrations.1468") },
      { name: "description", content: tr("ws24.integrations.1469") },
      { property: "og:title", content: tr("ws24.integrations.1468") },
      { property: "og:description", content: tr("ws24.integrations.1470") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: function Page() {
    const { active } = useSession();
    const search = Route.useSearch();
    const { tab, svc } = search;
    const delegated = !!active && active.role !== "org_owner" && active.role !== "platform_admin";
    const perms = useSchoolPerms(delegated ? active?.schoolId : null);
    if (!active) return null;
    if (
      tab === "services" &&
      svc === "wafeq" &&
      (delegated || wafeqDestination(search.wf_tab) === "financial") &&
      active.orgId &&
      (!delegated || perms?.["wafeq.view"])
    )
      return (
        <Navigate
          to="/app/finance"
          search={{
            ...wafeqSearch(search),
            ...channelSearch(search),
            v: "wafeq",
          }}
          replace
        />
      );
    if (active.role === "org_owner" || active.role === "platform_admin")
      return (
        <div className="space-y-5">
          {svc !== "wafeq" && (
            <PageHeader title={tr("ws24.ownerportal.411")} desc={tr("ws24.integrations.1471")} />
          )}
          <IntegrationsPage
            orgId={active.orgId!}
            tab={tab ?? "overview"}
            svc={svc}
            cp={search.cp}
          />
        </div>
      );
    return <ForbiddenState />;
  },
});
