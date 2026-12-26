import { integrationOrigins } from "./integration-origins";
import { wafeqReceiverUrl } from "@/lib/integration-origins";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { API_BASE, authHeaders } from "./wafeq";
import { approvedRead, wafeqSecret, liveReadRuntime } from "./wafeq.server";
import { isConnectionTestBackend } from "./connection-test-policy";
import { createWafeqAlternateFetch } from "./wafeq-alternate.server";
import { readApprovalExpiry, type ReadApprovalDuration } from "./wafeq/read-approval-duration";

type Row = Record<string, unknown>;
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
async function call<T>(name: string, args: Row): Promise<T> {
  const result = await supabaseAdmin.rpc(name as never, args as never);
  if (result.error) throw new Error("تعذر تنفيذ إعداد وافق المصرح به");
  return result.data as T;
}
export async function connectionSecurity(actor: string, org: string, connection: string) {
  return call<Record<string, JsonValue>>("_wf_connection_security", {
    _actor: actor,
    _org: org,
    _connection: connection,
  });
}
export async function approveConnectionRead(
  actor: string,
  org: string,
  connection: string,
  revision: number,
  organization: string,
  resources: string[],
  origin: string,
  duration: ReadApprovalDuration = "30d",
) {
  if (liveReadRuntime()) {
    if (
      origin !== integrationOrigins.app ||
      !["1d", "7d", "30d"].includes(duration) ||
      resources.includes("webhooks")
    )
      throw new Error("invalid_read_approval");
  } else if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("wafeq_test_backend_required");
  await call<Row>("_wf_read_approve", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _revision: revision,
    _organization: organization || null,
    _resources: resources,
    _expires_at: readApprovalExpiry(duration),
    _origin: origin,
  });
  return { ok: true };
}
export async function revokeConnectionRead(actor: string, org: string, connection: string) {
  await call("_wf_read_revoke", {
    _actor: actor,
    _org: org,
    _connection: connection,
  });
  return { ok: true };
}
export async function saveManualWebhook(
  actor: string,
  org: string,
  connection: string,
  revision: number,
  secret: string,
) {
  await call("_wf_webhook_manual", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _revision: revision,
    _secret: secret,
  });
  return { ok: true };
}
/** API-key-only endpoints documented by Wafeq; OAuth uses Developer Portal setup. */
export async function manageWebhook(
  actor: string,
  connection: string,
  action: "setup" | "test" | "reconcile",
  fetchImpl: typeof fetch = fetch,
) {
  const secret: Row = {
    ...(await wafeqSecret(connection)),
    connection_id: connection,
  };
  const transport = createWafeqAlternateFetch(secret) ?? fetchImpl;
  if (secret["auth_method"] !== "api_key")
    return {
      ok: false,
      manual: true,
      message:
        "إعداد OAuth من تبويب Webhooks في بوابة مطوري وافق؛ هذه الواجهة الرسمية خاصة بمفتاح API.",
    };
  const approval = approvedRead(secret, connection, "webhooks");
  if (secret["status"] !== "connected" || !approval.organization)
    throw new Error("verified_connection_required");
  const receiver = wafeqReceiverUrl(approval.origin, connection);
  const revision = Number(secret["revision"]);
  const request = async (
    path: string,
    method = "GET",
    body?: Row,
  ): Promise<{ status: number; data: Row }> => {
    await call("_wf_read_check", {
      _actor: actor,
      _connection: connection,
      _revision: revision,
      _organization: approval.organization,
      _resource: "webhooks",
      _action: "manage",
    });
    const headers = authHeaders(
      { kind: "apiKey", value: String(secret["api_key"] ?? "") },
      approval.organization,
    );
    headers.set("Content-Type", "application/json");
    const response = await transport(`${API_BASE}${path}`, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    if (text.length > 1_000_000) throw new Error("webhook_response_too_large");
    // Never expose provider errors: they may contain credential/request values.
    return {
      status: response.status,
      data: response.ok
        ? (() => {
            const value: unknown = JSON.parse(text || "{}");
            return Array.isArray(value) ? { results: value } : (value as Row);
          })()
        : {},
    };
  };
  if (action === "test") {
    const config = await connectionSecurity(actor, String(secret["org_id"]), connection);
    const webhook = config["webhook"] as Row | undefined;
    const id = String(webhook?.["id"] ?? "");
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id))
      return {
        ok: false,
        manual: true,
        message: "أكمل إعداد Webhook الرسمي أولًا.",
      };
    const result = await request(`/webhook-endpoints/${encodeURIComponent(id)}/test/`, "POST");
    await call("_wf_webhook_test_record", {
      _actor: actor,
      _org: secret["org_id"],
      _connection: connection,
      _revision: revision,
      _accepted: result.status === 202,
    });
    return {
      ok: result.status === 202,
      manual: result.status === 403,
      message:
        result.status === 202
          ? "طُلب إرسال حدث اختبار؛ لا يُعد ذلك إثبات وصوله."
          : "تعذر طلب الاختبار بالصلاحيات الحالية؛ استخدم الإعداد اليدوي.",
    };
  }
  const security = await connectionSecurity(actor, String(secret["org_id"]), connection);
  const pending =
    action === "reconcile" || (security["webhook"] as Row | undefined)?.["status"] === "setting_up";
  const lease = await call<string>(pending ? "_wf_webhook_reconcile_claim" : "_wf_webhook_claim", {
    _actor: actor,
    _connection: connection,
    _revision: revision,
  });
  const endpoints: Row[] = [];
  let path = "/webhook-endpoints/";
  const visited = new Set<string>();
  while (path) {
    if (visited.has(path) || visited.size >= 100 || endpoints.length > 10000)
      throw new Error("webhook_list_incomplete");
    visited.add(path);
    const list = await request(path);
    if (list.status === 403) {
      await call("_wf_webhook_finish", {
        _actor: actor,
        _connection: connection,
        _revision: revision,
        _lease: lease,
        _metadata: { url: receiver },
        _secret: null,
      });
      return {
        ok: false,
        manual: true,
        message: "المفتاح المقيد لا يتيح إدارة Webhook. لا نوسّع صلاحياته؛ استخدم الإعداد اليدوي.",
      };
    }
    if (list.status !== 200 || !Array.isArray(list.data["results"]))
      throw new Error("webhook_list_incomplete");
    endpoints.push(...(list.data["results"] as Row[]));
    const next = list.data["next"];
    if (next == null || next === "") break;
    if (typeof next !== "string") throw new Error("webhook_list_incomplete");
    const parsed = new URL(next, API_BASE);
    if (
      parsed.origin !== new URL(API_BASE).origin ||
      parsed.pathname !== "/v1/webhook-endpoints/" ||
      parsed.username ||
      parsed.password
    )
      throw new Error("webhook_list_incomplete");
    path = `${parsed.pathname.slice(3)}${parsed.search}`;
  }
  const matches = endpoints.filter((row) => row["url"] === receiver);
  if (matches.length > 1) throw new Error("duplicate_webhook_requires_review");
  let endpoint = matches[0];
  if (!endpoint && pending) throw new Error("webhook_creation_unknown");
  if (!endpoint) {
    const topicsResult = await request("/webhook-endpoints/topics/");
    const topicRows = Array.isArray(topicsResult.data["results"])
      ? topicsResult.data["results"]
      : Array.isArray(topicsResult.data["topics"])
        ? topicsResult.data["topics"]
        : [];
    const topicResources: Record<string, string> = {
      invoice: "invoices",
      simplified_invoice: "invoices",
      payment: "payments",
      credit_note: "creditNotes",
      debit_note: "debitNotes",
      bill: "bills",
      expense: "expenses",
      purchase_order: "purchaseOrders",
      manual_journal: "journals",
      contact: "customers",
      item: "items",
    };
    const topics = topicRows
      .map((x: unknown) =>
        typeof x === "string"
          ? x
          : x && typeof x === "object"
            ? String((x as Row)["topic"] ?? (x as Row)["name"] ?? "")
            : "",
      )
      .filter(
        (topic: string) =>
          !!topic &&
          approval.resources.includes(topicResources[topic.split(".")[0] ?? ""] ?? "unapproved"),
      );
    if (topicsResult.status !== 200 || !topics.length) throw new Error("official_topics_required");
    const created = await request("/webhook-endpoints/", "POST", {
      url: receiver,
      topics,
      is_enabled: true,
    });
    if (created.status !== 201) throw new Error("webhook_creation_unknown");
    endpoint = created.data;
  }
  const id = String(endpoint["id"] ?? "");
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(id) || endpoint["is_enabled"] === false)
    throw new Error("invalid_webhook_identity");
  let signing = endpoint["signing_secret"];
  if (typeof signing !== "string" || !signing)
    signing = (await request(`/webhook-endpoints/${encodeURIComponent(id)}/reveal-secret/`, "POST"))
      .data["signing_secret"];
  if (typeof signing !== "string" || !signing.startsWith("whsec_"))
    throw new Error("official_signing_secret_required");
  await call("_wf_webhook_finish", {
    _actor: actor,
    _connection: connection,
    _revision: revision,
    _lease: lease,
    _metadata: { id, url: receiver, topics: endpoint["topics"] },
    _secret: signing,
  });
  return {
    ok: true,
    manual: false,
    message: "حُفظ إعداد Webhook وسر وافق مشفرًا. وصول الإشعارات يحتاج اختبارًا مستقلًا.",
  };
}
