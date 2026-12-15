import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/text-edit-test")({
  head: () => ({
    meta: [
      { title: "Text edit test" },
      { name: "description", content: "Standalone text editing test page." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Text edit test" },
      { property: "og:description", content: "Standalone text editing test page." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

// Standalone direct-only route. No navigation links point here.
function Index() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center px-4">
      <p className="text-[60px] leading-[60px] font-bold" dir="ltr" />
    </main>
  );
}
