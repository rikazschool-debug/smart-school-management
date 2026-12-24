import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/payments/cpay-test/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const { cpayTestWebhook } = await import("@/lib/cpay-test.server");
          const { cpayReceiverInquiry, cpayReceiverSettings } =
            await import("@/lib/cpay-management.server");
          return await cpayTestWebhook(request, await cpayReceiverSettings(), cpayReceiverInquiry);
        } catch {
          return new Response("C-Pay test receiver unavailable", {
            status: 403,
          });
        }
      },
    },
  },
});
