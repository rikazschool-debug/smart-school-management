import { createFileRoute } from "@tanstack/react-router";
import { PlatformNotices } from "@/components/platform/platform-notices";
import { tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/platform-notices")({
  head: () => ({
    meta: [
      { title: tr("ws24.platformnoti.1615") },
      { name: "description", content: tr("ws24.platformnoti.1616") },
    ],
  }),
  component: PlatformNotices,
});
