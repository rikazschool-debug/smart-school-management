import { createFileRoute } from "@tanstack/react-router";

/**
 * Recording proxy. The browser never sees Maqsam URLs or keys: it gets a short-lived token from mq_rec_ticket (permission-checked
 * and logged), and this route re-checks the right at consume time (_mq_rec_consume) before streaming the MP3.
 */
export const Route = createFileRoute("/api/public/maqsam/recording")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const tokens = new URL(request.url).searchParams.getAll("t");
        const t = tokens.length === 1 ? (tokens[0] ?? "") : "";
        if (!/^[0-9a-f]{48}$/.test(t)) return new Response("bad request", { status: 400 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const r = await supabaseAdmin.rpc("_mq_rec_consume" as never, { _token: t } as never);
        const d = r.data as unknown as {
          ok: boolean;
          ext_id?: number;
          mode?: string;
          base?: string;
          org?: string;
        } | null;
        if (r.error || !d?.ok) return new Response("forbidden", { status: 403 });
        const { orgCreds } = await import("@/lib/maqsam-creds.server");
        const cr = d.org ? await orgCreds(d.org) : null;
        if (!cr) return new Response("unavailable", { status: 503 });
        const up = await fetch(`https://api.${cr.base}/v1/recording/${d.ext_id}`, {
          headers: { Authorization: cr.auth },
          redirect: "error",
        });
        if (up.status === 404)
          return new Response("التسجيل غير متاح لهذه المكالمة", {
            status: 404,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        if (!up.ok || !up.body)
          return new Response("تعذّر جلب التسجيل", {
            status: 502,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        const h = new Headers({
          "Content-Type": "audio/mpeg",
          "Cache-Control": "private, no-store",
        });
        const len = up.headers.get("content-length");
        if (len) h.set("Content-Length", len);
        if (d.mode === "download")
          h.set("Content-Disposition", `attachment; filename="call-${d.ext_id}.mp3"`);
        return new Response(up.body, { status: 200, headers: h });
      },
    },
  },
});
