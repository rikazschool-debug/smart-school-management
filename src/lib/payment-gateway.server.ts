import { integrationOrigins } from "./integration-origins";
import { createHmac, timingSafeEqual } from "node:crypto";
import {
  allowedGatewayUrl,
  createPaymentBody,
  fieldValue,
  gatewaySchema,
  paymentCallbackUrl,
  setField,
  verifiedPayment,
  type GatewayConfig,
} from "./payment-gateway";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isConnectionTestBackend, isProductionPaymentBackend } from "./connection-test-policy";

type Row = Record<string, unknown>;
export function testEnvironment() {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("بوابة الدفع متاحة على بيئة الاختبار فقط");
}
export function productionEnvironment() {
  const url = process.env["SUPABASE_URL"];
  if (process.env["RIKAZ_PAYMENT_RUNTIME"] !== "production" || !url || isConnectionTestBackend(url))
    return false;
  return isProductionPaymentBackend(url) || url === process.env["RIKAZ_PAYMENT_DATABASE_ORIGIN"];
}
export function paymentEnvironment() {
  if (!productionEnvironment()) testEnvironment();
}
export function paymentPublicOrigin(requestUrl: string) {
  paymentEnvironment();
  if (!productionEnvironment()) return new URL(requestUrl).origin;
  const origin = process.env["RIKAZ_PUBLIC_ORIGIN"]?.replace(/\/$/, "");
  if (origin !== integrationOrigins.app)
    throw new Error("عنوان عودة الدفع الإنتاجي غير مهيّأ على الخادم");
  return origin;
}
async function aesKey() {
  const secret = process.env["PAYMENT_GATEWAY_CRED_KEY"];
  if (!secret) throw new Error("حفظ أسرار البوابة غير مهيّأ");
  if (productionEnvironment() && Buffer.byteLength(secret, "utf8") < 32)
    throw new Error("مفتاح تشفير اعتمادات الإنتاج غير صالح");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function encryptCredentials(value: Row, gatewayId: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode(gatewayId),
      },
      await aesKey(),
      new TextEncoder().encode(JSON.stringify(value)),
    ),
  );
  return JSON.stringify({ iv: Array.from(iv), ct: Array.from(ct) });
}
export async function decryptCredentials(value: string, gatewayId: string): Promise<Row> {
  const d = JSON.parse(value) as { iv: number[]; ct: number[] };
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(d.iv),
      additionalData: new TextEncoder().encode(gatewayId),
    },
    await aesKey(),
    new Uint8Array(d.ct),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as Row;
}
export async function gateway(id: string) {
  paymentEnvironment();
  const r = await supabaseAdmin.from("pg_gateways").select("*").eq("id", id).single();
  if (r.error || !r.data) throw new Error("بوابة غير متاحة");
  const config = gatewaySchema.parse(r.data.config);
  if (productionEnvironment() && config.simulated)
    throw new Error("المحاكاة غير متاحة على الإنتاج");
  if (!productionEnvironment() && config.environment !== "test")
    throw new Error("معاينة Lovable لا تستخدم اعتماد بوابة إنتاجية");
  return {
    row: r.data,
    config,
    credentials: await decryptCredentials(r.data.credential_cipher, r.data.org_id),
  };
}
function hosts() {
  return (process.env["PAYMENT_GATEWAY_HOSTS"] ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
export function authHeaders(c: GatewayConfig, secrets: Row) {
  const value = String(secrets["key"] ?? "");
  const user = String(secrets["username"] ?? ""),
    pass = String(secrets["password"] ?? "");
  if (c.auth === "basic" ? !user && !pass : !value) throw new Error("بيانات المصادقة مطلوبة");
  const h = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json",
  });
  try {
    if (c.auth !== "basic" && /[\r\n\0]/.test(value)) throw new Error();
    if (c.auth === "header") h.set(c.header, value);
    else
      h.set(
        "Authorization",
        c.auth === "bearer"
          ? `Bearer ${value}`
          : `Basic ${Buffer.from(user + ":" + pass, "utf8").toString("base64")}`,
      );
  } catch {
    throw new Error("بيانات المصادقة غير صالحة للترويسة؛ راجع الحقل المحمي دون مشاركته");
  }
  return h;
}
export async function provider(
  c: GatewayConfig,
  secrets: Row,
  path: string,
  method: "GET" | "POST" | "PUT",
  body?: Row,
  requestKey?: string,
) {
  paymentEnvironment();
  const base = new URL(c.baseUrl);
  const url = new URL(path, c.baseUrl);
  const production = productionEnvironment();
  if (
    url.origin !== base.origin ||
    (production && c.simulated) ||
    (!production &&
      (!allowedGatewayUrl(c.baseUrl, hosts(), c.simulated) ||
        !allowedGatewayUrl(url.href, hosts(), c.simulated)))
  )
    throw new Error("عنوان HTTPS غير معتمد؛ لا يمكن اختبار هذه الوجهة أو تفعيلها");
  const headers = authHeaders(c, secrets);
  if (requestKey && c.idempotencyHeader) headers.set(c.idempotencyHeader, requestKey);
  if (production) {
    const { paymentJson } = await import("./payment-transport.server");
    return paymentJson(url.href, [base.hostname.toLowerCase()], method, headers, body);
  }
  if (c.simulated) {
    if (method === "GET")
      return {
        simulated: true,
        headersReady: headers.has(c.auth === "header" ? c.header : "Authorization"),
      };
    const amount = Number(fieldValue(body, c.amountField)),
      currency = fieldValue(body, c.currencyField),
      reference = String(fieldValue(body, c.referenceField) ?? "");
    if (!Number.isFinite(amount) || amount <= 0 || currency !== "SAR" || !reference)
      throw new Error("رفض المزوّد المحاكى حقول إنشاء الدفع");
    const response: Row = {};
    setField(response, c.transactionField, crypto.randomUUID());
    setField(
      response,
      c.urlField,
      `https://simulator.rikaz.test/checkout/${encodeURIComponent(reference)}`,
    );
    return response;
  }
  try {
    const response = await fetch(url, {
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    // Never follow a redirect carrying credentials; a separately approved origin must be configured explicitly.
    if (response.status >= 300 && response.status < 400) throw new Error("إعادة توجيه غير مسموحة");
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`رفض المزوّد الاتصال (${response.status})`);
    }
    const text = await response.text();
    if (text.length > 100000) throw new Error("استجابة أكبر من الحد المسموح");
    return JSON.parse(text) as Row;
  } catch (e) {
    if (e instanceof Error && /^(إعادة توجيه|رفض المزوّد|استجابة أكبر)/.test(e.message)) throw e;
    throw new Error("تعذّر الاتصال بالمزوّد أو قراءة الاستجابة");
  }
}
export function simulatedPayload(
  c: GatewayConfig,
  r: { id: string; amount: number; transaction_id: string },
  status: string,
) {
  const body: Row = {};
  setField(body, c.statusField, status);
  setField(body, c.verifiedAmountField, c.unit === "minor" ? Math.round(r.amount * 100) : r.amount);
  setField(body, c.verifiedCurrencyField, "SAR");
  setField(body, c.verifiedReferenceField, r.id);
  setField(body, c.verifiedTransactionField, r.transaction_id);
  return body;
}
export function validSignature(secret: string, body: string, signature: string | null) {
  if (!secret || !signature || !/^(sha256=)?[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  const received = Buffer.from(signature.replace(/^sha256=/, ""), "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
export async function paymentRequest(id: string) {
  const r = await supabaseAdmin.from("pg_requests").select("*").eq("id", id).single();
  if (r.error || !r.data) throw new Error("طلب دفع غير متاح");
  return r.data;
}
export async function confirm(id: string, c: GatewayConfig, body: unknown) {
  const p = verifiedPayment(c, body);
  const result = await supabaseAdmin.rpc(
    (productionEnvironment() ? "_pg_confirm_live" : "_pg_confirm") as never,
    {
      _request: id,
      _status: p.status,
      _transaction: p.transaction,
      _reference: p.reference,
      _amount: p.amount,
      _currency: p.currency,
    } as never,
  );
  if (result.error) throw new Error("بيانات التأكيد لا تطابق الطلب أو تعذّر تسجيل السداد");
  return result.data as {
    status: string;
    collection_id?: string;
    duplicate?: boolean;
  };
}
export async function isLiveCpay(id: string) {
  if (!productionEnvironment()) return false;
  const g = await supabaseAdmin.from("pg_gateways").select("config").eq("id", id).single();
  if (g.error || !g.data) throw new Error("بوابة غير متاحة");
  return (g.data.config as Row)["provider"] === "cpay";
}
export async function createHosted(id: string, origin: string, actor?: string) {
  const r = await paymentRequest(id);
  if (actor && (await isLiveCpay(r.gateway_id))) {
    const { createLiveCheckout } = await import("./cpay-live.server");
    return createLiveCheckout(r, actor);
  }
  if (r.checkout_url && r.transaction_id) return { id, url: r.checkout_url };
  const g = await gateway(r.gateway_id);
  const c = g.config;
  const production = productionEnvironment();
  if (production && (c.environment !== "production" || c.simulated))
    throw new Error("بوابة غير مفعّلة للإنتاج");
  if (
    production &&
    (g.row.revision !== r.gateway_revision || !g.row.last_test_ok || !g.row.last_payment_test_at)
  )
    throw new Error("تغيّر اعتماد البوابة أو إصدار إعدادها؛ لم يُرسل طلب للمزوّد");
  if (production) {
    const claim = await supabaseAdmin
      .from("pg_requests")
      .update({ creation_state: "creating" } as never)
      .eq("id", id)
      .eq("creation_state" as never, "new")
      .select("id");
    if (claim.error || !claim.data?.length)
      throw new Error("طلب إنشاء الدفع قيد التنفيذ أو يحتاج مراجعة؛ لن يُرسل مرة ثانية");
  }
  const body = createPaymentBody(c, Number(r.amount), r.id);
  if (c.returnUrlField)
    setField(
      body,
      c.returnUrlField,
      paymentCallbackUrl(origin, String(r.gateway_id), r.id, String(r.request_key)),
    );
  let output: Row;
  try {
    output = await provider(c, g.credentials, c.createPath, c.createMethod, body, r.id);
  } catch (e) {
    if (production)
      await supabaseAdmin
        .from("pg_requests")
        .update({ creation_state: "unknown" } as never)
        .eq("id", id)
        .eq("creation_state" as never, "creating");
    throw e;
  }
  const transaction = String(fieldValue(output, c.transactionField) ?? "");
  const link = c.simulated
    ? `${origin}/app/payment-test?request=${r.id}`
    : String(fieldValue(output, c.urlField) ?? "");
  if (!transaction || transaction.length > 200)
    throw new Error("المزوّد لم يُرجع رابط دفع أو معرّف عملية صالحًا");
  if (production) {
    const { resolvePaymentUrl } = await import("./payment-transport.server");
    await resolvePaymentUrl(link, [
      new URL(c.baseUrl).hostname,
      ...c.checkoutHosts
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ]);
  } else if (!c.simulated && !allowedGatewayUrl(link, hosts()))
    throw new Error("رابط صفحة الدفع خارج النطاقات المعتمدة");
  // Compare-and-set: concurrent creation cannot replace the transaction attached to this request.
  const saved = await supabaseAdmin
    .from("pg_requests")
    .update({
      transaction_id: transaction,
      checkout_url: link,
      ...(production ? { creation_state: "ready" } : {}),
    } as never)
    .eq("id", id)
    .is("transaction_id", null)
    .select("id");
  if (saved.error) throw new Error("تعذّر حفظ عملية الدفع");
  const final = await paymentRequest(id);
  return { id, url: final.checkout_url ?? link };
}
