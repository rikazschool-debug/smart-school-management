import { createHash } from "node:crypto";
import { verifyOAuthState, WafeqError } from "./wafeq";
import { oauthMessage } from "./wafeq-oauth-result";
import { wafeqOAuthRedirectUri } from "./wafeq-oauth";
import {
  connectionRead,
  oauthToken,
  testConnection,
  wafeqSecret,
  type RpcClient,
} from "./wafeq.server";

type Row = Record<string, unknown>;
type Dependencies = {
  rpc: RpcClient["rpc"];
  secret: typeof wafeqSecret;
  token: typeof oauthToken;
  test: typeof testConnection;
};
function destination(origin: string, connection: string, result: string) {
  const query = new URLSearchParams({
    tab: "services",
    svc: "wafeq",
    wf_tab: "connection",
    wf_connection: connection,
    oauth: result,
  });
  return `${origin}/app/integrations?${query}`;
}
function failure(origin: string, connection: string, code: string) {
  // Only fixed messages and a locally constructed, escaped URL appear in HTML.
  const href = destination(origin, connection, code)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
  console.warn("[wafeq.oauth.callback]", {
    connection: connection || null,
    result: code,
  });
  return new Response(
    `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>تعذر إكمال تفويض وافق</title><body><main><h1>تعذر إكمال تفويض وافق</h1><p role="alert">${oauthMessage(code)}</p><a href="${href}">العودة إلى إعدادات اتصال وافق</a></main></body></html>`,
    {
      status: 400,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      },
    },
  );
}

/** Cookie + one-use DB state bind the callback to its initiating owner and revision. */
export async function handleWafeqOAuthCallback(
  request: Request,
  browserState: string,
  injected?: Dependencies,
) {
  const url = new URL(request.url),
    origin = url.origin;
  const state = url.searchParams.get("state") ?? "",
    code = url.searchParams.get("code") ?? "";
  if (
    ["state", "code", "error"].some((k) => url.searchParams.getAll(k).length > 1) ||
    (url.searchParams.has("code") && url.searchParams.has("error"))
  )
    return failure(origin, "", "invalid_callback");
  if (!state || state.length > 500) return failure(origin, "", "invalid_callback");
  if (!verifyOAuthState(browserState, state)) return failure(origin, "", "invalid_state");
  let connection = "",
    stage = "invalid_state";
  try {
    let deps = injected;
    if (!deps) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const client = supabaseAdmin as unknown as RpcClient;
      deps = {
        rpc: (fn, args) => client.rpc(fn, args),
        secret: wafeqSecret,
        token: oauthToken,
        test: testConnection,
      };
    }
    const consumed = await deps.rpc("_wf_oauth_consume", {
      _state_hash: createHash("sha256").update(state).digest("hex"),
    });
    if (
      consumed.error ||
      !consumed.data ||
      typeof consumed.data !== "object" ||
      Array.isArray(consumed.data)
    )
      throw new Error(stage);
    const pending = consumed.data as Row;
    connection = String(pending["connection_id"] ?? "");
    if (url.searchParams.get("error"))
      return failure(
        origin,
        connection,
        url.searchParams.get("error") === "access_denied" ? "access_denied" : "oauth_failed",
      );
    if (!code || code.length > 4000) return failure(origin, connection, "invalid_callback");
    stage = "unapproved_callback";
    const secret = await deps.secret(connection);
    const approval = connectionRead(secret, connection, "oauth");
    if (
      approval.origin !== origin ||
      secret["revision"] !== pending["revision"] ||
      !pending["org_id"] ||
      secret["org_id"] !== pending["org_id"] ||
      !pending["approval_id"] ||
      pending["approval_id"] !== approval.id
    )
      throw new Error(stage);
    stage = "token_failed";
    const tokens = await deps.token(
      "/oauth/token/",
      String(pending["oauth_client_id"] ?? ""),
      String(pending["client_secret"] ?? ""),
      {
        grant_type: "authorization_code",
        client_id: String(pending["oauth_client_id"] ?? ""),
        code,
        redirect_uri: wafeqOAuthRedirectUri(approval.origin),
        code_verifier: String(pending["code_verifier"] ?? ""),
      },
    );
    stage = "incomplete_token";
    if (
      typeof tokens["access_token"] !== "string" ||
      !tokens["access_token"] ||
      typeof tokens["refresh_token"] !== "string" ||
      !tokens["refresh_token"] ||
      (tokens["token_type"] && String(tokens["token_type"]).toLowerCase() !== "bearer")
    )
      throw new Error(stage);
    stage = "store_failed";
    const stored = await deps.rpc("_wf_oauth_complete", {
      _actor: pending["actor"],
      _connection: connection,
      _revision: pending["revision"],
      _generation: pending["generation"],
      _approval_id: pending["approval_id"],
      _tokens: tokens,
    });
    if (stored.error) throw new Error(stage);
    // Storing tokens is not a verified organization. Discovery remains GET-only,
    // and an unapproved organization still needs the owner's explicit approval.
    stage = "discovery_failed";
    const tested = await deps.test(String(pending["actor"]), connection);
    if (
      !tested.ok &&
      !tested.requiresOrganization &&
      !("noOrganizations" in tested && tested.noOrganizations)
    )
      return failure(origin, connection, stage);
    const result = tested.ok
      ? "connected"
      : "noOrganizations" in tested && tested.noOrganizations
        ? "no_organizations"
        : "select_organization";
    console.info("[wafeq.oauth.callback]", { connection, result });
    return new Response(null, {
      status: 302,
      headers: {
        Location: destination(origin, connection, result),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    const name = error && typeof error === "object" && "name" in error ? error.name : "";
    if (
      stage === "token_failed" &&
      (name === "TimeoutError" ||
        name === "AbortError" ||
        (error instanceof WafeqError && error.code === "timeout"))
    )
      stage = "token_timeout";
    return failure(origin, connection, stage);
  }
}
