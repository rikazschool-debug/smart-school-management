import { createFileRoute, notFound } from "@tanstack/react-router";
import { isConnectionTestClient } from "@/lib/connection-test-policy";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/text-edit-test")({
  beforeLoad: () => {
    if (!isConnectionTestClient()) throw notFound();
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      queryOptions({
        queryKey: ["site-text", "text_edit_test"],
        queryFn: async () => {
          const { data, error } = await supabase
            .from("site_texts")
            .select("value")
            .eq("key", "text_edit_test")
            .single();
          if (error) throw error;
          return data.value;
        },
      }),
    ),
  errorComponent: () => <p role="alert">Unable to load page text.</p>,
  notFoundComponent: () => <p>Page not found.</p>,
  head: () => ({
    meta: [
      { title: "Text edit test" },
      { name: "description", content: "Standalone text editing test page." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Text edit test" },
      {
        property: "og:description",
        content: "Standalone text editing test page.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

// Standalone direct-only route. No navigation links point here.
function Index() {
  const text = Route.useLoaderData();
  return (
    <main className="flex min-h-screen w-full items-center justify-center px-4">
      <p className="text-[60px] leading-[60px] font-bold" dir="ltr">
        {text}
      </p>
    </main>
  );
}
