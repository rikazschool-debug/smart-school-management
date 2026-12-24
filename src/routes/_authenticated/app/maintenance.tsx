import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MaintenancePage } from "@/components/maintenance/page";
import { validateMtSearch } from "@/components/maintenance/search";
import { tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/maintenance")({
  head: () => ({
    meta: [
      { title: tr("ws22.rt.maintenance.1") },
      { name: "description", content: tr("ws22.rt.maintenance.2") },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: validateMtSearch,
  component: Page,
});

function Page() {
  const sp = Route.useSearch();
  const navigate = useNavigate({ from: "/app/maintenance" });
  return <MaintenancePage kind="school" sp={sp} go={(s) => navigate({ search: s })} />;
}
