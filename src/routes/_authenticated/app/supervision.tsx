import { createFileRoute } from "@tanstack/react-router";
import { SupervisionHub } from "@/components/supervision/hub";
import { svSearch } from "@/components/supervision/model";
import { tr } from "@/i18n";
export const Route = createFileRoute("/_authenticated/app/supervision")({
  validateSearch: svSearch,
  head: () => ({
    meta: [
      { title: tr("ws19.supervision.1") },
      { name: "description", content: tr("ws19.supervision.2") },
      { property: "og:title", content: tr("ws19.supervision.1") },
      { property: "og:description", content: tr("ws19.supervision.3") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: function Page() {
    const sp = svSearch(Route.useSearch() as Record<string, unknown>);
    const nav = Route.useNavigate();
    return <SupervisionHub sp={sp} go={(s, replace = true) => nav({ search: s, replace })} />;
  },
});
