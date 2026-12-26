import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/payments/cpay-test/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const { sandboxReceiver } = await import("@/lib/cpay-management.server");
          return await sandboxReceiver(request);
        } catch {
          return new Response("C-Pay test receiver unavailable", {
            status: 403,
          });
        }
      },
    },
  },
});
