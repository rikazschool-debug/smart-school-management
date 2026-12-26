import { Navigate, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ForbiddenState, LoadingState, PageHeader } from "@/components/states";
import { NO_CAPS, useSupportCaps } from "@/components/support/caps";
import { useSession } from "@/lib/session";
import { supportTabs, type SupportTab } from "@/lib/roles";
import { SupportSummary } from "@/components/support/summary";
import { WhatsAppInbox, useWaOrgOk } from "@/components/support/whatsapp";
import type { MqSection } from "@/components/support/calls";
import {
  HoursNote,
  InfoInbox,
  NewTicket,
  SupportReports,
  SupportSettings,
  TAB_LABEL,
  TicketDetail,
  TicketList,
} from "@/components/support/support";
import { tr } from "@/i18n";

type Search = {
  p?: "1";
  t?: string;
  tab?: SupportTab | "settings";
  st?: string;
  mq?: MqSection;
};

export const Route = createFileRoute("/_authenticated/app/support")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(String(s["p"] ?? "") === "1" ? { p: "1" as const } : {}),
    ...(typeof s["t"] === "string" ? { t: s["t"] } : {}),
    ...(typeof s["st"] === "string" ? { st: s["st"] } : {}),
    ...(["live", "calls", "followups", "reports", "settings"].includes(s["mq"] as string)
      ? { mq: s["mq"] as MqSection }
      : {}),
    ...([
      "summary",
      "mine",
      "assigned",
      "following",
      "info",
      "manage",
      "whatsapp",
      "reports",
      "settings",
    ].includes(s["tab"] as string)
      ? { tab: s["tab"] as SupportTab | "settings" }
      : {}),
  }),
  head: () => ({
    meta: [
      { title: tr("ws24.support.1738") },
      { name: "description", content: tr("ws24.support.1739") },
      { property: "og:title", content: tr("ws24.support.1738") },
      { property: "og:description", content: tr("ws24.support.1739") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  const { active, user } = useSession();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/app/support" });
  const [creating, setCreating] = useState(false);
  const caps = useSupportCaps(active && active.role !== "platform_admin" ? active.orgId : null);
  const wa = useWaOrgOk(
    active && !["platform_admin", "student", "guardian"].includes(active.role)
      ? active.orgId
      : null,
  );
  if (search.mq) return <Navigate to="/app/calls" search={{ mq: search.mq }} replace />;
  if (!active) return <ForbiddenState />;
  if (active.role !== "platform_admin" && caps.isLoading) return <LoadingState />;
  const c = caps.data ?? NO_CAPS;
  const ph = search.p === "1" && active.role === "org_owner"; // owner from another section: own tickets to the platform only
  const tabs: SupportTab[] = ph
    ? ["mine", "info"]
    : [
        ...supportTabs(active.role, c.view.length > 0),
        ...(wa.data === true ? (["whatsapp"] as const) : []),
      ];
  const settings = !ph && (active.role === "platform_admin" || c.settings);
  const tab =
    search.tab && (search.tab === "settings" ? settings : tabs.includes(search.tab))
      ? search.tab
      : tabs[0]!;
  const canCreate = tabs.includes("mine");
  const internal = !ph && c.create.length > 0;
  const ctx = { ...active };
  const go = (s: Search) => navigate({ search: ph ? { ...s, p: "1" } : s });

  return (
    <div className="space-y-4">
      <PageHeader
        title={tr("ws24.support.1740")}
        desc={
          ph
            ? tr("ws24.support.1741")
            : active.role === "platform_admin"
              ? tr("ws24.support.1742")
              : tr("ws24.support.1743")
        }
        action={
          canCreate && !search.t && !creating ? (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" /> {tr("ws24.support.1138")}
            </Button>
          ) : undefined
        }
      />
      <>
        <HoursNote orgId={active.role === "platform_admin" ? null : active.orgId} />
        {search.t ? (
          <TicketDetail id={search.t} ctx={ctx} userId={user.id} onBack={() => go({ tab })} />
        ) : creating ? (
          <NewTicket
            internal={internal}
            branches={c.create}
            assignable={c.assign_new}
            ctx={ctx}
            onCancel={() => setCreating(false)}
            onDone={(id) => {
              setCreating(false);
              go({ t: id });
            }}
          />
        ) : (
          <>
            {(tabs.length > 1 || settings) && (
              <div role="tablist" className="flex flex-wrap gap-1 border-b lg:hidden">
                {[...tabs, ...(settings ? (["settings"] as const) : [])].map((k) => (
                  <button
                    key={k}
                    role="tab"
                    aria-selected={tab === k}
                    onClick={() => go({ tab: k })}
                    className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                  >
                    {k === "settings" ? tr("ws24.support.1744") : TAB_LABEL[k]}
                  </button>
                ))}
              </div>
            )}
            {tab === "settings" ? (
              <SupportSettings ctx={ctx} />
            ) : tab === "summary" ? (
              <SupportSummary ctx={ctx} onPick={(k, st) => go({ tab: k, ...(st ? { st } : {}) })} />
            ) : tab === "info" ? (
              <InfoInbox />
            ) : tab === "reports" ? (
              <SupportReports ctx={ctx} />
            ) : tab === "whatsapp" ? (
              <WhatsAppInbox key={JSON.stringify([user.id, active.key, active.orgId])} />
            ) : (
              <TicketList
                key={tab + (search.st ?? "")}
                initialStatus={search.st}
                ctx={ctx}
                caps={c}
                box={tab}
                onOpen={(id) => go({ t: id, tab, ...(search.st ? { st: search.st } : {}) })}
              />
            )}
          </>
        )}
      </>
    </div>
  );
}
