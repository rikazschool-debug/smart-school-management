import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (new URL(request.url).searchParams.has("cpay")) {
          const { liveCpayReceiver } = await import("@/lib/cpay-live.server");
          return liveCpayReceiver(request);
        }
        try {
          const s = await import("@/lib/payment-gateway.server");
          s.paymentEnvironment();
          const { fieldValue } = await import("@/lib/payment-gateway");
          const id = new URL(request.url).searchParams.get("gateway");
          if (!id || !/^[a-f0-9-]{36}$/i.test(id))
            return new Response("Invalid gateway", { status: 400 });
          const g = await s.gateway(id);
          if (g.config.verification !== "hmac-sha256")
            return new Response("Unsupported verification", { status: 400 });
          const raw = await request.text();
          if (raw.length > 100000) return new Response("Payload too large", { status: 413 });
          if (
            !s.validSignature(
              String(g.credentials["webhook"] ?? ""),
              raw,
              request.headers.get(g.config.signatureHeader),
            )
          )
            return new Response("Invalid signature", { status: 401 });
          const body: unknown = JSON.parse(raw),
            reference = String(fieldValue(body, g.config.verifiedReferenceField) ?? "");
          if (!/^[a-f0-9-]{36}$/i.test(reference))
            return new Response("Invalid reference", { status: 400 });
          if (s.productionEnvironment()) {
            const p = await import("@/lib/payment-production.server");
            const probe = await p.productionProbe(reference);
            if (probe) {
              if (probe.gateway_id !== id)
                return new Response("Invalid reference", { status: 400 });
              await p.completeProductionProbe(reference, g.config, body);
              return new Response("OK");
            }
          }
          const r = await s.paymentRequest(reference);
          if (r.gateway_id !== id) return new Response("Invalid reference", { status: 400 });
          await s.confirm(reference, g.config, body);
          return new Response("OK");
        } catch {
          return new Response("Payment confirmation refused", { status: 400 });
        }
      },
    },
  },
});
