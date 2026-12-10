import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/bank/notify/$token")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const refuse = (status = 401) => new Response(JSON.stringify({ status: "refused" }), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        try {
          if (!/^[0-9a-f-]{36}$/i.test(params.token)) return refuse();
          const raw = await request.text();
          if (raw.length > 262144) return refuse(413);
          const s = await import("@/lib/banking/connections.server");
          const target = await s.adminRpc<{ connection_id: string; bank_code: string; environment: "test" | "production"; inbound: string[]; key: string | null } | null>("_bank_notify_lookup", { _token: params.token });
          if (!target?.key) return refuse();
          if ((await s.serverEnvironment()) !== target.environment) return refuse();
          const ip = request.headers.get("cf-connecting-ip");
          const { ipAllowed } = await import("@/lib/banking/ip");
          if (!ipAllowed(ip, target.inbound ?? [])) return refuse(403);
          const { adapterFor } = await import("@/lib/banking/adapters");
          const verified = await adapterFor(target.bank_code).verifyNotification({ headers: request.headers, raw, key: target.key, now: Date.now() });
          const { sha256Hex } = await import("@/lib/banking/connection-crypto");
          const status = await s.adminRpc<string>("_bank_notify_record", { _conn: target.connection_id, _delivery: verified.deliveryId, _sha: await sha256Hex(raw), _bytes: raw.length, _ip: ip, _txns: verified.txns.length });
          return new Response(JSON.stringify({ status }), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        } catch {
          return refuse();
        }
      },
    },
  },
});
