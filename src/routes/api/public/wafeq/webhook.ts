import { createFileRoute } from "@tanstack/react-router";
import { wafeqReceiverConnection } from "@/lib/integration-origins";
import { createHash } from "node:crypto";
import { z } from "zod";
import { verifyWebhook, readWebhookBody, WafeqError } from "@/lib/wafeq";

const eventSchema = z
  .object({
    id: z.string().min(1).max(200),
    event_type: z.string().min(1).max(200),
    created_at: z.string().max(100),
    organization_id: z
      .union([z.string(), z.number()])
      .nullable()
      .transform((x) => (x === null ? null : String(x))),
  })
  .passthrough();
export const Route = createFileRoute("/api/public/wafeq/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const connection = wafeqReceiverConnection(new URL(request.url).searchParams);
        if (!connection) return new Response(null, { status: 404 });
        let raw: string;
        try {
          raw = await readWebhookBody(request);
        } catch (error) {
          return new Response(null, {
            status: error instanceof WafeqError && error.code === "body_too_large" ? 413 : 400,
          });
        }
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const secretResult = await supabaseAdmin.rpc(
            "_wf_webhook_context" as never,
            { _connection: connection } as never,
          );
          if (secretResult.error) return new Response(null, { status: 404 });
          const signing = secretResult.data as unknown as Record<string, unknown>;
          const secret = signing["signing_secret"];
          if (typeof secret !== "string" || !secret) return new Response(null, { status: 404 });
          const id = request.headers.get("webhook-id") ?? "",
            timestamp = request.headers.get("webhook-timestamp") ?? "",
            signature = request.headers.get("webhook-signature") ?? "";
          if (!verifyWebhook({ secret, id, timestamp, signature, rawBody: raw }))
            return new Response(null, { status: 401 });
          const parsed = eventSchema.safeParse(JSON.parse(raw));
          if (!parsed.success || parsed.data.id !== id) return new Response(null, { status: 400 });
          const occurred = new Date(parsed.data.created_at);
          if (!Number.isFinite(occurred.getTime())) return new Response(null, { status: 400 });
          if (parsed.data.event_type === "webhook.test" && parsed.data.organization_id === null)
            return new Response(null, { status: 204 });
          if (parsed.data.organization_id === null) return new Response(null, { status: 400 });
          const stored = await supabaseAdmin.rpc(
            "_wf_webhook_receive_checked" as never,
            {
              _revision: signing["revision"],
              _connection: connection,
              _event_id: id,
              _organization_id: parsed.data.organization_id,
              _event_type: parsed.data.event_type,
              _occurred_at: occurred.toISOString(),
              _payload: parsed.data,
              _payload_hash: createHash("sha256").update(raw).digest("hex"),
            } as never,
          );
          if (stored.error) return new Response(null, { status: 403 });
          const reviewed = await supabaseAdmin.rpc(
            "_wf_event_review" as never,
            { _connection: connection, _event_id: id } as never,
          );
          if (reviewed.error) return new Response(null, { status: 503 });
          await supabaseAdmin.rpc(
            "_wf_sync_request" as never,
            { _connection: connection, _reason: "event" } as never,
          );
          await supabaseAdmin.rpc("_au_worker_kick" as never);
          return new Response(null, { status: 204 });
        } catch {
          return new Response(null, { status: 400 });
        }
      },
    },
  },
});
