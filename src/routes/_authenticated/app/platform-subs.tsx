import { createFileRoute } from "@tanstack/react-router";
import { PlatformSubs } from "@/components/platform/platform-subs";
import { tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/platform-subs")({
  head: () => ({
    meta: [
      { title: tr("ws24.platformsubs.1617") },
      { name: "description", content: tr("ws24.platformsubs.1618") },
    ],
  }),
  component: PlatformSubs,
});
