import { createFileRoute } from "@tanstack/react-router";
import { GiftedHub } from "@/components/gifted/hub";
import { gtSearch } from "@/components/gifted/model";
import { t as tr } from "@/i18n";
export const Route = createFileRoute("/_authenticated/app/gifted-care")({
  validateSearch: gtSearch,
  head: () => ({
    meta: [
      { title: tr("ws25.giftedcare.1") },
      { name: "description", content: tr("ws25.giftedcare.2") },
      { property: "og:title", content: tr("ws25.giftedcare.1") },
      { property: "og:description", content: tr("ws25.giftedcare.3") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: function Page() {
    const sp = gtSearch(Route.useSearch() as Record<string, unknown>);
    const nav = Route.useNavigate();
    return <GiftedHub sp={sp} go={(s, replace = true) => nav({ search: s, replace })} />;
  },
});
