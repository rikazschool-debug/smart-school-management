import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { isConnectionTestBackend } from "./connection-test-policy";

// PHP sign/verify example uses hex. Other examples conflict; require explicit
// agreement on this profile before accepting a notification, never auto-detect.
export type CpayTestSettings = {
  incomingKey: string;
  outgoingKey: string;
  token: string;
  hexProfileConfirmed: boolean;
};
const amount = z.number().finite().nonnegative();
const infoSchema = z.object({
  MerchantId: z.number().int().positive(),
  InvoiceNo: z.string().min(1).max(25),
  DueAmount: amount,
  PaidAmount: amount,
  FeesOnMerchant: amount,
  FeesOnCustomer: amount,
  SettledAmount: amount,
  TotalPaidAmount: amount,
  PaymentStatusId: z.number().int(),
  CPayTransactionId: z.number().int().positive().safe(),
  PspTransactionId: z.string().min(1),
  TransactionTime: z.string().min(1),
  PspResponseMessage: z.string(),
  PspResponseCode: z.string(),
  PspName: z.string(),
  PaymentMethod: z.string(),
  OrderTypeId: z.number().int(),
  PaymentNetworkTransactionNo: z.string(),
  PspOrderId: z.string(),
  ProductId: z.number().int(),
});
const notificationSchema = z.object({ EventTypeId: z.literal(1), PaymentInfo: infoSchema });
export function cpayTestEnvironment(url: string) {
  if (
    !isConnectionTestBackend(process.env["SUPABASE_URL"]) ||
    process.env["RIKAZ_PAYMENT_RUNTIME"] === "production" ||
    new URL(url).hostname === "app.kalmalki.com"
  )
    throw new Error("Test environment only");
}
export function cpaySign(raw: string, key: string) {
  if (!key) throw new Error("Missing signing key");
  return createHmac("sha256", key).update(raw).digest("hex");
}
export function cpayVerify(raw: string, signature: string | null, key: string) {
  if (!key || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(cpaySign(raw, key), "hex");
  const received = Buffer.from(signature, "hex");
  return timingSafeEqual(expected, received);
}
function sameSecret(actual: string | null, expected: string) {
  if (!actual || !expected) return false;
  const a = createHmac("sha256", expected).update(actual).digest();
  const b = createHmac("sha256", expected).update(expected).digest();
  return timingSafeEqual(a, b);
}
export function cpaySettings(): CpayTestSettings {
  return {
    incomingKey: process.env["CPAY_TEST_INCOMING_HMAC"] ?? "",
    outgoingKey: process.env["CPAY_TEST_OUTGOING_HMAC"] ?? "",
    token: process.env["CPAY_TEST_TOKEN_KEY"] ?? "",
    hexProfileConfirmed: process.env["CPAY_TEST_SIGNATURE_PROFILE"] === "confirmed-php-hex",
  };
}
export async function cpayApplyVerifiedPayment(
  info: z.infer<typeof infoSchema>,
  guid: string,
  hash: string,
  gatewayOverride?: string,
) {
  const gatewayId = gatewayOverride ?? process.env["CPAY_TEST_GATEWAY_ID"];
  if (!gatewayId) throw new Error("C-Pay test gateway not configured");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result = await supabaseAdmin.rpc("_cpay_test_confirm", {
    _gateway: gatewayId,
    _merchant: info.MerchantId,
    _invoice: info.InvoiceNo,
    _transaction: info.CPayTransactionId,
    _status: info.PaymentStatusId,
    _amount: info.PaidAmount,
    _due: info.DueAmount,
    _product: info.ProductId,
    _guid: guid,
    _hash: hash,
  });
  if (result.error) throw new Error("C-Pay payment confirmation refused");
  return result.data as { status: string; duplicate?: boolean; collection_id?: string };
}
export async function cpayTestWebhook(request: Request, settings = cpaySettings()) {
  cpayTestEnvironment(request.url);
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 100000) return new Response("Payload too large", { status: 413 });
  if (!settings.hexProfileConfirmed || !settings.outgoingKey)
    return new Response("C-Pay test signature profile not configured", { status: 503 });
  const h = request.headers;
  if (
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(h.get("GUID") ?? "") ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(h.get("TimeStamp") ?? "")
  )
    return new Response("Invalid headers", { status: 400 });
  if (
    !sameSecret(h.get("TokenKey"), settings.token) ||
    !cpayVerify(raw, h.get("Signature"), settings.incomingKey)
  )
    return new Response("Invalid authentication", { status: 401 });
  // Only authenticated envelopes receive signed protocol acknowledgments.
  let code = 7,
    description = "Invalid payment parameters";
  let responseBody: Record<string, unknown> = {};
  if (h.get("MessageTypeId") !== "17") {
    code = 5;
    description = "Invalid Message Type Id";
  } else {
    try {
      const parsed = notificationSchema.parse(JSON.parse(raw));
      // Status 3 occurs only in the example, not the reference table.
      if (
        ![1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].includes(parsed.PaymentInfo.PaymentStatusId)
      ) {
        description = "Unresolved PaymentStatusId";
      } else {
        const outcome = await cpayApplyVerifiedPayment(
          parsed.PaymentInfo,
          h.get("GUID") ?? "",
          createHash("sha256").update(raw).digest("hex"),
        );
        if (outcome.status === "paid" && [5, 10].includes(parsed.PaymentInfo.PaymentStatusId)) {
          code = 1;
          description = "Success";
          const p = parsed.PaymentInfo;
          responseBody = {
            MerchantId: p.MerchantId,
            InvoiceNo: p.InvoiceNo,
            DueAmount: p.DueAmount,
            PaidAmount: p.PaidAmount,
            PaymentStatusId: p.PaymentStatusId,
          };
        } else {
          description = "Payment not confirmed";
        }
      }
    } catch {
      /* Fixed public error, no payment/card/merchant data reflected. */
    }
  }
  const body = JSON.stringify(responseBody);
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      GUID: h.get("GUID") ?? "",
      MessageTypeId: "18",
      ErrorCode: String(code),
      ErrorDesc: description,
      TimeStamp: new Date().toISOString().slice(0, 19).replace("T", " "),
      Signature: cpaySign(body, settings.outgoingKey),
    },
  });
}
export async function cpayTestCallback(request: Request) {
  cpayTestEnvironment(request.url);
  const url = new URL(request.url);
  const required = [
    "OrderId",
    "PaidAmount",
    "PaymentStatusId",
    "ErrorCode",
    "ErrorDesc",
    "Signature",
  ];
  if (
    required.some((key) => url.searchParams.getAll(key).length !== 1) ||
    !/^[1-9]\d*$/.test(url.searchParams.get("OrderId") ?? "") ||
    !/^\d+(?:\.\d{1,3})?$/.test(url.searchParams.get("PaidAmount") ?? "")
  )
    return new Response("Invalid C-Pay return", { status: 400 });
  // Query-string canonicalization is unspecified in the official document.
  // Do not claim its signature is verified or display its asserted success.
  const id = process.env["CPAY_TEST_GATEWAY_ID"];
  if (!id) return new Response("C-Pay test gateway not configured", { status: 503 });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const orderId = Number(url.searchParams.get("OrderId"));
  if (!Number.isSafeInteger(orderId)) return new Response("Invalid C-Pay return", { status: 400 });
  const result = await supabaseAdmin.rpc("_cpay_test_order_get", { _gateway: id, _order: orderId });
  if (result.error || !result.data)
    return new Response("Payment return unavailable", { status: 400 });
  return new Response(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>عودة الدفع — ركاز</title><h1>تم استلام عودة الدفع</h1><p>لم يُعتمد السداد من رابط العودة. راجع حالة العملية في حسابك.</p><a href="/app/family-finance">العودة إلى حسابي</a></html>',
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      },
    },
  );
}
export function cpayInquiryEnvelope(orderId: number, token: string, outgoingKey: string) {
  if (!Number.isSafeInteger(orderId) || orderId <= 0 || !token) throw new Error("Invalid inquiry");
  const body = JSON.stringify({ OrderId: orderId });
  return {
    url: "https://cpay-stg.classera.com/api/PaymentInquiry/",
    body,
    headers: {
      "Content-Type": "application/json",
      GUID: crypto.randomUUID(),
      MessageTypeId: "7",
      Authorization: `Bearer ${token}`,
      TimeStamp: new Date().toISOString().slice(0, 19).replace("T", " "),
      Signature: cpaySign(body, outgoingKey),
    },
  };
}
export function cpayInquiryResult(
  raw: string,
  headers: Headers,
  guid: string,
  incomingKey: string,
  orderId: number,
) {
  if (
    headers.get("GUID") !== guid ||
    headers.get("MessageTypeId") !== "8" ||
    headers.get("ErrorCode") !== "1" ||
    !cpayVerify(raw, headers.get("Signature"), incomingKey)
  )
    throw new Error("Unverified inquiry response");
  const result = z
    .object({ PaymentInfo: infoSchema.extend({ OrderId: z.number().int().positive() }) })
    .parse(JSON.parse(raw));
  if (result.PaymentInfo.OrderId !== orderId) throw new Error("Inquiry order mismatch");
  return result;
}
export async function cpayTestInquiry(
  orderId: number,
  accessToken: string,
  settings: CpayTestSettings,
  transport: typeof fetch = fetch,
) {
  cpayTestEnvironment("http://localhost/api/public/payments/cpay-test/inquiry");
  if (!settings.hexProfileConfirmed || !settings.incomingKey)
    throw new Error("Unconfirmed signature profile");
  const envelope = cpayInquiryEnvelope(orderId, accessToken, settings.outgoingKey);
  const response = await transport(envelope.url, {
    method: "POST",
    headers: envelope.headers,
    body: envelope.body,
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok || response.status >= 300) throw new Error("Inquiry request refused");
  const raw = await response.text();
  if (Buffer.byteLength(raw) > 100000) throw new Error("Inquiry response too large");
  // Read-only result; never calls the collection RPC or trusts browser values.
  return cpayInquiryResult(
    raw,
    response.headers,
    envelope.headers.GUID,
    settings.incomingKey,
    orderId,
  );
}

export async function cpayRecoverRequest(
  requestId: string,
  transport: typeof fetch = fetch,
  stored?: { settings: CpayTestSettings; token: string; gatewayId: string },
) {
  cpayTestEnvironment("http://localhost/api/public/payments/cpay-test/inquiry");
  const settings = stored?.settings ?? cpaySettings();
  const token = stored?.token ?? process.env["CPAY_TEST_ACCESS_TOKEN"];
  if (!token || !settings.hexProfileConfirmed)
    throw new Error("إعداد استعلام C-Pay التجريبي غير مكتمل");
  const { paymentRequest } = await import("./payment-gateway.server");
  const r = await paymentRequest(requestId);
  if (r.gateway_id !== (stored?.gatewayId ?? process.env["CPAY_TEST_GATEWAY_ID"]))
    throw new Error("بوابة اختبار غير مطابقة");
  const order = Number(r.transaction_id);
  if (!Number.isSafeInteger(order) || order <= 0) throw new Error("رقم طلب C-Pay غير متاح");
  const response = await cpayTestInquiry(order, token, settings, transport);
  const p = response.PaymentInfo;
  if (p.PaidAmount !== Number(r.amount) || p.DueAmount !== Number(r.amount) || r.currency !== "SAR")
    throw new Error("مبالغ استعلام C-Pay لا تطابق الطلب");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Only provider-signed order identity can establish this durable binding.
  const bound = await supabaseAdmin.rpc("_cpay_test_bind", {
    _request: r.id,
    _merchant: p.MerchantId,
    _invoice: p.InvoiceNo,
    _order: order,
  });
  if (bound.error) throw new Error("رفض ربط طلب C-Pay بالمدرسة والفاتورة");
  return cpayApplyVerifiedPayment(
    p,
    crypto.randomUUID(),
    createHash("sha256").update(JSON.stringify(response)).digest("hex"),
    stored?.gatewayId,
  );
}
