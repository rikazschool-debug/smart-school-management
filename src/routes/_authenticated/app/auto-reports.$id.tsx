import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState } from "@/components/states";
import { AutoReportView } from "@/components/automation/auto-reports";
import { useSession } from "@/lib/session";
import { tr, useLang } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/auto-reports/$id")({
  head: () => ({
    meta: [
      { title: tr("au.rt_reports.1") },
      { name: "description", content: tr("au.rt_reports.2") },
      { property: "og:title", content: tr("au.rt_reports.1") },
      { property: "og:description", content: tr("au.rt_reports.3") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: function Page() {
    useLang();
    const { active } = useSession();
    const { id } = Route.useParams();
    if (!active) return null;
    if (!active.orgId || ["student", "guardian"].includes(active.role)) return <ForbiddenState />;
    return <AutoReportView id={id} />;
  },
});
