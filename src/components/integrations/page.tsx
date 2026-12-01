import { useNavigate } from "@tanstack/react-router";
import { LayoutDashboard, Plug, KeyRound, Boxes, ScrollText, Webhook, Inbox, Compass, BookOpen, type LucideIcon } from "lucide-react";
import { KeysTab } from "./keys";
import { ResourcesTab } from "./resources";
import { DocsTab, ExplorerTab, InboxTab, LogsTab, OverviewTab, WebhooksTab } from "./panels";
import { ServicesTab } from "./services";
import type { ServiceKey } from "@/lib/integration-services";
import { tr } from "@/i18n";

export type IntTab = "overview" | "services" | "keys" | "resources" | "logs" | "webhooks" | "inbox" | "explorer" | "docs";
export const INT_TABS: { k: IntTab; l: string; i: LucideIcon }[] = [
  { k: "overview", i: LayoutDashboard, get l() { return tr("ws24.page.110"); } }, { k: "services", i: Plug, get l() { return tr("w31.tab"); } }, { k: "keys", i: KeyRound, get l() { return tr("ws24.page.111"); } }, { k: "resources", i: Boxes, get l() { return tr("ws24.page.112"); } }, { k: "logs", i: ScrollText, get l() { return tr("ws24.page.113"); } }, { k: "webhooks", i: Webhook, get l() { return tr("ws24.page.114"); } },
  { k: "inbox", i: Inbox, get l() { return tr("ws24.page.115"); } }, { k: "explorer", i: Compass, get l() { return tr("ws24.page.116"); } }, { k: "docs", i: BookOpen, get l() { return tr("ws24.page.117"); } },
];

export function IntegrationsPage({ orgId, tab, svc }: { orgId: string; tab: IntTab; svc?: ServiceKey | undefined }) {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-2">
        {INT_TABS.map((t) => {
          const on = tab === t.k;
          return (
            <button key={t.k} aria-current={on ? "page" : undefined} onClick={() => navigate({ to: "/app/integrations", search: { tab: t.k } })}
              className={`group flex min-w-0 grow items-center gap-2.5 rounded-xl border px-3 py-2.5 sm:grow-0 text-start transition-all ${on ? "border-primary bg-primary text-primary-foreground shadow-md" : "bg-card text-foreground hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm"}`}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${on ? "bg-primary-foreground/15" : "bg-primary/10 text-primary"}`}><t.i className="h-4 w-4" /></span>
              <span className="min-w-0 whitespace-nowrap text-sm font-semibold">{t.l}</span>
            </button>
          );
        })}
      </nav>
      {tab === "overview" && <OverviewTab orgId={orgId} />}
      {tab === "services" && <ServicesTab orgId={orgId} svc={svc} />}
      {tab === "keys" && <KeysTab orgId={orgId} />}
      {tab === "resources" && <ResourcesTab orgId={orgId} />}
      {tab === "logs" && <LogsTab orgId={orgId} />}
      {tab === "webhooks" && <WebhooksTab orgId={orgId} />}
      {tab === "inbox" && <InboxTab orgId={orgId} />}
      {tab === "explorer" && <ExplorerTab orgId={orgId} />}
      {tab === "docs" && <DocsTab />}
    </div>
  );
}
