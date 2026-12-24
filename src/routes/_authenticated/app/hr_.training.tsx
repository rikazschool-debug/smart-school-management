import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, GraduationCap, Star, UserRoundPlus } from "lucide-react";
import { HrPageTop } from "@/components/hr/navigation";
import { EmptyState, LoadingState, PageHeader, Section } from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { useSession } from "@/lib/session";
import { useHrMe } from "@/components/hr/shared";
import { PdHours } from "@/components/hr/pd-hours";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/hr_/training")({
  head: () => ({
    meta: [
      { title: "التدريب والتطوير — ركاز" },
      {
        name: "description",
        content: "البرامج التدريبية وإدارة المدربين الضيوف ضمن الموارد البشرية.",
      },
      { property: "og:title", content: "التدريب والتطوير — ركاز" },
      {
        property: "og:description",
        content: "التدريب والتطوير في الموارد البشرية.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  const t = useT();
  const { active } = useSession();
  const me = useHrMe(active?.orgId ?? null);
  if (!active) return null;
  if (me.isLoading) return <LoadingState />;
  if (me.data && !me.data.enabled) return <SectionLocked />;
  return (
    <>
      <HrPageTop title={t("hr.tr.title")} desc={t("hr.tr.desc")} />
      <Section title={t("hr.tr.now")}>
        <div className="grid gap-3 md:grid-cols-2">
          <Link
            to="/app/evaluation"
            search={{ tab: "summary" }}
            className="flex items-start gap-3 rounded-xl border bg-card p-4 hover:border-primary"
          >
            <Star className="mt-0.5 size-5 text-primary" />
            <span>
              <span className="block font-bold">{t("hr.tr.evalTitle")}</span>
              <span className="text-sm text-muted-foreground">{t("hr.tr.evalDesc")}</span>
            </span>
          </Link>
          <Link
            to="/app/hr/performance"
            className="flex items-start gap-3 rounded-xl border bg-card p-4 hover:border-primary"
          >
            <GraduationCap className="mt-0.5 size-5 text-primary" />
            <span>
              <span className="block font-bold">{t("hr.tr.perfTitle")}</span>
              <span className="text-sm text-muted-foreground">{t("hr.tr.perfDesc")}</span>
            </span>
          </Link>
        </div>
      </Section>
      <Section title={t("hr.tr.pdHours")} className="mt-6">
        {active.orgId ? <PdHours org={active.orgId} /> : null}
      </Section>
      <Section title={t("hr.tr.next")} className="mt-6">
        <EmptyState title={t("hr.tr.emptyTitle")} hint={t("hr.tr.emptyHint")} />
        <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
          <UserRoundPlus className="size-3" />
          {t("hr.tr.noStats")}
        </p>
      </Section>
    </>
  );
}
