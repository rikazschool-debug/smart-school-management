import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MaintenancePage } from "@/components/maintenance/page";
import { validateMtSearch } from "@/components/maintenance/search";
import { tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/bus-maintenance")({
  head: () => ({
    meta: [
      { title: tr("ws22.rt.busmaintenance.1") },
      { name: "description", content: tr("ws22.rt.busmaintenance.2") },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: validateMtSearch,
  component: Page,
});

function Page() {
  const sp = Route.useSearch();
  const navigate = useNavigate({ from: "/app/bus-maintenance" });
  return <MaintenancePage kind="bus" sp={sp} go={(s) => navigate({ search: s })} />;
}
