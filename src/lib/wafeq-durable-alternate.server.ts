import { integrationOrigins } from "./integration-origins";
/** Durable test provider. SQL commits documents, replay identities and faults together.
 * No outgoing HTTP and no ordinary-provider fallback. Each call reauthorizes its actor. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isConnectionTestBackend } from "./connection-test-policy";
import type { JsonRow } from "./wafeq/financial";

export function createDurableWafeqAlternateFetch(
  secret: JsonRow,
  actor: string,
): typeof fetch | null {
  if (
    typeof secret["api_key"] !== "string" ||
    !/^synthetic_[A-Za-z0-9_-]+$/.test(secret["api_key"])
  )
    return null;
  if (
    !isConnectionTestBackend(process.env["SUPABASE_URL"]) ||
    secret["auth_method"] !== "api_key" ||
    !actor
  )
    throw new Error("synthetic_provider_unavailable");
  const connection = secret["connection_id"] ?? secret["id"];
  if (typeof connection !== "string" || typeof secret["org_id"] !== "string")
    throw new Error("synthetic_scope_required");
  return async (input, init) => {
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
      throw new Error("synthetic_provider_unavailable");
    const request = new Request(input, init),
      url = new URL(request.url);
    const path = /^\/v1\/([a-z-]+)\/(?:([A-Za-z0-9_-]{1,200})\/)?$/.exec(url.pathname);
    if (
      url.origin !== integrationOrigins.wafeqApi ||
      !path ||
      url.username ||
      url.password ||
      url.hash ||
      /%|\\/.test(url.pathname)
    )
      throw new Error("unsafe_synthetic_url");
    if (
      request.headers.get("Authorization") !== `Api-Key ${secret["api_key"]}` ||
      request.headers.get("X-Wafeq-Organization") !== secret["wafeq_organization_id"]
    )
      throw new Error("synthetic_scope_required");
    const payload =
      request.method === "GET"
        ? Object.fromEntries(url.searchParams)
        : ((await request.json()) as JsonRow);
    const result = await supabaseAdmin.rpc("_wf_alt_request", {
      _actor: actor,
      _org: secret["org_id"],
      _connection: connection,
      _organization: secret["wafeq_organization_id"],
      _resource: path[1],
      _method: request.method,
      _id: path[2] ?? null,
      _payload: payload,
      _token:
        request.headers.get("X-Wafeq-Idempotency-Key") ?? request.headers.get("Idempotency-Key"),
      _offset: Number(url.searchParams.get("offset") ?? 0),
      _limit: Number(url.searchParams.get("limit") ?? 100),
    } as never);
    if (result.error) throw new Error("durable_synthetic_request_failed");
    const response = result.data as JsonRow;
    if (response["lost"] === true)
      throw new TypeError("Synthetic response lost after durable commit");
    const body = response["body"];
    if (request.method === "GET" && !path[2] && body && typeof body === "object") {
      const page = body as JsonRow,
        limit = Number(url.searchParams.get("limit") ?? 100),
        offset = Number(url.searchParams.get("offset") ?? 0);
      const next = new URL(url);
      next.searchParams.set("offset", String(offset + limit));
      page["next"] = offset + limit < Number(page["count"]) ? next.href : null;
      page["previous"] = null;
    }
    return new Response(JSON.stringify(body), {
      status: Number(response["status"]),
      headers: {
        "Content-Type": "application/json",
        ...(response["retry"] ? { "Retry-After": String(response["retry"]) } : {}),
      },
    });
  };
}
