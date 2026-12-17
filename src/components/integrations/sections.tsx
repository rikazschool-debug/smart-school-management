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
import { Button } from "@/components/ui/button";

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

/** Sub-items for the existing main sidebar; never a second in-page sidebar. */
export function IntegrationSections({ value, onPick }: { value: IntTab; onPick?: () => void }) {
  const navigate = useNavigate();
  return (
    <div
      aria-label="أقسام التكاملات وواجهات API"
      className="ms-4 space-y-0.5 border-s border-sidebar-border ps-2"
    >
      {INT_TABS.map(({ k, l, i: Icon }) => (
        <Button
          key={k}
          type="button"
          variant="ghost"
          aria-current={value === k ? "page" : undefined}
          className="flex min-h-10 h-auto w-full justify-start gap-2 whitespace-normal rounded-md px-3 py-2 text-start text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold aria-[current=page]:text-sidebar-primary"
          onClick={() => {
            onPick?.();
            if (k === "banking") void navigate({ to: "/app/banking" });
            else void navigate({ to: "/app/integrations", search: { tab: k } });
          }}
        >
          <Icon aria-hidden className="size-4 shrink-0" />
          <span>{l}</span>
        </Button>
      ))}
    </div>
  );
}
