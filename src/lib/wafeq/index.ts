import { integrationOrigins } from "../integration-origins";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const API_BASE = integrationOrigins.wafeqApi + "/v1";
export const OAUTH_BASE = integrationOrigins.wafeqOAuth;
export const DEFAULT_TIMEOUT_MS = 15_000;
export const REFERENCE_PATHS = Object.freeze({
  organization: "/organization/",
  organizations: "/organizations/",
  branches: "/branches/",
  accounts: "/accounts/",
  bankAccounts: "/bank-accounts/",
  paymentAccounts: "/accounts/?is_payment_enabled=true",
  costCenters: "/cost-centers/",
  taxRates: "/tax-rates/",
  customers: "/contacts/?is_customer=true",
  suppliers: "/contacts/?is_supplier=true",
  items: "/items/",
  financial_settings: "/organization/",
  invoices: "/invoices/",
  payments: "/payments/",
  creditNotes: "/credit-notes/",
  debitNotes: "/debit-notes/",
  bills: "/bills/",
  expenses: "/expenses/",
  purchaseOrders: "/purchase-orders/",
  journals: "/manual-journals/",
});
export type Reference = keyof typeof REFERENCE_PATHS;
export class WafeqError extends Error {
  constructor(
    public readonly code: string,
    public readonly status?: number,
    public readonly retryAfterMs?: number,
  ) {
    super(`Wafeq: ${code}`);
    this.name = "WafeqError";
  }
}
function fail(code: string): never {
  throw new WafeqError(code);
}
function required(value: string): string {
  if (!value || /[\r\n]/.test(value)) fail("invalid_input");
  return value;
}
const paths = new Set(Object.values(REFERENCE_PATHS).map((p) => `/v1${p.split("?")[0]}`));
/** Validate before attaching credentials. Reject encoded paths and URL-normalization tricks. */
export function apiUrl(input: string, allowDocument = false): URL {
  if (
    /[\\#]/.test(input) ||
    /%/.test(input.split("?")[0] ?? "") ||
    /(^|\/)\.{1,2}(\/|$)/.test(input.split("?")[0] ?? "")
  )
    fail("unsafe_url");
  let url: URL;
  try {
    url = new URL(input, `${API_BASE}/`);
  } catch {
    return fail("unsafe_url");
  }
  const documentPath =
    allowDocument &&
    [...paths].some(
      (path) =>
        url.pathname.startsWith(path) &&
        /^[A-Za-z0-9_-]{1,200}\/$/.test(url.pathname.slice(path.length)),
    );
  if (
    url.origin !== integrationOrigins.wafeqApi ||
    url.username ||
    url.password ||
    (!paths.has(url.pathname) && !documentPath)
  )
    fail("unsafe_url");
  return url;
}
export type Auth = { kind: "apiKey" | "bearer"; value: string };
export function authHeaders(auth: Auth, organization?: string): Headers {
  if (auth.kind !== "apiKey" && auth.kind !== "bearer") fail("invalid_auth");
  const headers = new Headers({
    Authorization: `${auth.kind === "apiKey" ? "Api-Key" : "Bearer"} ${required(auth.value)}`,
    Accept: "application/json",
  });
  if (organization) headers.set("X-Wafeq-Organization", required(organization));
  return headers;
}
export function createOAuthAuthorization(
  clientId: string,
  redirectUri: string,
  scopes: readonly string[],
) {
  required(clientId);
  required(redirectUri);
  let redirect: URL;
  try {
    redirect = new URL(redirectUri);
  } catch {
    return fail("invalid_redirect");
  }
  if (
    (redirect.protocol !== "https:" &&
      !(redirect.protocol === "http:" && ["localhost", "127.0.0.1"].includes(redirect.hostname))) ||
    redirect.username ||
    redirect.password ||
    redirect.hash
  )
    fail("invalid_redirect");
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  const url = new URL("/oauth/authorize/", OAUTH_BASE);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: scopes.join(" "),
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString();
  return { url: url.toString(), state, verifier };
}
export function verifyOAuthState(expected: string, received: string): boolean {
  const a = Buffer.from(expected),
    b = Buffer.from(received);
  return a.length >= 32 && a.length === b.length && timingSafeEqual(a, b);
}
export type OAuthForm = { url: string; init: RequestInit };
function form(
  path: "/oauth/token/" | "/oauth/token/revoke/",
  values: Record<string, string>,
  clientSecret: string,
): OAuthForm {
  Object.values(values).forEach(required);
  return {
    url: `${OAUTH_BASE}${path}`,
    init: {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${values["client_id"]}:${required(clientSecret)}`).toString("base64")}`,
      },
      body: new URLSearchParams(values),
    },
  };
}
export function tokenForm(
  clientId: string,
  code: string,
  redirectUri: string,
  verifier: string,
  clientSecret: string,
): OAuthForm {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) fail("invalid_pkce");
  return form(
    "/oauth/token/",
    {
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    },
    clientSecret,
  );
}
export function refreshForm(
  clientId: string,
  refreshToken: string,
  clientSecret: string,
): OAuthForm {
  return form(
    "/oauth/token/",
    {
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refreshToken,
    },
    clientSecret,
  );
}
export function revokeForm(
  clientId: string,
  token: string,
  clientSecret: string,
  tokenType: "access_token" | "refresh_token",
): OAuthForm {
  return form(
    "/oauth/token/revoke/",
    {
      client_id: clientId,
      client_secret: clientSecret,
      token,
      token_type_hint: tokenType,
    },
    clientSecret,
  );
}
export function retryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = /^\d+(\.\d+)?$/.test(value) ? Number(value) : undefined;
  const ms = seconds === undefined ? Date.parse(value) - now : seconds * 1000;
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined;
}
export interface ClientOptions {
  fetch: typeof fetch;
  auth: Auth;
  organization?: string;
  timeoutMs?: number;
  maxBytes?: number;
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}
function bounded(value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) fail("invalid_options");
  return value;
}
async function readJson(response: Response, maxBytes: number): Promise<unknown> {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    fail("response_too_large");
  }
  if (!response.body) fail("invalid_response");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) fail("response_too_large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    return fail("invalid_json");
  }
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("invalid_response");
  return value as Record<string, unknown>;
}
/** Read-only client: no financial-write surface and no implicit global fetch. */
export function createReferenceClient(options: ClientOptions) {
  const timeout = bounded(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 1, 120_000);
  const cap = bounded(options.maxBytes ?? 2_000_000, 1, 10_000_000);
  const retries = bounded(options.retries ?? 2, 0, 3);
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  async function get(input: string, allowDocument = false): Promise<unknown> {
    const url = apiUrl(input, allowDocument);
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new WafeqError("timeout"));
        }, timeout);
      });
      let wait: number | undefined;
      let result: unknown;
      try {
        result = await Promise.race([
          deadline,
          (async () => {
            const response = await options.fetch(url.toString(), {
              method: "GET",
              redirect: "manual",
              headers: authHeaders(options.auth, options.organization),
              signal: controller.signal,
            });
            if (response.redirected || (response.status >= 300 && response.status < 400))
              fail("redirect_refused");
            if (!response.ok) {
              await response.body?.cancel();
              const delay = retryAfter(response.headers.get("Retry-After"), now());
              if ((response.status === 429 || response.status >= 500) && attempt < retries) {
                wait = delay ?? 250 * 2 ** attempt;
                // Do not retry earlier than Retry-After or hold a Worker open indefinitely.
                if (wait <= 60_000) return undefined;
              }
              throw new WafeqError("http_error", response.status, delay);
            }
            return readJson(response, cap);
          })(),
        ]);
      } catch (error) {
        if (error instanceof WafeqError) throw error;
        throw new WafeqError(controller.signal.aborted ? "timeout" : "network_error");
      } finally {
        clearTimeout(timer);
      }
      if (wait !== undefined) {
        await sleep(wait);
        continue;
      }
      return result;
    }
  }
  async function sync(
    resource: Reference,
    maxPages = 100,
    window?: { since: string | null; until: string },
    onPage?: (rows: unknown[]) => Promise<void>,
  ): Promise<unknown[]> {
    bounded(maxPages, 1, 1000);
    const path = REFERENCE_PATHS[resource];
    if (!path) fail("invalid_resource");
    const initial = apiUrl(`${API_BASE}${path}`);
    if (
      window &&
      [
        "customers",
        "suppliers",
        "items",
        "invoices",
        "payments",
        "creditNotes",
        "debitNotes",
        "bills",
        "expenses",
        "purchaseOrders",
        "journals",
      ].includes(resource)
    ) {
      if (
        !Number.isFinite(Date.parse(window.until)) ||
        (window.since && !Number.isFinite(Date.parse(window.since)))
      )
        fail("invalid_sync_window");
      if (window.since)
        initial.searchParams.set(
          "modified_ts_after",
          new Date(Date.parse(window.since) - 300_000).toISOString(),
        );
      initial.searchParams.set("modified_ts_before", window.until);
    }
    let next: string | null = initial.toString();
    const seen = new Set<string>();
    const rows: unknown[] = [];
    for (let page = 0; next !== null; page++) {
      if (page >= maxPages || seen.has(next)) fail("pagination_limit");
      seen.add(next);
      const current = apiUrl(next);
      const data = record(await get(next));
      if (resource === "organization") {
        if (onPage) {
          await onPage([data]);
          return [];
        }
        return [data];
      }
      if (resource === "financial_settings") {
        const item = record(data["financial_settings"]);
        if (onPage) {
          await onPage([item]);
          return [];
        }
        return [item];
      }
      if (!Array.isArray(data["results"])) fail("invalid_response");
      if (onPage) await onPage(data["results"]);
      else {
        rows.push(...data["results"]);
        if (rows.length > 10_000) fail("response_too_large");
      }
      const candidate = data["next"];
      if (candidate == null) {
        next = null;
        continue;
      }
      if (typeof candidate !== "string" || !candidate) fail("invalid_pagination");
      // Validate the unnormalized input as well as the resolved URL.
      apiUrl(
        candidate.startsWith("?") ? `${current.origin}${current.pathname}${candidate}` : candidate,
      );
      const resolved = apiUrl(new URL(candidate, current).toString());
      if (resolved.pathname !== current.pathname) fail("invalid_pagination");
      for (const key of [
        "is_customer",
        "is_supplier",
        "is_payment_enabled",
        "modified_ts_after",
        "modified_ts_before",
      ]) {
        if (resolved.searchParams.get(key) !== current.searchParams.get(key))
          fail("invalid_pagination");
      }
      next = resolved.toString();
    }
    return rows;
  }
  return {
    get: (input: string) => get(input),
    getDocument: (input: string) => get(input, true),
    sync,
  };
}

function decodeBase64(value: string): Buffer | undefined {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value) || !value)
    return undefined;
  return Buffer.from(value, "base64");
}
/** Caller must separately persist webhook IDs for duplicate suppression. */
export function verifyWebhook(input: {
  secret: string;
  id: string;
  timestamp: string;
  signature: string;
  rawBody: string;
  nowMs?: number;
}): boolean {
  const { secret, id, timestamp, signature, rawBody } = input;
  if (!secret.startsWith("whsec_") || !id || !/^\d+$/.test(timestamp)) return false;
  const seconds = Number(timestamp),
    now = input.nowMs ?? Date.now();
  if (
    !Number.isSafeInteger(seconds) ||
    !Number.isFinite(now) ||
    Math.abs(now / 1000 - seconds) > 300
  )
    return false;
  const key = decodeBase64(secret.slice(6));
  if (!key?.length) return false;
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest();
  let valid = false;
  for (const entry of signature.split(/\s+/)) {
    if (!entry.startsWith("v1,")) continue;
    const actual = decodeBase64(entry.slice(3));
    if (actual?.length === expected.length) valid = timingSafeEqual(actual, expected) || valid;
  }
  return valid;
}
/** Permanent ledger identity, not a short-lived provider key, controls resend. */
export function assertAutomaticFinancialSend(operation: {
  permanentOperationId: string;
  outcome: "not_sent" | "unknown" | "confirmed" | "rejected";
  firstAttemptAtMs?: number;
  nowMs?: number;
}): void {
  required(operation.permanentOperationId);
  if (operation.outcome !== "not_sent" || operation.firstAttemptAtMs !== undefined)
    fail("reconciliation_required");
}

/** Bound raw bytes before signature verification or JSON parsing. */
export async function readWebhookBody(request: Request, cap = 1_000_000): Promise<string> {
  if (Number(request.headers.get("content-length")) > cap) throw new WafeqError("body_too_large");
  if (!request.body) throw new WafeqError("invalid_body");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > cap) throw new WafeqError("body_too_large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
