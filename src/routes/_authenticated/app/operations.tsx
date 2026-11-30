import { createFileRoute, Link } from "@tanstack/react-router";
import { Bus, Construction, Wrench } from "lucide-react";
import { ForbiddenState, LoadingState, PageHeader } from "@/components/states";
import { SectionLocked, useOrgSections } from "@/components/owner-portal";
import { useSession } from "@/lib/session";
import { useT, tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/operations")({
  head: () => ({ meta: [{ title: tr("ws22.rt.operations.1") }, { name: "description", content: tr("ws22.rt.operations.2") }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const t = useT();
  const { active } = useSession();
  const s = useOrgSections(active?.orgId ?? null);
  if (!active) return null;
  if (active.role !== "org_owner") return <ForbiddenState />;
  return (
    <>
      <PageHeader title={t("ws22.rt.operations.3")} desc={t("ws22.rt.operations.4")} />
      {s.isLoading ? <LoadingState /> : s.data?.operations?.["enabled"] === false ? <SectionLocked /> : (
        <div className="grid gap-4 md:grid-cols-3">
          <Link to="/app/transport" className="flex items-start gap-4 rounded-2xl border border-dashed bg-card p-5 transition-colors hover:bg-muted/30">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><Construction className="size-6" /></span>
            <span><span className="block font-bold">{t("ws22.rt.operations.5")} <span className="text-xs font-normal text-muted-foreground">{t("ws22.rt.operations.6")}</span></span>
              <span className="mt-1 block text-sm text-muted-foreground">{t("ws22.rt.operations.7")}</span></span>
          </Link>
          <Link to="/app/maintenance" className="flex items-start gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-muted/30">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-secondary text-primary"><Wrench className="size-6" /></span>
            <span><span className="block font-bold">{t("ws22.mt.page.1")}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{t("ws22.rt.operations.8")}</span></span>
          </Link>
          <Link to="/app/bus-maintenance" className="flex items-start gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-muted/30">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-secondary text-primary"><Bus className="size-6" /></span>
            <span><span className="block font-bold">{t("ws22.mt.page.3")}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{t("ws22.rt.operations.9")}</span></span>
          </Link>
        </div>
      )}
    </>
  );
}
