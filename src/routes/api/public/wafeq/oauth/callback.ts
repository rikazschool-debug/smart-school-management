import { createFileRoute } from "@tanstack/react-router";
import { createHash } from "node:crypto";
import { getCookie, deleteCookie } from "@tanstack/react-start/server";
import { verifyOAuthState } from "@/lib/wafeq";

function redirect(origin: string, connection: string, error?: string) {
  const q = new URLSearchParams({ tab: "services", svc: "wafeq", wf_connection: connection });
  if (error) q.set("oauth", error);
  return new Response(null, { status: 302, headers: { Location: `${origin}/app/integrations?${q}` } });
}
export const Route = createFileRoute("/api/public/wafeq/oauth/callback")({
  server: { handlers: { GET: async ({ request }) => {
    const url = new URL(request.url), origin = url.origin;
    const state = url.searchParams.get("state") ?? "", code = url.searchParams.get("code") ?? "";
    if (!state || !code || state.length > 500 || code.length > 4000) return redirect(origin, "", "invalid_callback");
    const browserState = getCookie("wf_oauth_state") ?? "";
    deleteCookie("wf_oauth_state", { path: "/api/public/wafeq/oauth/callback" });
    if (!verifyOAuthState(browserState, state)) return redirect(origin, "", "invalid_state");
    let connection = "";
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const stateHash = createHash("sha256").update(state).digest("hex");
      const consumed = await supabaseAdmin.rpc("_wf_oauth_consume" as never, { _state_hash: stateHash } as never);
      if (consumed.error) throw new Error("invalid_state");
      const pending = consumed.data as unknown as Record<string, unknown>;
      connection = String(pending["connection_id"] ?? "");
      const s = await import("@/lib/wafeq.server");
      const secret = await s.wafeqSecret(connection);
      const approval = s.approvedRead(secret, connection, 'oauth');
      if (approval.origin !== origin || secret['revision'] !== pending['revision']) throw new Error('unapproved_callback');
      const tokens = await s.oauthToken("/oauth/token/", String(pending["oauth_client_id"] ?? ""), String(pending["client_secret"] ?? ""), {
        grant_type: "authorization_code", client_id: String(pending["oauth_client_id"] ?? ""), code, redirect_uri: `${origin}/api/public/wafeq/oauth/callback`, code_verifier: String(pending["code_verifier"] ?? ""),
      });
      if (!tokens["access_token"] || !tokens["refresh_token"]) throw new Error("incomplete_token");
      const stored = await supabaseAdmin.rpc("_wf_oauth_complete" as never, { _actor: pending["actor"], _connection: connection, _revision: pending["revision"], _generation: pending["generation"], _approval_id: pending["approval_id"], _tokens: tokens } as never);
      if (stored.error) throw new Error("store_failed");
      return redirect(origin, connection);
    } catch {
      return redirect(origin, connection, "oauth_failed");
    }
  } } },
});
