import { createFileRoute } from "@tanstack/react-router";
import { PropertiesPage } from "@/components/properties/page";

export const Route = createFileRoute("/_authenticated/app/properties")({
  head: () => ({
    meta: [{ title: "العقارات — ركاز" }, { name: "robots", content: "noindex" }],
  }),
  component: PropertiesPage,
});
