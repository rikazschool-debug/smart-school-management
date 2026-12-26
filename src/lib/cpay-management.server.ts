import { integrationOrigins } from "./integration-origins";
import { z } from "zod";
import {
  cpaySettings,
  cpaySign,
  cpayTestEnvironment,
  cpayVerify,
  type CpayTestSettings,
} from "./cpay-test.server";
import {
  CPAY_API_ORIGIN,
  CPAY_CALLBACK_URL,
  CPAY_WEBHOOK_URL,
  cpayGatewayConfig,
  cpaySandboxGroup,
  cpaySandboxLinks,
  type CpayWorkspaceData,
} from "./cpay-management";

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const arabic = (e: unknown, fallback: string) =>
  e instanceof Error && /[\u0600-\u06FF]/.test(e.message) ? e.message.slice(0, 200) : fallback;

/** The saved C-Pay test gateway, decrypted through the existing AES-GCM gateway store. Never returned to a browser. */
async function cpayGateway(gatewayId: string) {
  const { gateway } = await import("./payment-gateway.server");
  const g = await gateway(gatewayId);
  const raw = (g.row.config ?? {}) as Row;
  if (raw["provider"] !== "cpay" || g.config.environment !== "test")
    throw new Error("بوابة C-Pay التجريبية غير متاحة");
  return { row: g.row, raw, credentials: g.credentials };
}

export async function cpayStoredSettings(gatewayId: string): Promise<CpayTestSettings> {
  const g = await cpayGateway(gatewayId);
  return sandboxSettings(g.credentials);
}
function sandboxSettings(credentials: Row) {
  const g = { credentials };
  const legacyIncoming = text(g.credentials["incomingKey"]);
  const legacyOutgoing = text(g.credentials["outgoingKey"]);
  return {
    productKey:
      text(g.credentials["productKey"]) ||
      (legacyIncoming && legacyIncoming === legacyOutgoing ? legacyIncoming : ""),
    token: text(g.credentials["tokenKey"]),
  };
}

// The isolated database may issue a different UUID for the same legal customer.
// No automatic matching by name, customer information or caller-supplied gateway id.
// A list of pairs preserves duplicate keys for validation, unlike a JSON object.
export function sandboxTarget(selector: string, raw: string | undefined) {
  if (!raw) return selector;
  const ids = new Set<string>();
  const pairs = z.array(z.tuple([z.string(), z.string()])).parse(JSON.parse(raw));
  let target = selector;
  for (const [external, local] of pairs) {
    for (const id of [external, local]) {
      cpaySandboxLinks(id);
      if (ids.has(id)) throw new Error("cpay_scope_conflict");
      ids.add(id);
    }
    if (external === selector) target = local;
  }
  return target;
}

// Accept old, selector-free URLs only for the explicitly pinned legacy gateway.
// A scoped request never uses global signing credentials or a caller-supplied gateway.
export async function cpayReceiverSettings(request: Request): Promise<CpayTestSettings> {
  cpayTestEnvironment(request.url);
  const selector = cpaySandboxGroup(new URL(request.url).searchParams);
  if (!selector) {
    const gatewayId = process.env["CPAY_TEST_GATEWAY_ID"];
    if (!gatewayId) throw new Error("cpay_unpaired");
    const stored = await cpayStoredSettings(gatewayId);
    const legacy = cpaySettings();
    return {
      gatewayId,
      productKey: stored.productKey || legacy.productKey,
      token: stored.token || legacy.token,
    };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const org = sandboxTarget(selector, process.env["CPAY_TEST_TENANT_ALIASES"]);
  if (org !== selector) {
    // Never override a real tenant of this database, including one without keys.
    const existing = await supabaseAdmin
      .from("organizations")
      .select("id")
      .eq("id", selector)
      .limit(1);
    if (existing.error || existing.data?.length !== 0) throw new Error("cpay_scope_conflict");
  }
  const rows = await supabaseAdmin
    .from("pg_gateways")
    .select("id,org_id,revision")
    .eq("org_id", org)
    .eq("config->>provider", "cpay")
    .eq("config->>environment", "test")
    .limit(2);
  const row = rows.data?.[0];
  if (rows.error || rows.data?.length !== 1 || !row || row.org_id !== org)
    throw new Error("cpay_group_scope");
  const g = await cpayGateway(row.id);
  if (g.row.org_id !== org || g.row.id !== row.id || g.row.revision !== row.revision)
    throw new Error("cpay_group_scope");
  const keys = sandboxSettings(g.credentials);
  if (!keys.productKey || !keys.token || !text(g.credentials["secretKey"]))
    throw new Error("cpay_unpaired");
  const productId = sandboxProduct(g.raw);
  return {
    ...keys,
    gatewayId: row.id,
    orgId: org,
    receiverOrg: selector,
    revision: row.revision,
    ...(productId ? { productId } : {}),
  };
}

// An empty, unsigned request is a transport probe, never a connection test.
// Return no information about whether the requested organization actually exists.
export async function sandboxReceiver(request: Request) {
  cpayTestEnvironment(request.url);
  const url = new URL(request.url);
  const org = cpaySandboxGroup(url.searchParams);
  const callback = request.method === "GET";
  if (
    (!callback && request.method !== "POST") ||
    url.pathname !== "/api/public/payments/cpay-test/" + (callback ? "callback" : "webhook")
  )
    throw new Error("cpay_receiver_scope");
  if (
    (callback && !url.searchParams.has("Signature")) ||
    (!callback && !request.headers.has("Signature"))
  ) {
    return new Response(null, {
      status: 400,
      headers: { "Cache-Control": "no-store", "X-Rikaz-Cpay-Mode": "sandbox-transport" },
    });
  }
  const settings = await cpayReceiverSettings(request);
  if (org !== (settings.receiverOrg ?? null)) throw new Error("cpay_group_scope");
  const { cpayTestCallback, cpayTestWebhook } = await import("./cpay-test.server");
  return callback
    ? cpayTestCallback(request, settings)
    : cpayTestWebhook(request, settings, (order) => cpayReceiverInquiry(order, settings));
}

const stamp = () => new Date().toISOString().slice(0, 19).replace("T", " ");

/** Documented GenerateToken call (MessageTypeId 1 → 2). Only a GUID-matched, signed success is accepted. */
export async function cpayGenerateToken(
  gatewayId: string,
  schoolId?: string,
  transport: typeof fetch = fetch,
  expected?: Pick<CpayTestSettings, "orgId" | "revision">,
) {
  const g = await cpayGateway(gatewayId);
  if (expected?.orgId && (g.row.org_id !== expected.orgId || g.row.revision !== expected.revision))
    throw new Error("cpay_group_scope");
  const settings = sandboxSettings(g.credentials);
  const secretKey = text(g.credentials["secretKey"]);
  if (!settings.productKey || !secretKey)
    throw new Error("مفاتيح C-Pay غير مكتملة؛ لم يُرسل أي طلب");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let query = supabaseAdmin
    .from("cpay_test_merchants")
    .select("product_id")
    .eq("gateway_id", gatewayId);
  if (schoolId) query = query.eq("school_id", schoolId);
  const merchants = await query.limit(1);
  const productId = Number((merchants.data?.[0] as Row | undefined)?.["product_id"] ?? 0);
  if (merchants.error) throw new Error("تعذّرت قراءة بيانات التاجر");
  const central = sandboxProduct(g.raw);
  if (central && productId && central !== productId)
    throw new Error("منتج التاجر لا يطابق اتصال المجموعة");
  if (central && !schoolId)
    return signedCpayAuthentication(central, secretKey, settings, transport, CPAY_API_ORIGIN);
  if (!Number.isSafeInteger(productId) || productId <= 0)
    throw new Error("اربط تاجر C-Pay بمدرسة أولًا");
  return signedCpayAuthentication(productId, secretKey, settings, transport, CPAY_API_ORIGIN);
}

export async function signedCpayAuthentication(
  productId: number,
  secretKey: string,
  settings: CpayTestSettings,
  transport: typeof fetch,
  origin: string,
) {
  const body = JSON.stringify({ ProductId: productId, SecretKey: secretKey });
  const guid = crypto.randomUUID();
  let response: Response;
  try {
    response = await transport(`${origin}/api/GenerateToken`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        GUID: guid,
        MessageTypeId: "1",
        TimeStamp: stamp(),
        Signature: cpaySign(body, settings.productKey),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error(
      origin === CPAY_API_ORIGIN
        ? "تعذّر الوصول إلى خادم C-Pay التجريبي"
        : "تعذّر الوصول إلى خادم C-Pay",
    );
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`رفض C-Pay طلب المصادقة (${response.status})`);
  }
  const raw = await response.text();
  if (Buffer.byteLength(raw) > 100000) throw new Error("استجابة C-Pay أكبر من الحد المسموح");
  if (response.headers.get("ErrorCode") !== "1")
    throw new Error(
      `أعاد C-Pay رمز الخطأ ${(response.headers.get("ErrorCode") ?? "غير معروف").slice(0, 6)}`,
    );
  if (
    response.headers.get("GUID") !== guid ||
    response.headers.get("MessageTypeId") !== "2" ||
    !cpayVerify(raw, response.headers.get("Signature"), settings.productKey)
  )
    throw new Error("رد C-Pay لم يجتز التحقق من المعرّف أو التوقيع");
  let parsed: { AccessToken: string };
  try {
    parsed = z.object({ AccessToken: z.string().min(10).max(200) }).parse(JSON.parse(raw));
  } catch {
    throw new Error("رد C-Pay لا يحتوي رمز وصول صالحًا");
  }
  return { accessToken: parsed.AccessToken, settings };
}

/** Mandatory signed inquiry for a bound receiver notification; no browser or notification value is trusted. */
export async function cpayReceiverInquiry(orderId: number, bound: CpayTestSettings) {
  const gatewayId = bound.gatewayId;
  if (!gatewayId) throw new Error("C-Pay test gateway not configured");
  const { accessToken, settings } = await cpayGenerateToken(gatewayId, undefined, fetch, bound);
  const { cpayTestInquiry } = await import("./cpay-test.server");
  return cpayTestInquiry(orderId, accessToken, settings);
}

export async function cpayWorkspaceRead(
  actor: string,
  orgId: string,
  requestUrl: string,
): Promise<CpayWorkspaceData> {
  // The VPS can use a pinned private database origin. Never infer access from a client flag.
  const production = process.env["RIKAZ_PAYMENT_RUNTIME"] === "production";
  if (production) {
    const { productionEnvironment } = await import("./payment-gateway.server");
    if (
      !productionEnvironment() ||
      process.env["RIKAZ_PUBLIC_ORIGIN"]?.replace(/\/$/, "") !== integrationOrigins.app
    )
      throw new Error("Unidentified payment environment");
  } else {
    cpayTestEnvironment(requestUrl);
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result = (await supabaseAdmin.rpc(
    "_cpay_workspace" as never,
    { _actor: actor, _org: orgId } as never,
  )) as { data: unknown; error: unknown };
  if (result.error || !result.data) throw new Error("تعذّرت قراءة مساحة C-Pay");
  const data = result.data as CpayWorkspaceData;
  // The RPC rechecks membership and the integrations section. No decryption or test credentials on VPS.
  if (production) {
    return {
      access: "production-read",
      merchantSetup: Buffer.byteLength(process.env["PAYMENT_GATEWAY_CRED_KEY"] ?? "") >= 32,
      schools: data.schools,
      counts: data.counts,
      gateways: data.gateways.map((g) => ({
        id: g.id,
        revision: g.revision,
        created_at: g.created_at,
        last_test_at: g.last_test_at,
        last_test_ok: g.last_test_ok,
        last_operation_at: g.last_operation_at,
        last_payment_test_at: g.last_payment_test_at,
        last_error: null,
        config: {
          name: g.config.name,
          environment: g.config.environment,
          baseUrl: g.config.baseUrl,
        },
        merchants: g.merchants.map((m) => ({
          merchant_id: m.merchant_id,
          product_id: m.product_id,
          school_id: m.school_id,
          school_name: m.school_name,
          school_kind: m.school_kind,
          merchant_name: m.merchant_name,
          merchant_email: null,
          merchant_phone: null,
          updated_at: m.updated_at,
          active: m.active,
          default: m.default,
        })),
      })),
      operations: data.operations.map((o) => ({ ...o, checkout_url: null })),
      notifications: data.notifications,
      events: data.events,
    };
  }
  data.access = "sandbox";
  const uniqueGateway = data.gateways.length === 1;
  for (const g of data.gateways) {
    try {
      const sandbox = await cpayGateway(g.id);
      if (sandbox.row.org_id !== orgId) throw new Error("غير مصرح");
      const id = sandboxProduct(sandbox.raw);
      if (id) g.sandboxProductId = id;
      const c = sandbox.credentials;
      const legacyIncoming = text(c["incomingKey"]);
      const legacyOutgoing = text(c["outgoingKey"]);
      g.credentials = {
        secretKey: !!text(c["secretKey"]),
        productKey:
          !!text(c["productKey"]) || !!(legacyIncoming && legacyIncoming === legacyOutgoing),
        tokenKey: !!text(c["tokenKey"]),
      };
    } catch {
      g.credentials = { secretKey: false, productKey: false, tokenKey: false };
    }
    g.receiverBound =
      uniqueGateway &&
      !!g.credentials?.secretKey &&
      !!g.credentials.productKey &&
      !!g.credentials.tokenKey;
  }
  data.runtime = {
    encryptionReady: !!process.env["PAYMENT_GATEWAY_CRED_KEY"],
    gatewayConfigured: data.gateways.some((g) => g.receiverBound),
    inquiryAccessReady: data.gateways.some((g) => g.credentials?.secretKey),
  };
  return data;
}

export type CpaySaveInput = {
  orgId: string;
  gatewayId: string | null;
  schoolId: string;
  merchantId: number;
  productId: number;
  merchantName: string;
  merchantEmail: string;
  merchantPhone: string;
  secrets: { secretKey: string; productKey: string; tokenKey: string };
};
type SandboxGroup = Pick<CpaySaveInput, "orgId" | "gatewayId" | "productId" | "secrets"> & {
  revision: number;
};

function sandboxProduct(raw: Row) {
  const id = Number(raw["sandboxProductId"]);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

// Use the existing owner-checked test RPCs. No production merchant endpoints or live credentials.
export async function validateSandboxTarget(
  actor: string,
  input: Pick<SandboxGroup, "orgId" | "gatewayId" | "productId">,
  url: string,
) {
  cpayTestEnvironment(url);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await supabaseAdmin.rpc(
    "_cpay_workspace" as never,
    { _actor: actor, _org: input.orgId } as never,
  );
  const gs = (r.data as CpayWorkspaceData | null)?.gateways;
  if (r.error || !Array.isArray(gs) || gs.length > 1 || (gs[0]?.id ?? null) !== input.gatewayId)
    throw new Error("تعذّر تحديد اتصال المجموعة. حدّث الصفحة قبل الحفظ.");
  const g = gs[0];
  if (
    g &&
    (g.config.environment !== "test" ||
      g.merchants.some((m) => Number(m.product_id) !== input.productId))
  )
    throw new Error("معرّف المنتج لا يطابق تجار المجموعة");
  return g;
}

export async function saveSandboxGroup(actor: string, input: SandboxGroup, url: string) {
  const current = await validateSandboxTarget(actor, input, url);
  if ((current?.revision ?? 0) !== input.revision || current?.merchants.some((m) => m.active))
    throw new Error("تغيّرت إعدادات المجموعة أو يوجد تاجر نشط. حدّث الصفحة.");
  const old = input.gatewayId ? await cpayGateway(input.gatewayId) : null;
  if (
    old &&
    (old.row.org_id !== input.orgId ||
      old.row.revision !== input.revision ||
      (sandboxProduct(old.raw) ?? input.productId) !== input.productId)
  )
    throw new Error("تعذّر تأكيد اتصال المجموعة");
  const prev = old?.credentials ?? {};
  const incoming = text(prev["incomingKey"]);
  const keys = {
    secretKey: input.secrets.secretKey.trim() || text(prev["secretKey"]),
    productKey:
      input.secrets.productKey.trim() ||
      text(prev["productKey"]) ||
      (incoming === prev["outgoingKey"] ? incoming : ""),
    tokenKey: input.secrets.tokenKey.trim() || text(prev["tokenKey"]),
  };
  if (!Object.values(input.secrets).some((v) => v.trim()) || !Object.values(keys).every(Boolean))
    throw new Error("أكمل مفاتيح اتصال المجموعة قبل الحفظ");
  const { encryptCredentials } = await import("./payment-gateway.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result: { error: unknown; data: unknown } = await supabaseAdmin.rpc(
    "_pg_save" as never,
    {
      _actor: actor,
      _org: input.orgId,
      _id: input.gatewayId,
      _config: { ...cpayGatewayConfig(), sandboxProductId: input.productId },
      _cipher: await encryptCredentials(keys, input.orgId),
    } as never,
  );
  if (result.error || typeof result.data !== "string" || !result.data)
    throw new Error("تعذّر حفظ الاتصال. تحقق من الصلاحية والطلبات المعلقة.");
  return { id: String(result.data) };
}

export async function cpaySaveConfiguration(
  actor: string,
  input: CpaySaveInput,
  requestUrl: string,
) {
  cpayTestEnvironment(requestUrl);
  const { encryptCredentials } = await import("./payment-gateway.server");
  let previous: Row = {},
    cipher = "";
  if (input.gatewayId) {
    const g = await cpayGateway(input.gatewayId);
    if (g.row.org_id !== input.orgId) throw new Error("غير مصرح");
    const central = sandboxProduct(g.raw);
    if (central) {
      if (central !== input.productId || Object.values(input.secrets).some(Boolean))
        throw new Error("تُدار مفاتيح المنتج من اتصال المجموعة فقط");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const merchant = await supabaseAdmin.rpc(
        "_cpay_test_merchant_save_v2" as never,
        {
          _actor: actor,
          _gateway: input.gatewayId,
          _school: input.schoolId,
          _merchant: input.merchantId,
          _product: central,
          _name: input.merchantName,
          _email: input.merchantEmail,
          _phone: input.merchantPhone,
        } as never,
      );
      if (merchant.error)
        throw new Error("تعذّر حفظ التاجر. تحقق من المدرسة وعدم تكرار المعرّف أو وجود طلب مرتبط.");
      return { id: input.gatewayId };
    }
    previous = g.credentials;
    cipher = g.row.credential_cipher;
  }
  const s = input.secrets;
  // A blank field keeps the saved value; re-encrypting only on a real change keeps the gateway revision stable.
  const legacyIncoming = text(previous["incomingKey"]);
  const legacyOutgoing = text(previous["outgoingKey"]);
  const previousProduct =
    text(previous["productKey"]) ||
    (legacyIncoming && legacyIncoming === legacyOutgoing ? legacyIncoming : "");
  if (!cipher || s.secretKey || s.productKey || s.tokenKey)
    cipher = await encryptCredentials(
      {
        secretKey: s.secretKey || text(previous["secretKey"]),
        productKey: s.productKey || previousProduct,
        tokenKey: s.tokenKey || text(previous["tokenKey"]),
      },
      input.orgId,
    );
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const saved = (await supabaseAdmin.rpc(
    "_cpay_test_config_save" as never,
    {
      _actor: actor,
      _org: input.orgId,
      _gateway: input.gatewayId,
      _config: cpayGatewayConfig(),
      _cipher: cipher,
      _school: input.schoolId,
      _merchant: input.merchantId,
      _product: input.productId,
      _name: input.merchantName,
      _email: input.merchantEmail,
      _phone: input.merchantPhone,
    } as never,
  )) as { data: unknown; error: { message?: string } | null };
  if (saved.error) {
    const m = saved.error.message ?? "";
    throw new Error(
      m.includes("mapping_locked")
        ? "لا يمكن تغيير معرّف التاجر أو المنتج بعد ارتباط طلبات دفع به"
        : m.includes("already_linked")
          ? "معرّف التاجر مرتبط بمدرسة أخرى"
          : m.includes("عطّل البوابة")
            ? "أنهِ الطلبات المعلقة وعطّل المدارس قبل تغيير المفاتيح أو صيغة التوقيع"
            : "تعذّر حفظ إعداد C-Pay؛ تحقق من الصلاحية والمدرسة ومعرّفي التاجر والمنتج",
    );
  }
  return { id: String(saved.data) };
}

export async function cpayRunConnectionTest(
  actor: string,
  orgId: string,
  gatewayId: string,
  requestUrl: string,
  transport: typeof fetch = fetch,
) {
  cpayTestEnvironment(requestUrl);
  const g = await cpayGateway(gatewayId);
  if (g.row.org_id !== orgId) throw new Error("غير مصرح");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const record = (patch: Row) =>
    supabaseAdmin
      .from("pg_gateways")
      .update(patch as never)
      .eq("id", gatewayId)
      .eq("revision", g.row.revision)
      .select("id");
  try {
    await cpayGenerateToken(gatewayId, undefined, transport);
    const r = await record({
      last_test_at: new Date().toISOString(),
      last_test_ok: true,
      last_error: null,
    });
    if (r.error || !r.data?.length)
      throw new Error("تغيّر إعداد C-Pay أثناء الاختبار؛ أعد المحاولة");
    await supabaseAdmin.rpc(
      "_cpay_test_event" as never,
      {
        _actor: actor,
        _gateway: gatewayId,
        _event: "cpay_connection_test_passed",
      } as never,
    );
    return { ok: true, text: "" };
  } catch (e) {
    const message = arabic(e, "تعذّر اختبار الاتصال بخادم C-Pay");
    await record({
      last_test_at: new Date().toISOString(),
      last_test_ok: false,
      last_error: message,
    });
    await supabaseAdmin.rpc(
      "_cpay_test_event" as never,
      {
        _actor: actor,
        _gateway: gatewayId,
        _event: "cpay_connection_test_failed",
      } as never,
    );
    return { ok: false, text: message };
  }
}

/** Reachability only: an answer proves the host serves the path, never that collection is ready. */
export async function cpayCheckReceivers(
  requestUrl: string,
  transport: typeof fetch = fetch,
  orgId?: string,
) {
  cpayTestEnvironment(requestUrl);
  return probeCpayTestPaths(transport, orgId);
}

// Only the public routing selector crosses this boundary, never a credential or school record.
export async function probeCpayTestPaths(transport: typeof fetch = fetch, orgId?: string) {
  const links = orgId
    ? cpaySandboxLinks(orgId)
    : { CallbackUrl: CPAY_CALLBACK_URL, WebhookUrl: CPAY_WEBHOOK_URL };
  const probe = async (url: string, init: RequestInit) => {
    try {
      const r = await transport(url, {
        ...init,
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });
      await r.body?.cancel();
      return {
        reachable: true,
        status: r.status as number | null,
        transportOnly: r.headers.get("X-Rikaz-Cpay-Mode") === "unpaired-test-transport",
        confirmed:
          r.status === 400 &&
          ["sandbox-transport", "unpaired-test-transport"].includes(
            r.headers.get("X-Rikaz-Cpay-Mode") ?? "",
          ),
      };
    } catch {
      return {
        reachable: false,
        status: null as number | null,
        confirmed: false,
        transportOnly: false,
      };
    }
  };
  const [callback, webhook] = await Promise.all([
    probe(links.CallbackUrl, { method: "GET" }),
    probe(links.WebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
  ]);
  return { callback, webhook, checkedAt: new Date().toISOString() };
}

export async function cpayInquire(orgId: string, requestId: string, requestUrl: string) {
  cpayTestEnvironment(requestUrl);
  const { paymentRequest } = await import("./payment-gateway.server");
  const r = await paymentRequest(requestId);
  if (r.org_id !== orgId) throw new Error("غير مصرح");
  const scoped = await cpayGateway(r.gateway_id);
  if (scoped.row.org_id !== orgId || scoped.row.revision !== r.gateway_revision)
    throw new Error("cpay_group_scope");
  try {
    const { accessToken, settings } = await cpayGenerateToken(r.gateway_id, r.school_id, fetch, {
      orgId,
      revision: scoped.row.revision,
    });
    const { cpayRecoverRequest } = await import("./cpay-test.server");
    const outcome = await cpayRecoverRequest(requestId, fetch, {
      settings,
      token: accessToken,
      gatewayId: r.gateway_id,
    });
    return {
      ok: true,
      status: String(outcome.status),
      duplicate: !!outcome.duplicate,
      text: "",
    };
  } catch (e) {
    return {
      ok: false,
      status: String(r.status),
      duplicate: false,
      text: arabic(e, "تعذّر استعلام C-Pay أو لم يجتز الرد التحقق"),
    };
  }
}
