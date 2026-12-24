import { createFileRoute } from "@tanstack/react-router";
import { getCookie, deleteCookie } from "@tanstack/react-start/server";
import { handleWafeqOAuthCallback } from "@/lib/wafeq-oauth-callback.server";
export const Route = createFileRoute("/api/public/wafeq/oauth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const browserState = getCookie("wf_oauth_state") ?? "";
        deleteCookie("wf_oauth_state", {
          path: "/api/public/wafeq/oauth/callback",
        });
        return handleWafeqOAuthCallback(request, browserState);
      },
    },
  },
});
