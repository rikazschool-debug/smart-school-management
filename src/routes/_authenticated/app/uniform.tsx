import { createFileRoute } from "@tanstack/react-router";
import { RequireSchool } from "@/components/require-school";
import { UniformAdmin } from "@/components/uniform/admin";

export const Route = createFileRoute("/_authenticated/app/uniform")({
  head: () => ({
    meta: [
      { title: "الزي المدرسي — ركاز" },
      {
        name: "description",
        content: "إدارة الزي المدرسي وصوره ومكان شرائه وإتاحته لأولياء الأمور حسب المرحلة والصفوف.",
      },
      { property: "og:title", content: "الزي المدرسي — ركاز" },
      {
        property: "og:description",
        content: "إدارة الزي المدرسي وصوره ومكان شرائه وإتاحته لأولياء الأمور حسب المرحلة والصفوف.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  return <RequireSchool nav="uniform">{(ctx) => <UniformAdmin ctx={ctx} />}</RequireSchool>;
}
