import { KeysTab } from "./keys";
import { ResourcesTab } from "./resources";
import { DocsTab, ExplorerTab, InboxTab, LogsTab, OverviewTab, WebhooksTab } from "./panels";
import { ServicesTab } from "./services";
import type { ServiceKey } from "@/lib/integration-services";
import { type IntTab } from "./sections";
import { BankingPage } from "@/components/banking/page";
export { INT_TABS, type IntTab } from "./sections";

export function IntegrationsPage({
  orgId,
  tab,
  svc,
  cp,
}: {
  orgId: string;
  tab: IntTab;
  svc?: ServiceKey | undefined;
  cp?: string | undefined;
}) {
  return (
    <div key={orgId} className="space-y-4" dir="rtl">
      {tab === "overview" && <OverviewTab orgId={orgId} />}
      {tab === "banking" && <BankingPage orgId={orgId} tab="overview" />}
      {tab === "services" && <ServicesTab orgId={orgId} svc={svc} cp={cp} />}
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
