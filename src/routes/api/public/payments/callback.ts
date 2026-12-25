import { createFileRoute } from "@tanstack/react-router";

const UUID = /^[a-f0-9-]{36}$/i;
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

export const Route = createFileRoute("/api/public/payments/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (new URL(request.url).searchParams.has("cpay")) {
          const { liveCpayReceiver } = await import("@/lib/cpay-live.server");
          return liveCpayReceiver(request);
        }
        const url = new URL(request.url);
        const gatewayId = url.searchParams.get("gateway") ?? "";
        const requestId = url.searchParams.get("request") ?? "";
        const returnKey = url.searchParams.get("state") ?? "";
        if (!UUID.test(gatewayId) || !UUID.test(requestId) || !UUID.test(returnKey)) {
          return new Response("Invalid payment return", {
            status: 400,
            headers,
          });
        }
        try {
          const payments = await import("@/lib/payment-gateway.server");
          payments.paymentEnvironment();
          const saved = await payments.paymentRequest(requestId);
          if (saved.gateway_id !== gatewayId || saved.request_key !== returnKey) {
            return new Response("Invalid payment return", {
              status: 400,
              headers,
            });
          }
          // A browser return is not evidence of payment. Only the signed webhook
          // or authenticated server-side query may call the canonical confirmer.
          return new Response(null, {
            status: 303,
            headers: { ...headers, Location: "/app/family-finance" },
          });
        } catch {
          return new Response("Payment return unavailable", {
            status: 400,
            headers,
          });
        }
      },
      POST: async () =>
        new Response("Use the signed payment webhook", {
          status: 405,
          headers: { ...headers, Allow: "GET" },
        }),
    },
  },
});
