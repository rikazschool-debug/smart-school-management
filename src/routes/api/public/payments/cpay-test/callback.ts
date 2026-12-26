import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/payments/cpay-test/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const { sandboxReceiver } = await import("@/lib/cpay-management.server");
          return await sandboxReceiver(request);
        } catch {
          return new Response("C-Pay test return unavailable", {
            status: 403,
          });
        }
      },
      POST: async () =>
        new Response("Use the signed webhook", {
          status: 405,
          headers: { Allow: "GET" },
        }),
    },
  },
});
