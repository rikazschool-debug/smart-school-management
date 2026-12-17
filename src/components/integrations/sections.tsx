import { useNavigate } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Plug,
  KeyRound,
  Boxes,
  ScrollText,
  Webhook,
  Inbox,
  Compass,
  BookOpen,
  Landmark,
  type LucideIcon,
} from "lucide-react";
import { tr } from "@/i18n";
import { PageSections } from "@/components/ui/page-sections";

export type IntTab =
  | "overview"
  | "services"
  | "keys"
  | "resources"
  | "logs"
  | "webhooks"
  | "inbox"
  | "explorer"
  | "docs"
  | "banking";
export const INT_TABS: { k: IntTab; l: string; i: LucideIcon }[] = [
  {
    k: "overview",
    i: LayoutDashboard,
    get l() {
      return tr("ws24.page.110");
    },
  },
  {
    k: "services",
    i: Plug,
    get l() {
      return tr("w31.tab");
    },
  },
  {
    k: "keys",
    i: KeyRound,
    get l() {
      return tr("ws24.page.111");
    },
  },
  {
    k: "resources",
    i: Boxes,
    get l() {
      return tr("ws24.page.112");
    },
  },
  {
    k: "logs",
    i: ScrollText,
    get l() {
      return tr("ws24.page.113");
    },
  },
  {
    k: "webhooks",
    i: Webhook,
    get l() {
      return tr("ws24.page.114");
    },
  },
  {
    k: "inbox",
    i: Inbox,
    get l() {
      return tr("ws24.page.115");
    },
  },
  {
    k: "explorer",
    i: Compass,
    get l() {
      return tr("ws24.page.116");
    },
  },
  {
    k: "docs",
    i: BookOpen,
    get l() {
      return tr("ws24.page.117");
    },
  },
  { k: "banking", i: Landmark, l: "إدارة الربط البنكي" },
];

export function IntegrationSections({ value }: { value: IntTab }) {
  const navigate = useNavigate();
  return (
    <PageSections
      className="integration-navigation"
      label="أقسام التكاملات وواجهات API"
      value={value}
      items={INT_TABS.map((t) => ({ value: t.k, label: t.l, icon: t.i }))}
      onValueChange={(next) => {
        if (next === "banking") void navigate({ to: "/app/banking" });
        else void navigate({ to: "/app/integrations", search: { tab: next } });
      }}
    />
  );
}
