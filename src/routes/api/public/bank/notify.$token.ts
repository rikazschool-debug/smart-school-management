import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/bank/notify/$token")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { hostedNotificationPeer } = await import("@/lib/banking/notification-transport");
        const s = await import("@/lib/banking/connections.server");
        const environment = await s.serverEnvironment();
        const peer = hostedNotificationPeer(request.headers, environment);
        if (!peer)
          return Response.json(
            { status: "unavailable" },
            { status: 503, headers: { "Retry-After": "300" } },
          );
        const { receiveBankNotification } =
          await import("@/lib/banking/notification-handler.server");
        return receiveBankNotification(request, params.token, peer, environment, s.adminRpc);
      },
    },
  },
});
