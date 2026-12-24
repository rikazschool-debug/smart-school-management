import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenState } from "@/components/states";
import { AutoReportsList } from "@/components/automation/auto-reports";
import { useSession } from "@/lib/session";
import { tr, useLang } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/auto-reports/")({
  head: () => ({
    meta: [
      { title: tr("au.rt_reports.4") },
      { name: "description", content: tr("au.rt_reports.5") },
      { property: "og:title", content: tr("au.rt_reports.4") },
      { property: "og:description", content: tr("au.rt_reports.6") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: function Page() {
    useLang();
    const { active } = useSession();
    if (!active) return null;
    if (!active.orgId || ["student", "guardian"].includes(active.role)) return <ForbiddenState />;
    return <AutoReportsList orgId={active.orgId} />;
  },
});
