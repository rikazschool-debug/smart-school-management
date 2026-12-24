import { createFileRoute } from "@tanstack/react-router";
import { EducationDesk } from "@/components/education/desk";
import { t as tr } from "@/i18n";
export const Route = createFileRoute("/_authenticated/app/remedial-plans")({
  head: () => ({
    meta: [
      { title: tr("ws25.remedial.1") },
      { name: "description", content: tr("ws25.remedial.2") },
      { property: "og:title", content: tr("ws25.remedial.1") },
      { property: "og:description", content: tr("ws25.remedial.3") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <EducationDesk title={tr("ws25.remedial.4")} kinds={["student_plan", "teacher_plan"]} />
  ),
});
