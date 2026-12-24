import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState, LoadingState, PageHeader } from "@/components/states";
import { AutomationPage, AU_TABS, type AuTab } from "@/components/automation/page";
import { useAuMe } from "@/components/automation/lib";
import { useSession } from "@/lib/session";
import { tr, useLang } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/automation")({
  validateSearch: (s: Record<string, unknown>): { tab?: AuTab; rule?: string } => ({
    ...(AU_TABS.some((t) => t.k === s["tab"]) ? { tab: s["tab"] as AuTab } : {}),
    ...(typeof s["rule"] === "string" && /^[0-9a-f-]{36}$/i.test(s["rule"])
      ? { rule: s["rule"] }
      : {}),
  }),
  head: () => ({
    meta: [
      { title: tr("au.route.1") },
      { name: "description", content: tr("au.route.2") },
      { property: "og:title", content: tr("au.route.1") },
      { property: "og:description", content: tr("au.route.3") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: function Page() {
    useLang();
    const { active } = useSession();
    const { tab, rule } = Route.useSearch();
    const me = useAuMe(
      active?.orgId ?? null,
      !!active && !["student", "guardian"].includes(active.role),
    );
    if (!active) return null;
    if (!active.orgId || ["student", "guardian"].includes(active.role)) return <ForbiddenState />;
    if (me.isLoading) return <LoadingState />;
    // the server decides: owner, or a permission-tree grant + live scoped delegation (au_me); every au_* call re-checks
    if (!me.data || !(me.data.owner || me.data.perms["au_view.center"])) return <ForbiddenState />;
    const owner = me.data.owner;
    return (
      <div className="space-y-5">
        <PageHeader title={tr("au.route.4")} desc={owner ? tr("au.route.5") : tr("au.route.6")} />
        <AutomationPage
          orgId={active.orgId}
          tab={tab ?? (owner || me.data.perms["au_view.dashboard"] ? "overview" : "rules")}
          rule={rule}
          me={me.data}
        />
      </div>
    );
  },
});
