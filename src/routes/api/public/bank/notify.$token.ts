import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/bank/notify/$token")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const reply = (status: number, body: Record<string, unknown>, extra: Record<string, string> = {}) =>
          new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });
        const refuse = (status = 401) => reply(status, { status: "refused" }, status === 503 ? { "Retry-After": "300" } : {});
        if (!/^[0-9a-f-]{36}$/i.test(params.token)) return refuse();
        const s = await import("@/lib/banking/connections.server");
        const inbound = await import("@/lib/banking/inbound");
        const ip = request.headers.get("cf-connecting-ip");
        const declared = Number(request.headers.get("content-length") ?? "0");
        if (declared > inbound.MAX_NOTIFICATION_BYTES) return refuse(413);
        let target: { connection_id: string; bank_code: string; environment: "test" | "production"; paused: boolean; inbound: string[]; key: string | null } | null;
        try { target = await s.adminRpc("_bank_notify_lookup", { _token: params.token }); } catch { return refuse(500); }
        if (!target?.key) return refuse();
        const conn = target.connection_id;
        const log = async (reason: string, sha: string | null, bytes: number) => { await s.adminRpc("_bank_notify_reject", { _conn: conn, _reason: reason, _sha: sha, _bytes: bytes, _ip: ip }).catch(() => undefined); };
        const raw = await request.text();
        const bytes = new TextEncoder().encode(raw).length;
        if (bytes > inbound.MAX_NOTIFICATION_BYTES) { await log("body_too_large", null, bytes); return refuse(413); }
        if ((await s.serverEnvironment()) !== target.environment) { await log("environment_refused", null, bytes); return refuse(); }
        const { ipAllowed } = await import("@/lib/banking/ip");
        if (!ipAllowed(ip, target.inbound ?? [])) { await log("ip_refused", null, bytes); return refuse(403); }
        const { adapterFor } = await import("@/lib/banking/adapters");
        const adapter = adapterFor(target.bank_code);
        const shape = inbound.inspectBody(request.headers.get("content-type"), raw, adapter.notificationFormats);
        if ("reason" in shape) { await log(shape.reason, null, bytes); return refuse(shape.status); }
        const { sha256Hex } = await import("@/lib/banking/connection-crypto");
        const sha = await sha256Hex(raw);
        // Signature first, on the exact received bytes; only then is the body normalized.
        let verified;
        try { verified = await adapter.verifyNotification({ headers: request.headers, raw, key: target.key, now: Date.now() }); }
        catch (e) {
          const code = (e as { code?: string }).code;
          await log(code === "invalid_payload" ? "invalid_payload" : code === "not_configured" ? "adapter_pending" : "auth_failed", sha, bytes);
          return refuse(code === "invalid_payload" ? 422 : 401);
        }
        if (target.paused) { await log("paused", sha, bytes); return refuse(503); }
        const { toNotifyPayload } = await import("@/lib/banking/normalize");
        try {
          // One database transaction saves the delivery and every transaction; success is acknowledged only after it commits.
          const result = await s.adminRpc<{ status: string; created: number; duplicates: number; review: number; reversals: number }>("_bank_notify_ingest",
            { _conn: conn, _delivery: verified.deliveryId, _sha: sha, _bytes: bytes, _ip: ip, _txns: verified.txns.map(toNotifyPayload) });
          return reply(200, { status: result.status, created: result.created, duplicates: result.duplicates, review: result.review, reversals: result.reversals });
        } catch (e) {
          const r = inbound.ingestRefusal(e instanceof Error ? e.message : "");
          await log(r.reason, sha, bytes);
          return refuse(r.status);
        }
      },
    },
  },
});
