import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { CircularsTab } from "@/components/comm/circulars";

import { useT, tr } from "@/i18n";
export const Route = createFileRoute("/_authenticated/app/circulars")({
  validateSearch: (s: Record<string, unknown>): { circular?: string } =>
    typeof s["circular"] === "string" ? { circular: s["circular"] } : {},
  head: () => ({
    meta: [{ title: tr("ws23.circ.1") }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

function Page() {
  const t = useT();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/app/circulars" });
  return (
    <RequireSchool nav="communication">
      {(ctx) => (
        <>
          <PageHeader title={t("ws23.circ.2")} desc={t("ws23.circ.3")} />
          <CircularsTab
            ctx={ctx}
            focus={search.circular}
            onFocus={(id) => navigate({ search: id ? { circular: id } : {} })}
          />
        </>
      )}
    </RequireSchool>
  );
}
