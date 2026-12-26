import { integrationOrigins } from "./integration-origins";
/** Server-only, in-memory test transport. Never forwards requests or delivers webhooks.
 * Call only with a decrypted service-side connection row, never browser input.
 * Suffixes: __restricted_webhook, __rate_limit, __lost_response, __oauth_expired.
 * Faults except permission/expiry fire once per connection+organization.
 */
import { createHash, randomBytes } from "node:crypto";
import { isConnectionTestBackend } from "./connection-test-policy";
type Row = Record<string, unknown>;
type State = {
  rows: Map<string, Map<string, Row>>;
  secrets: Map<string, string>;
  replay: Map<string, { fingerprint: string; status: number; body: unknown }>;
  faults: Set<string>;
  sequence: number;
};
const states = new Map<string, State>();
const ledger: { method: string; resource: string; status: number | "lost" }[] = [];
const base = integrationOrigins.wafeqApi;
const references = new Set(["branches", "accounts", "bank-accounts", "cost-centers", "tax-rates"]);
const writable = new Set([
  "contacts",
  "items",
  "invoices",
  "simplified-invoices",
  "payments",
  "credit-notes",
  "invoice-credit-notes",
  "debit-notes",
  "bill-debit-notes",
  "bills",
  "expenses",
  "purchase-orders",
  "manual-journals",
]);
const resourceKinds: Record<string, string> = {
  contacts: "contact",
  items: "item",
  invoices: "invoice",
  "simplified-invoices": "simplified",
  payments: "payment",
  "credit-notes": "credit",
  "invoice-credit-notes": "credit",
  "debit-notes": "debit",
  "bill-debit-notes": "debit",
  bills: "bill",
  expenses: "expense",
  "purchase-orders": "purchaseOrder",
  "manual-journals": "journal",
};
const topics = [
  "invoice.created",
  "invoice.updated",
  "payment.created",
  "credit_note.created",
  "bill.created",
];
function guard() {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("wafeq_test_backend_required");
}
export function getWafeqAlternateLedger() {
  guard();
  return ledger.map((entry) => ({ ...entry }));
}
/** Read-only synthetic document evidence; webhook secrets and replay keys are never returned. */
export function getWafeqAlternateDocuments(
  connection: string,
  tenant: string,
  organization = "synthetic-organization",
) {
  guard();
  const state = states.get(JSON.stringify([tenant, connection, organization]));
  if (!state) return [] as { resource: string; document: Row }[];
  return [...state.rows.entries()]
    .filter(([resource]) => resource !== "webhook-endpoints")
    .flatMap(([resource, rows]) =>
      [...rows.values()].map((document) => ({
        resource,
        document: structuredClone(document),
      })),
    );
}
export function resetWafeqAlternateForTests() {
  guard();
  if (process.env["NODE_ENV"] !== "test") throw new Error("test_only");
  states.clear();
  ledger.length = 0;
}
/** Null means disabled, NOT permission to fall back for a synthetic credential. */
export function createWafeqAlternateFetch(secret: Readonly<Row>): typeof fetch | null {
  if (
    !isConnectionTestBackend(process.env["SUPABASE_URL"]) ||
    secret["auth_method"] !== "api_key" ||
    typeof secret["api_key"] !== "string" ||
    !/^synthetic_[A-Za-z0-9_-]+$/.test(secret["api_key"])
  )
    return null;
  const key = secret["api_key"],
    connection = secret["connection_id"] ?? secret["id"],
    tenant = secret["org_id"];
  if (typeof connection !== "string" || !connection || typeof tenant !== "string" || !tenant)
    throw new Error("synthetic_scope_required");
  const selected =
    typeof secret["wafeq_organization_id"] === "string" && secret["wafeq_organization_id"]
      ? secret["wafeq_organization_id"]
      : "synthetic-organization";
  const organization = {
    id: selected,
    name: "Synthetic Test Organization",
    currency: "SAR",
    country: "SA",
  };
  return async (input, init) => {
    guard();
    const request = new Request(input, init),
      url = new URL(request.url),
      method = request.method;
    if (
      url.origin !== base ||
      url.username ||
      url.password ||
      url.hash ||
      /%|\\/.test(url.pathname)
    )
      throw new Error("unsafe_synthetic_url");
    const match = /^\/v1\/([a-z-]+)\/(?:([A-Za-z0-9_-]{1,200})\/(?:([a-z-]+)\/)?)?$/.exec(
      url.pathname,
    );
    const resource = match?.[1] ?? "unsupported",
      id = match?.[2],
      action = match?.[3];
    const reply = (status: number, body: unknown = null, headers?: HeadersInit) => {
      ledger.push({
        method,
        resource:
          references.has(resource) ||
          writable.has(resource) ||
          ["organizations", "organization", "webhook-endpoints"].includes(resource)
            ? resource
            : "unsupported",
        status,
      });
      if (ledger.length > 1000) ledger.shift();
      return new Response(status === 204 ? null : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", ...headers },
      });
    };
    if (!match) return reply(404, { detail: "Not found" });
    if (request.headers.get("Authorization") !== `Api-Key ${key}`)
      return reply(401, { detail: "Invalid credentials" });
    if (key.endsWith("__oauth_expired")) return reply(401, { detail: "Token expired" });
    const org = request.headers.get("X-Wafeq-Organization");
    if (org && org !== selected) return reply(403, { detail: "Organization unavailable" });
    if (!org && resource !== "organizations")
      return reply(400, { detail: "Organization required" });
    const scope = JSON.stringify([tenant, connection, selected]);
    let state = states.get(scope);
    if (!state) {
      state = {
        rows: new Map(),
        secrets: new Map(),
        replay: new Map(),
        faults: new Set(),
        sequence: 0,
      };
      states.set(scope, state);
    }
    if (key.endsWith("__rate_limit") && !state.faults.has("rate")) {
      state.faults.add("rate");
      return reply(429, { detail: "Throttled" }, { "Retry-After": "2" });
    }
    const page = (rows: unknown[]) => {
      const limit = Number(url.searchParams.get("limit") ?? 2),
        offset = Number(url.searchParams.get("offset") ?? 0);
      if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > 10000
      )
        return reply(400, { detail: "Invalid pagination" });
      const link = (n: number) => {
        const u = new URL(url);
        u.searchParams.set("limit", String(limit));
        u.searchParams.set("offset", String(n));
        return u.href;
      };
      return reply(200, {
        count: rows.length,
        next: offset + limit < rows.length ? link(offset + limit) : null,
        previous: offset ? link(Math.max(0, offset - limit)) : null,
        results: rows.slice(offset, offset + limit),
      });
    };
    if (method === "GET" && !id && resource === "organizations") return page([organization]);
    if (method === "GET" && !id && resource === "organization") return reply(200, organization);
    if (references.has(resource)) {
      const rows = Array.from({ length: 3 }, (_, n) => ({
        id: `synthetic-${resource}-${n + 1}`,
        name: `Synthetic ${resource} ${n + 1}`,
        currency: "SAR",
        is_active: true,
      }));
      return method !== "GET"
        ? reply(405)
        : id
          ? reply(rows.some((r) => r.id === id) ? 200 : 404, rows.find((r) => r.id === id) ?? null)
          : page(rows);
    }
    const webhook = resource === "webhook-endpoints";
    if (!webhook && !writable.has(resource)) return reply(404);
    if (webhook && key.endsWith("__restricted_webhook"))
      return reply(403, { detail: "Webhook permission required" });
    if (webhook && id === "topics" && method === "GET" && !action) return page(topics);
    let rows = state.rows.get(resource);
    if (!rows) {
      rows = new Map();
      state.rows.set(resource, rows);
    }
    const current = id ? rows.get(id) : undefined;
    if (webhook && current && method === "POST" && action === "reveal-secret")
      return reply(200, { signing_secret: state.secrets.get(id!) });
    if (webhook && current && method === "POST" && action === "test")
      return reply(202, { accepted: true, synthetic: true });
    if (action) return reply(404);
    if (method === "GET")
      return id
        ? reply(current ? 200 : 404, current ?? null)
        : page(
            [...rows.values()].filter((r) =>
              ["external_id", "is_customer", "is_supplier"].every(
                (field) =>
                  !url.searchParams.has(field) || String(r[field]) === url.searchParams.get(field),
              ),
            ),
          );
    if (!["POST", "PATCH", "PUT", "DELETE"].includes(method) || (method === "POST" ? !!id : !id))
      return reply(405);
    let payload: Row = {};
    if (method !== "DELETE") {
      const text = await request.text();
      if (text.length > 100000) return reply(413);
      try {
        const value: unknown = JSON.parse(text);
        if (!value || typeof value !== "object" || Array.isArray(value)) return reply(400);
        payload = value as Row;
      } catch {
        return reply(400);
      }
    }
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([method, url.pathname, payload]))
      .digest("hex");
    const token =
      request.headers.get("X-Wafeq-Idempotency-Key") ?? request.headers.get("Idempotency-Key");
    const replayKey = token ? createHash("sha256").update(token).digest("hex") : undefined;
    const previous = replayKey ? state.replay.get(replayKey) : undefined;
    if (previous)
      return previous.fingerprint === fingerprint
        ? reply(previous.status, previous.body)
        : reply(409, { detail: "Idempotency conflict" });
    if (method !== "POST" && !current) return reply(404);
    if (
      webhook &&
      method === "POST" &&
      (typeof payload["url"] !== "string" ||
        !Array.isArray(payload["topics"]) ||
        !payload["topics"].length ||
        !payload["topics"].every((t) => topics.includes(String(t))))
    )
      return reply(400);
    // Duplicate callback URLs are conflicts. No outbound delivery, even for test/.
    if (webhook && method === "POST" && [...rows.values()].some((r) => r["url"] === payload["url"]))
      return reply(409, { detail: "Endpoint exists" });
    const rowId = id ?? `synthetic-${++state.sequence}`;
    const body =
      method === "DELETE"
        ? null
        : {
            ...(method === "PATCH" ? current : {}),
            ...payload,
            id: rowId,
            organization_id: selected,
            _kind: resourceKinds[resource],
          };
    if (method === "DELETE") {
      rows.delete(rowId);
      state.secrets.delete(rowId);
    } else rows.set(rowId, body!);
    if (webhook && method === "POST")
      state.secrets.set(rowId, `whsec_synthetic_${randomBytes(24).toString("hex")}`);
    const status = method === "POST" ? 201 : method === "DELETE" ? 204 : 200;
    if (replayKey) state.replay.set(replayKey, { fingerprint, status, body });
    if (key.endsWith("__lost_response") && !state.faults.has("lost")) {
      state.faults.add("lost");
      ledger.push({ method, resource, status: "lost" });
      throw new TypeError("Synthetic response lost after commit");
    }
    return reply(status, body);
  };
}
