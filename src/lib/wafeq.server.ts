import { integrationOrigins } from "./integration-origins";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  API_BASE,
  OAUTH_BASE,
  WafeqError,
  createOAuthAuthorization,
  createReferenceClient,
  type Reference,
} from "./wafeq";
import { isConnectionTestBackend } from "./connection-test-policy";
import { requireDatabaseReadApproval, requireLiveRead } from "./wafeq/read-approval";
import { createWafeqAlternateFetch } from "./wafeq-alternate.server";
import { wafeqOAuthRedirectUri } from "./wafeq-oauth";
import { normalizeWafeqReference, wafeqNames } from "./wafeq-display";
import { requestHash } from "./wafeq/financial";

type Row = Record<string, unknown>;
export type RpcClient = {
  rpc: (fn: string, args: Row) => Promise<{ data: unknown; error: { message: string } | null }>;
};
const admin = supabaseAdmin as unknown as RpcClient;
async function rpc<T>(fn: string, args: Row): Promise<T> {
  const r = await admin.rpc(fn, args);
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}
export async function wafeqSecret(connection: string) {
  return rpc<Row>("_wf_secret", { _connection: connection });
}
export function approvedRead(secret: Row, connection: string, resource: string) {
  return requireDatabaseReadApproval(
    {
      connection,
      revision: Number(secret["revision"]),
      organization: String(secret["wafeq_organization_id"] ?? ""),
      environment: secret["environment"],
      status: secret["status"],
    },
    resource,
    process.env["SUPABASE_URL"],
    secret["read_approval"],
  );
}
// Server pins are necessary, never sufficient financial authorization.
export function liveReadRuntime() {
  const db = process.env["SUPABASE_URL"];
  return (
    !!db &&
    !isConnectionTestBackend(db) &&
    db === process.env["RIKAZ_PAYMENT_DATABASE_ORIGIN"] &&
    process.env["RIKAZ_PAYMENT_RUNTIME"] === "production" &&
    process.env["RIKAZ_PUBLIC_ORIGIN"]?.replace(/\/$/, "") === integrationOrigins.app
  );
}
export function connectionRead(secret: Row, connection: string, resource: string) {
  if (!liveReadRuntime()) return approvedRead(secret, connection, resource);
  if (String(secret["api_key"] ?? "").startsWith("synthetic_"))
    throw new Error("wafeq_environment");
  return requireLiveRead(
    {
      connection,
      revision: Number(secret["revision"]),
      organization: String(secret["wafeq_organization_id"] ?? ""),
      environment: secret["environment"],
      status: secret["status"],
    },
    resource,
    secret["read_approval"],
  );
}
async function recheckRead(
  actor: string,
  connection: string,
  initial: Row,
  resource: string,
  action: "manage" | "sync",
) {
  const current = await wafeqSecret(connection);
  const approval = connectionRead(current, connection, resource);
  if (
    current["revision"] !== initial["revision"] ||
    current["wafeq_organization_id"] !== initial["wafeq_organization_id"]
  )
    throw new Error("wafeq_connection_changed");
  if (approval.id !== connectionRead(initial, connection, resource).id)
    throw new Error("wafeq_approval_changed");
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: current["org_id"],
    _connection: connection,
    _action: action,
  });
  await rpc("_wf_read_check", {
    _actor: actor,
    _connection: connection,
    _revision: current["revision"],
    _organization: approval.organization,
    _resource: resource,
    _action: action,
  });
  return approval;
}
function authFor(secret: Row, accessToken?: string) {
  return secret["auth_method"] === "oauth"
    ? {
        kind: "bearer" as const,
        value: String(accessToken ?? secret["access_token"] ?? ""),
      }
    : { kind: "apiKey" as const, value: String(secret["api_key"] ?? "") };
}
function organizationDto(value: unknown) {
  const r = value as Row;
  const names = wafeqNames(r);
  return {
    id: String(r["id"] ?? ""),
    name: names.primary || null,
    name_ar: names.arabic || null,
    name_en: names.english || null,
  };
}
export async function oauthToken(
  endpoint: "/oauth/token/" | "/oauth/token/revoke/",
  clientId: string,
  clientSecret: string,
  values: Record<string, string>,
  fetchImpl: typeof fetch = fetch,
) {
  const body = new URLSearchParams(values);
  const response = await fetchImpl(`${OAUTH_BASE}${endpoint}`, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });
  if (response.status >= 300 && response.status < 400)
    throw new Error("رفضت خدمة وافق إعادة التوجيه");
  const text = await response.text();
  if (text.length > 100_000) throw new Error("استجابة وافق أكبر من الحد");
  if (!response.ok)
    throw new WafeqError(
      response.status === 401
        ? "invalid_credentials"
        : response.status === 403
          ? "insufficient_scope"
          : "oauth_error",
      response.status,
    );
  return JSON.parse(text || "{}") as Row;
}
export async function refreshOAuth(secret: Row, fetchImpl: typeof fetch = fetch, actor?: string) {
  connectionRead(secret, String(secret["connection_id"] ?? secret["id"] ?? ""), "oauth");
  const refresh = String(secret["refresh_token"] ?? "");
  if (!refresh) throw new Error("رمز تحديث OAuth غير متاح");
  if (!actor) throw new Error("oauth_actor_required");
  const connection = String(secret["connection_id"] ?? secret["id"] ?? "");
  if (liveReadRuntime()) await recheckRead(actor, connection, secret, "oauth", "manage");
  const generation = Number(secret["token_generation"] ?? 0);
  const claim = await rpc<Row>("_wf_refresh_claim", {
    _actor: actor,
    _connection: connection,
    _revision: secret["revision"],
    _generation: generation,
  });
  const tokens = await oauthToken(
    "/oauth/token/",
    String(secret["oauth_client_id"] ?? ""),
    String(secret["client_secret"] ?? ""),
    {
      grant_type: "refresh_token",
      client_id: String(secret["oauth_client_id"] ?? ""),
      refresh_token: refresh,
    },
    fetchImpl,
  );
  if (!tokens["access_token"] || !tokens["refresh_token"])
    throw new Error("استجابة تجديد OAuth غير مكتملة");
  await rpc("_wf_refresh_finish", {
    _actor: actor,
    _connection: connection,
    _revision: secret["revision"],
    _generation: generation,
    _lease: claim["lease"],
    _tokens: tokens,
  });
  const current = await wafeqSecret(connection);
  connectionRead(current, connection, "oauth");
  if (
    current["revision"] !== secret["revision"] ||
    Number(current["token_generation"]) !== generation + 1
  )
    throw new Error("oauth_completion_changed");
  return String(tokens["access_token"]);
}
export async function saveConnection(actor: string, orgId: string, id: string | null, input: Row) {
  if (liveReadRuntime()) {
    if (
      input["environment"] !== "live" ||
      /^synthetic_/i.test(String(input["apiKey"] ?? "").trim())
    )
      throw new Error("wafeq_environment");
    if (id) {
      const prior = await wafeqSecret(id);
      if (
        prior["org_id"] !== orgId ||
        prior["environment"] !== "live" ||
        prior["status"] === "disabled" ||
        prior["status"] === "archived"
      )
        throw new Error("wafeq_connection_changed");
    }
  } else if (
    !isConnectionTestBackend(process.env["SUPABASE_URL"]) ||
    !["demo", "test"].includes(String(input["environment"]))
  )
    throw new Error("wafeq_environment");
  return rpc<string>("_wf_connection_save", {
    _actor: actor,
    _org: orgId,
    _id: id,
    _p: {
      name: input["name"],
      environment: input["environment"],
      auth_method: input["authMethod"],
      oauth_client_id: input["oauthClientId"] ?? null,
    },
    _api_key: input["apiKey"] || null,
    _client_secret: input["oauthClientSecret"] || null,
    _webhook_secret: input["webhookSecret"] || null,
  });
}
export async function testConnection(
  actor: string,
  connection: string,
  selectedOrganization?: string,
  fetchImpl: typeof fetch = fetch,
) {
  const initial = await wafeqSecret(connection);
  const revision = Number(initial["revision"]);
  const secret: Row = { ...initial, connection_id: connection };
  const transport = createWafeqAlternateFetch(secret) ?? fetchImpl;
  let access = String(secret["access_token"] ?? "");
  try {
    const approval = connectionRead(secret, connection, "organizations");
    if (secret["status"] === "disabled") throw new Error("الاتصال معطل");
    if (secret["auth_method"] === "oauth" && !access) throw new Error("أكمل ربط OAuth أولًا");
    if (
      secret["auth_method"] === "oauth" &&
      secret["token_expires_at"] &&
      Date.parse(String(secret["token_expires_at"])) <= Date.now() + 30_000
    )
      access = await refreshOAuth(secret, transport, actor);
    const guardedFetch: typeof fetch = async (input, init) => {
      await recheckRead(actor, connection, initial, "organizations", "manage");
      return transport(input, init);
    };
    const base = { fetch: guardedFetch, auth: authFor(secret, access) };
    const discovered = createReferenceClient(base);
    const list = (await discovered.sync("organizations")) as unknown[];
    const organizations = list.map(organizationDto).filter((x) => x.id);
    if (organizations.length === 0) {
      const message =
        "وافق لم تُرجع أي منشأة متاحة لهذا التفويض. تأكد أنك مالك أو مدير للمنشأة المختارة وأن باقتها تشمل API، ثم أعد اختبار الاتصال دون إعادة OAuth.";
      await rpc("_wf_record_test_checked", {
        _actor: actor,
        _connection: connection,
        _revision: revision,
        _approval_id: approval.id,
        _ok: false,
        _state: "pending",
        _error: message,
        _organization: null,
      });
      return {
        ok: false as const,
        requiresOrganization: false as const,
        noOrganizations: true as const,
        organizations,
        error: message,
      };
    }
    const existing = String(secret["wafeq_organization_id"] ?? "") || undefined;
    const selected = selectedOrganization || existing;
    if (!approval.organization || (!selected && organizations.length !== 1)) {
      await rpc("_wf_record_test_checked", {
        _actor: actor,
        _connection: connection,
        _revision: revision,
        _approval_id: approval.id,
        _ok: false,
        _state: "pending",
        _error: "اختر منشأة وافق للتحقق",
        _organization: null,
      });
      return {
        ok: false as const,
        requiresOrganization: true as const,
        organizations,
      };
    }
    const organizationId = selected || organizations[0]?.id;
    if (organizationId !== approval.organization) throw new Error("wafeq_unapproved_organization");
    if (!organizationId || !organizations.some((x) => x.id === organizationId))
      throw new Error("منشأة وافق المختارة غير متاحة لهذا الاعتماد");
    const client = createReferenceClient({
      ...base,
      organization: organizationId,
    });
    const raw = (await client.get(`${API_BASE}/organization/`)) as Row;
    if (String(raw["id"] ?? "") !== organizationId)
      throw new Error("هوية منشأة وافق لا تطابق الاختيار");
    const organization = organizationDto(raw);
    await recheckRead(actor, connection, initial, "organizations", "manage");
    await rpc("_wf_record_test_checked", {
      _actor: actor,
      _connection: connection,
      _revision: revision,
      _approval_id: approval.id,
      _ok: true,
      _state: "connected",
      _error: null,
      _organization: organization,
    });
    return { ok: true as const, organization };
  } catch (error) {
    const status = error instanceof WafeqError ? error.status : undefined;
    const state = status === 401 ? "invalid" : status === 403 ? "insufficient" : "pending";
    const message =
      error instanceof WafeqError
        ? status === 401
          ? "بيانات الاتصال غير صالحة"
          : status === 403
            ? "صلاحيات وافق غير كافية"
            : status === 429
              ? "تجاوز حد طلبات وافق"
              : "تعذر الاتصال بوافق"
        : error instanceof Error
          ? error.message.slice(0, 250)
          : "تعذر الاتصال بوافق";
    await rpc("_wf_record_test", {
      _actor: actor,
      _connection: connection,
      _revision: revision,
      _ok: false,
      _state: state,
      _error: message,
      _organization: null,
    });
    return {
      ok: false as const,
      requiresOrganization: false as const,
      status: state,
      error: message,
    };
  }
}
const resourceMap = {
  organization: "organizations",
  organizations: "organizations",
  branches: "branches",
  accounts: "accounts",
  bankAccounts: "bank_accounts",
  paymentAccounts: "payment_accounts",
  costCenters: "cost_centers",
  taxRates: "tax_rates",
  customers: "customers",
  suppliers: "suppliers",
  items: "items",
  financial_settings: "financial_settings",
  invoices: "invoices",
  payments: "payments",
  creditNotes: "credit_notes",
  debitNotes: "debit_notes",
  bills: "bills",
  expenses: "expenses",
  purchaseOrders: "purchase_orders",
  journals: "manual_journals",
} as const;
export type SyncResource = keyof typeof resourceMap;
const FULL_READ_REFERENCES = new Set([
  "branches",
  "accounts",
  "bank_accounts",
  "payment_accounts",
  "cost_centers",
  "tax_rates",
  "customers",
  "suppliers",
  "items",
]);
export type SyncStat = {
  new: number;
  updated: number;
  unchanged: number;
  removed: number;
  failed: number;
  reason?: string;
  documents?: { id: string; change: "new" | "updated" }[];
  documentsTruncated?: boolean;
};
type SnapshotRow = { m: string | null; r: boolean; p?: Row };
/** Counts actual content changes too; a provider edit cannot hide behind an unchanged/missing modified timestamp. */
export function classifyReferenceRows(
  rows: Row[],
  before: Record<string, SnapshotRow>,
  stat: SyncStat,
) {
  const changes: { id: string; change: "new" | "updated" }[] = [];
  for (const row of rows) {
    const prev = before[String(row["id"])];
    const modified = row["modified_ts"] ? Date.parse(String(row["modified_ts"])) : NaN;
    const contentChanged = prev?.p !== undefined && requestHash(prev.p) !== requestHash(row);
    if (!prev) {
      stat.new++;
      changes.push({ id: String(row["id"]), change: "new" });
    } else if (
      prev.r ||
      contentChanged ||
      (Number.isFinite(modified) && (!prev.m || Date.parse(prev.m) !== modified))
    ) {
      stat.updated++;
      changes.push({ id: String(row["id"]), change: "updated" });
    } else stat.unchanged++;
  }
  return changes;
}
export async function syncReferences(
  actor: string,
  connection: string,
  resources: SyncResource[],
  fetchImpl: typeof fetch = fetch,
  trigger = "manual",
) {
  const secret: Row = {
    ...(await wafeqSecret(connection)),
    connection_id: connection,
  };
  const transport = createWafeqAlternateFetch(secret) ?? fetchImpl;
  if (secret["status"] !== "connected" || !secret["wafeq_organization_id"])
    throw new Error("اختبار الاتصال وهوية المنشأة مطلوبان قبل المزامنة");
  const checkSync = async () => {
    if (!liveReadRuntime() || trigger === "manual") return;
    if (trigger !== "auto") throw new Error("wafeq_manual_only");
    const authorized = await rpc<boolean>("_wf_live_sync_check", {
      _actor: actor,
      _connection: connection,
      _revision: secret["revision"],
      _approval: connectionRead(secret, connection, "organization").id,
    });
    if (authorized !== true) throw new Error("automatic_sync_disabled");
  };
  await checkSync();
  resources.forEach((resource) => connectionRead(secret, connection, resource));
  let access = String(secret["access_token"] ?? "");
  if (
    secret["auth_method"] === "oauth" &&
    secret["token_expires_at"] &&
    Date.parse(String(secret["token_expires_at"])) <= Date.now() + 30_000
  ) {
    access = await refreshOAuth(secret, transport, actor);
    Object.assign(secret, await wafeqSecret(connection));
  }
  if (secret["auth_method"] === "oauth" && access !== secret["access_token"])
    throw new Error("oauth_generation_changed");
  const results: Record<string, number> = {};
  const windows = await rpc<Record<string, string | null>>("_wf_sync_window", {
    _actor: actor,
    _org: secret["org_id"],
    _connection: connection,
  });
  const until = new Date().toISOString();
  const stats: Record<string, SyncStat> = {};
  const run = await rpc<string>("_wf_sync_run_start", {
    _connection: connection,
    _trigger: trigger,
  });
  let firstError = "";
  let retryAfterSeconds = 0;
  for (const resource of resources) {
    const key = resourceMap[resource];
    const stat: SyncStat = {
      new: 0,
      updated: 0,
      unchanged: 0,
      removed: 0,
      failed: 0,
    };
    stats[key] = stat;
    try {
      const guardedFetch: typeof fetch = async (input, init) => {
        await checkSync();
        await recheckRead(actor, connection, secret, resource, "sync");
        return transport(input, init);
      };
      const client = createReferenceClient({
        fetch: guardedFetch,
        auth: authFor(secret, access),
        organization: String(secret["wafeq_organization_id"]),
      });
      const since = windows?.[key] ?? null;
      const full = FULL_READ_REFERENCES.has(key);
      const before =
        (await rpc<Record<string, SnapshotRow>>("_wf_reference_snapshot", {
          _connection: connection,
          _resource: key,
        })) ?? {};
      const seen: string[] = [];
      let count = 0;
      await client.sync(
        resource as Reference,
        100,
        full ? undefined : { since, until },
        async (page) => {
          const orgId = String(secret["wafeq_organization_id"]);
          const normalized = (page as Row[]).map((row) =>
            normalizeWafeqReference({
              ...row,
              id: String(row["id"] ?? (resource === "financial_settings" ? orgId : "")),
            }),
          );
          const pageChanges = classifyReferenceRows(normalized as Row[], before, stat);
          if (full) {
            for (const r of normalized as Row[]) seen.push(String(r["id"]));
          }
          await checkSync();
          await recheckRead(actor, connection, secret, resource, "sync");
          const approval = connectionRead(secret, connection, resource);
          count += await rpc<number>("_wf_reference_page", {
            _actor: actor,
            _connection: connection,
            _revision: secret["revision"],
            _organization: orgId,
            _approval_id: approval.id,
            _approval_resource: resource,
            _resource: key,
            _rows: normalized,
            _checkpoint: since,
          });
          if (["invoices", "payments", "credit_notes", "debit_notes"].includes(key)) {
            const all = [...(stat.documents ?? []), ...pageChanges];
            stat.documents = all.slice(0, 1000);
            if (all.length > 1000) stat.documentsTruncated = true;
          }
        },
      );
      await checkSync();
      await recheckRead(actor, connection, secret, resource, "sync");
      const approval = connectionRead(secret, connection, resource);
      await rpc<number>("_wf_reference_page", {
        _actor: actor,
        _connection: connection,
        _revision: secret["revision"],
        _organization: secret["wafeq_organization_id"],
        _approval_id: approval.id,
        _approval_resource: resource,
        _resource: key,
        _rows: [],
        _checkpoint: until,
      });
      if (full)
        stat.removed = await rpc<number>("_wf_reference_mark_removed", {
          _connection: connection,
          _resource: key,
          _ids: seen,
        });
      results[resource] = count;
    } catch (error) {
      const message =
        error instanceof WafeqError
          ? `فشل المزامنة: ${error.code}`
          : error instanceof Error
            ? error.message.slice(0, 250)
            : "فشل المزامنة";
      stat.failed++;
      stat.reason = message;
      if (!firstError) firstError = message;
      if (error instanceof WafeqError && error.retryAfterMs !== undefined)
        retryAfterSeconds = Math.max(retryAfterSeconds, Math.ceil(error.retryAfterMs / 1000));
      await rpc("_wf_sync_error", {
        _actor: actor,
        _connection: connection,
        _error: message,
      }).catch(() => undefined);
    }
  }
  const ok = !firstError;
  await rpc("_wf_sync_run_finish", {
    _run: run,
    _ok: ok,
    _stats: stats,
    _error: ok ? null : firstError,
  });
  return ok
    ? { ok: true as const, results, stats }
    : {
        ok: false as const,
        error: firstError,
        retryAfterSeconds,
        results,
        stats,
      };
}
export const WAFEQ_READ_SCOPES = [
  "basic",
  "contacts.read",
  "chart_of_accounts.read",
  "bank_accounts.read",
  "tax_rates.read",
  "invoices.read",
  "payments.read",
  "bills.read",
  "expenses.read",
  "journals.read",
  "reports",
];
/** Owner-approved (Dec 14 2026) real-send test on the demo connection «اختبار» only; general posting stays disabled. */
export const WAFEQ_TEST_WRITE_SCOPES = [
  "contacts.write",
  "invoices.write",
  "payments.write",
  "journals.write",
];
export const WAFEQ_WRITE_TEST_CONNECTIONS = new Set(["b95a27b8-6adc-4f04-b752-1b8e1d7850f5"]);
export async function beginOAuth(actor: string, connection: string, origin: string, write = false) {
  const secret = await wafeqSecret(connection);
  const approval = connectionRead(secret, connection, "oauth");
  if (origin !== approval.origin) throw new Error("wafeq_oauth_origin_unapproved");
  if (secret["auth_method"] !== "oauth") throw new Error("هذا الاتصال لا يستخدم OAuth");
  if (liveReadRuntime()) await recheckRead(actor, connection, secret, "oauth", "manage");
  const callback = wafeqOAuthRedirectUri(origin);
  // Read scopes stay in the request: Wafeq drops scopes the OAuth app is not allowed, and the reads must survive that.
  const scopes = [
    ...WAFEQ_READ_SCOPES,
    ...(write &&
    liveReadRuntime() &&
    secret["environment"] === "live" &&
    approval.organization &&
    approval.organization === secret["wafeq_organization_id"]
      ? ["invoices.write", "payments.write"]
      : []),
    ...(isConnectionTestBackend(process.env["SUPABASE_URL"]) &&
    secret["environment"] === "demo" &&
    WAFEQ_WRITE_TEST_CONNECTIONS.has(connection)
      ? WAFEQ_TEST_WRITE_SCOPES
      : []),
  ];
  const prepared = createOAuthAuthorization(
    String(secret["oauth_client_id"] ?? ""),
    callback,
    scopes,
  );
  const { createHash } = await import("node:crypto");
  await rpc("_wf_oauth_begin", {
    _actor: actor,
    _connection: connection,
    _state_hash: createHash("sha256").update(prepared.state).digest("hex"),
    _verifier: prepared.verifier,
  });
  return { url: prepared.url, state: prepared.state };
}
export async function revokeConnection(
  actor: string,
  connection: string,
  fetchImpl: typeof fetch = fetch,
) {
  const secret = await wafeqSecret(connection);
  let providerRevoked = false;
  if (secret["auth_method"] === "oauth" && (secret["refresh_token"] || secret["access_token"])) {
    try {
      connectionRead(secret, connection, "oauth");
      await oauthToken(
        "/oauth/token/revoke/",
        String(secret["oauth_client_id"] ?? ""),
        String(secret["client_secret"] ?? ""),
        {
          client_id: String(secret["oauth_client_id"] ?? ""),
          client_secret: String(secret["client_secret"] ?? ""),
          token: String(secret["refresh_token"] || secret["access_token"]),
          token_type_hint: secret["refresh_token"] ? "refresh_token" : "access_token",
        },
        fetchImpl,
      );
      providerRevoked = true;
    } catch {
      providerRevoked = false;
    }
  }
  await rpc("_wf_clear_credentials", {
    _actor: actor,
    _connection: connection,
  });
  return { ok: true as const, providerRevoked };
}
