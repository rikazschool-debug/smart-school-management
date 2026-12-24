import { createFileRoute } from "@tanstack/react-router";
import { VirtualClasses } from "@/components/virtual-classes";
import { EmptyState, ForbiddenState, PageHeader } from "@/components/states";
import { useSession } from "@/lib/session";
import { NAV_BY_ROLE } from "@/lib/roles";

import { useT, tr } from "@/i18n";
export const Route = createFileRoute("/_authenticated/app/virtual-classes/")({
  head: () => ({
    meta: [{ title: tr("ws23.vci.1") }, { name: "description", content: tr("ws23.vci.2") }],
  }),
  component: Page,
});

function Page() {
  const t = useT();
  const { active } = useSession();
  if (!active || !NAV_BY_ROLE[active.role].includes("virtual")) return <ForbiddenState />;
  if (!active.schoolId) return <EmptyState title={t("ws23.vci.3")} hint={t("ws23.vci.4")} />;
  const manage = active.role === "principal" || active.role === "org_owner";
  return (
    <>
      <PageHeader title={t("ws23.vci.5")} desc={t("ws23.vci.6")} />
      <VirtualClasses
        school={active.schoolId}
        canManage={manage}
        isStudent={active.role === "student"}
      />
    </>
  );
}
