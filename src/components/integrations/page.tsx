import { useNavigate } from "@tanstack/react-router";
import { LayoutDashboard, Plug, KeyRound, Boxes, ScrollText, Webhook, Inbox, Compass, BookOpen, type LucideIcon } from "lucide-react";
import { KeysTab } from "./keys";
import { ResourcesTab } from "./resources";
import { DocsTab, ExplorerTab, InboxTab, LogsTab, OverviewTab, WebhooksTab } from "./panels";
import { ServicesTab } from "./services";
import type { ServiceKey } from "@/lib/integration-services";
import { tr } from "@/i18n";
import { PageSections } from "@/components/ui/page-sections";

export type IntTab = "overview" | "services" | "keys" | "resources" | "logs" | "webhooks" | "inbox" | "explorer" | "docs";
export const INT_TABS: { k: IntTab; l: string; i: LucideIcon }[] = [
  { k: "overview", i: LayoutDashboard, get l() { return tr("ws24.page.110"); } }, { k: "services", i: Plug, get l() { return tr("w31.tab"); } }, { k: "keys", i: KeyRound, get l() { return tr("ws24.page.111"); } }, { k: "resources", i: Boxes, get l() { return tr("ws24.page.112"); } }, { k: "logs", i: ScrollText, get l() { return tr("ws24.page.113"); } }, { k: "webhooks", i: Webhook, get l() { return tr("ws24.page.114"); } },
  { k: "inbox", i: Inbox, get l() { return tr("ws24.page.115"); } }, { k: "explorer", i: Compass, get l() { return tr("ws24.page.116"); } }, { k: "docs", i: BookOpen, get l() { return tr("ws24.page.117"); } },
];

export function IntegrationsPage({ orgId, tab, svc }: { orgId: string; tab: IntTab; svc?: ServiceKey | undefined }) {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <PageSections label="أقسام التكاملات وواجهات API" value={tab}
        items={INT_TABS.map((t) => ({ value: t.k, label: t.l, icon: t.i }))}
        onValueChange={(next) => void navigate({ to: "/app/integrations", search: { tab: next } })} />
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
