import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/bank/notify/$token")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const s = await import("@/lib/banking/connections.server");
        const { receiveBankNotification } = await import("@/lib/banking/notification-handler.server");
        return receiveBankNotification(request, params.token, request.headers.get("cf-connecting-ip"), await s.serverEnvironment(), s.adminRpc);
      },
    },
  },
});
