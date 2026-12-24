import { createFileRoute } from "@tanstack/react-router";
import { Collaboration } from "@/components/comm/collaboration";
import { tr } from "@/i18n";
export const Route = createFileRoute("/_authenticated/app/collaboration")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: s["tab"] === "library" ? "library" : "community",
  }),
  head: () => ({
    meta: [
      { title: tr("ws23.collab.1") },
      { name: "description", content: tr("ws23.collab.2") },
      { property: "og:title", content: tr("ws23.collab.1") },
      { property: "og:description", content: tr("ws23.collab.3") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Collaboration,
});
