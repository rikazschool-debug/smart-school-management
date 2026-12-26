import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { isConnectionTestBackend } from "./connection-test-policy";

// C-Pay confirmed HMAC-SHA256 as lowercase 64-character hex, using one product HMAC key.
export type CpayTestSettings = { productKey: string; token: string };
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
  // Not required by the documented PaymentInfo shape; when supplied it must agree with Rikaz SAR requests.
  CurrencyCode: z.literal("SAR").optional(),
});
export const notificationSchema = z.object({
  EventTypeId: z.literal(1),
  PaymentInfo: infoSchema,
});
/** V2 page 7: a refund event is distinct from PaymentInfo and never authorizes collection. */
export const refundNotificationSchema = z.object({
  EventTypeId: z.literal(2),
  RefundInfo: z
    .object({
      OrderId: z.number().int().positive().safe(),
      ProductId: z.number().int().positive().safe(),
      MerchantId: z.number().int().positive().safe(),
      RefundStatusId: z.number().int().positive().safe(),
      RefundedAmount: amount.positive(),
      TotalRefundedAmount: amount.positive(),
    })
    .refine((p) => p.RefundedAmount <= p.TotalRefundedAmount),
});
type RefundInfo = z.infer<typeof refundNotificationSchema>["RefundInfo"];

/** Accept the original seconds-only format and the V2 fractional UTC example, without altering signed bytes. */
export function cpayWebhookTimestamp(value: string | null) {
  const match = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})(?:\.\d{1,9} \+0000 UTC)?$/.exec(
    value ?? "",
  );
  if (!match?.[1]) return false;
  const iso = match[1].replace(" ", "T") + "Z";
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19) + "Z" === iso;
}
export const CPAY_PAYMENT_STATUSES = {
  3: "approved",
  4: "rejected",
  7: "refunded",
  10: "paid",
  13: "partially_refunded",
  14: "not_paid",
} as const;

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
  return createHmac("sha256", key).update(raw, "utf8").digest("hex");
}
export function cpayVerify(raw: string, signature: string | null, key: string) {
  if (!key || !signature || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = Buffer.from(cpaySign(raw, key), "hex");
  const received = Buffer.from(signature, "hex");
  return timingSafeEqual(expected, received);
}
export function sameSecret(actual: string | null, expected: string) {
  if (!actual || !expected) return false;
  const a = createHmac("sha256", expected).update(actual).digest();
  const b = createHmac("sha256", expected).update(expected).digest();
  return timingSafeEqual(a, b);
}
export function cpaySettings(): CpayTestSettings {
  const legacyIncoming = process.env["CPAY_TEST_INCOMING_HMAC"];
  const legacyOutgoing = process.env["CPAY_TEST_OUTGOING_HMAC"];
  return {
    productKey:
      process.env["CPAY_TEST_PRODUCT_HMAC"] ??
      (legacyIncoming && legacyIncoming === legacyOutgoing ? legacyIncoming : ""),
    token: process.env["CPAY_TEST_TOKEN_KEY"] ?? "",
  };
}

function one(params: URLSearchParams, key: string) {
  const values = params.getAll(key);
  if (values.length !== 1 || values[0] === undefined) throw new Error("Invalid C-Pay return");
  return values[0];
}
function integer(value: string) {
  if (!/^-?\d+$/.test(value)) throw new Error("Invalid C-Pay return");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error("Invalid C-Pay return");
  return parsed;
}
/** Compact JSON, alphabetical financial keys, integer identifiers and the shortest numeric PaidAmount. */
export function cpayCallbackCanonical(params: URLSearchParams) {
  const paidRaw = one(params, "PaidAmount");
  if (!/^\d+(?:\.\d+)?$/.test(paidRaw)) throw new Error("Invalid C-Pay return");
  const paid = Number(paidRaw);
  if (!Number.isFinite(paid)) throw new Error("Invalid C-Pay return");
  const orderId = integer(one(params, "OrderId"));
  const paymentStatusId = integer(one(params, "PaymentStatusId"));
  if (orderId <= 0 || paymentStatusId <= 0) throw new Error("Invalid C-Pay return");
  const entries: [string, string | number][] = [
    ["ErrorCode", integer(one(params, "ErrorCode"))],
    ["ErrorDesc", one(params, "ErrorDesc")],
    ["OrderId", orderId],
    ["PaidAmount", paid],
    ["PaymentStatusId", paymentStatusId],
  ];
  for (const key of ["PaymentId", "TransactionId", "ReferenceId"]) {
    const values = params.getAll(key);
    if (values.length > 1) throw new Error("Invalid C-Pay return");
    if (values.length === 1 && values[0] !== undefined) entries.push([key, values[0]]);
  }
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify(Object.fromEntries(entries));
}
export function cpayTestCallbackSignature(request: Request, key = cpaySettings().productKey) {
  const params = new URL(request.url).searchParams;
  return !!key && cpayVerify(cpayCallbackCanonical(params), one(params, "Signature"), key);
}
export async function cpayTestCallback(request: Request, settings = cpaySettings()) {
  cpayTestEnvironment(request.url);
  if (!settings.productKey)
    return new Response("C-Pay test signature is not configured", {
      status: 503,
    });
  try {
    if (!cpayTestCallbackSignature(request, settings.productKey))
      return new Response("Invalid C-Pay return signature", { status: 401 });
  } catch {
    return new Response("Invalid C-Pay return", { status: 400 });
  }
  const id = process.env["CPAY_TEST_GATEWAY_ID"];
  if (!id) return new Response("C-Pay test gateway not configured", { status: 503 });
  const url = new URL(request.url);
  const orderId = integer(url.searchParams.get("OrderId") ?? "");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result = await supabaseAdmin.rpc("_cpay_test_order_get", {
    _gateway: id,
    _order: orderId,
  });
  if (result.error || !result.data)
    return new Response("Payment return unavailable", { status: 400 });
  return new Response(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>عودة الدفع — ركاز</title><h1>تم استلام عودة الدفع</h1><p>لم يُعتمد السداد من رابط العودة. راجع حالة العملية في حسابك داخل ركاز.</p></html>',
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

type InquiryResponse = Awaited<ReturnType<typeof cpayTestInquiry>>;
export type CpayInquiryRunner = (orderId: number) => Promise<InquiryResponse>;

/** RefundStatusId is not PaymentStatusId. Only a signed Inquiry may establish a refund review state. */
export function cpayRefundStatus(refund: RefundInfo, p: InquiryResponse["PaymentInfo"]) {
  if (
    p.OrderId !== refund.OrderId ||
    p.ProductId !== refund.ProductId ||
    p.MerchantId !== refund.MerchantId ||
    p.CurrencyCode !== "SAR" ||
    refund.TotalRefundedAmount > p.DueAmount ||
    (p.PaymentStatusId !== 7 && p.PaymentStatusId !== 13)
  )
    throw new Error("Refund inquiry mismatch");
  return CPAY_PAYMENT_STATUSES[p.PaymentStatusId];
}

async function reconcileTestRefund(
  refund: RefundInfo,
  guid: string,
  hash: string,
  gatewayId: string,
  inquire: CpayInquiryRunner,
) {
  const p = (await inquire(refund.OrderId)).PaymentInfo;
  const expected = cpayRefundStatus(refund, p);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const binding = await supabaseAdmin.rpc("_cpay_test_notification_order", {
    _gateway: gatewayId,
    _merchant: p.MerchantId,
    _invoice: p.InvoiceNo,
    _guid: guid,
    _hash: hash,
  });
  if (binding.error || !binding.data) throw new Error("Refund binding refused");
  const bound = binding.data as {
    order_id: number;
    replay: { status?: string } | null;
  };
  if (bound.order_id !== refund.OrderId) throw new Error("Refund order mismatch");
  // Existing durable replay and confirmation paths record refund status only. Never call a refund API.
  if (bound.replay)
    return bound.replay.status === "refunded" || bound.replay.status === "partially_refunded";
  const outcome = await cpayApplyVerifiedPayment(p, guid, hash, gatewayId);
  return outcome.status === expected;
}
export async function cpayTestWebhook(
  request: Request,
  settings = cpaySettings(),
  inquire?: CpayInquiryRunner,
) {
  cpayTestEnvironment(request.url);
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 100000) return new Response("Payload too large", { status: 413 });
  if (!settings.productKey || !settings.token)
    return new Response("C-Pay test credentials are not configured", {
      status: 503,
    });
  const h = request.headers;
  const guid = h.get("GUID") ?? "";
  if (
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(guid) ||
    !cpayWebhookTimestamp(h.get("TimeStamp"))
  )
    return new Response("Invalid headers", { status: 400 });
  if (
    !sameSecret(h.get("TokenKey"), settings.token) ||
    !cpayVerify(raw, h.get("Signature"), settings.productKey)
  )
    return new Response("Invalid authentication", { status: 401 });
  const gatewayId = process.env["CPAY_TEST_GATEWAY_ID"];
  if (!gatewayId) return new Response("C-Pay test gateway not configured", { status: 503 });

  // Only authenticated envelopes receive signed protocol acknowledgments.
  let code = 7,
    description = "Invalid payment parameters";
  let responseBody: Record<string, unknown> = {};
  if (h.get("MessageTypeId") !== "17") {
    code = 5;
    description = "Invalid Message Type Id";
  } else {
    try {
      const payload: unknown = JSON.parse(raw);
      const refund = refundNotificationSchema.safeParse(payload);
      const runInquiry =
        inquire ??
        (async (orderId: number) => {
          const token = process.env["CPAY_TEST_ACCESS_TOKEN"];
          if (!token) throw new Error("C-Pay inquiry access token is not configured");
          return cpayTestInquiry(orderId, token, settings);
        });
      if (refund.success) {
        if (
          await reconcileTestRefund(
            refund.data.RefundInfo,
            guid,
            createHash("sha256").update(raw).digest("hex"),
            gatewayId,
            runInquiry,
          )
        ) {
          code = 1;
          description = "Success";
        }
      } else {
        const parsed = notificationSchema.parse(payload);
        const p = parsed.PaymentInfo;
        const expectedStatus =
          CPAY_PAYMENT_STATUSES[p.PaymentStatusId as keyof typeof CPAY_PAYMENT_STATUSES];
        if (!expectedStatus) {
          description = "Unresolved PaymentStatusId";
        } else {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const binding = await supabaseAdmin.rpc("_cpay_test_notification_order", {
            _gateway: gatewayId,
            _merchant: p.MerchantId,
            _invoice: p.InvoiceNo,
            _guid: guid,
            _hash: createHash("sha256").update(raw).digest("hex"),
          });
          if (binding.error || !binding.data) throw new Error("Notification binding refused");
          const bound = binding.data as {
            order_id: number;
            replay: { status?: string } | null;
          };
          let outcome: { status?: string };
          if (bound.replay) {
            // A byte-identical GUID replay returns the stored result without another Inquiry or collection.
            outcome = bound.replay;
          } else {
            const inquiry = await runInquiry(bound.order_id);
            const confirmed = inquiry.PaymentInfo;
            const fields = [
              "MerchantId",
              "InvoiceNo",
              "DueAmount",
              "PaidAmount",
              "PaymentStatusId",
              "CPayTransactionId",
              "ProductId",
              "CurrencyCode",
            ] as const;
            if (fields.some((field) => confirmed[field] !== p[field]))
              throw new Error("Inquiry mismatch");
            // The signed, matching Payment Inquiry—not the notification—is the authority passed to Rikaz.
            outcome = await cpayApplyVerifiedPayment(
              confirmed,
              guid,
              createHash("sha256").update(raw).digest("hex"),
              gatewayId,
            );
          }
          if (outcome.status === expectedStatus) {
            code = 1;
            description = "Success";
            if (p.PaymentStatusId === 10) {
              responseBody = {
                MerchantId: p.MerchantId,
                InvoiceNo: p.InvoiceNo,
                DueAmount: p.DueAmount,
                PaidAmount: p.PaidAmount,
                PaymentStatusId: p.PaymentStatusId,
              };
            }
          } else {
            description = "Payment not confirmed";
          }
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
      GUID: guid,
      MessageTypeId: "18",
      ErrorCode: String(code),
      ErrorDesc: description,
      TimeStamp: new Date().toISOString().slice(0, 19).replace("T", " "),
      Signature: cpaySign(body, settings.productKey),
    },
  });
}

export function cpayInquiryEnvelope(orderId: number, token: string, productKey: string) {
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
      Signature: cpaySign(body, productKey),
    },
  };
}
export function cpayInquiryResult(
  raw: string,
  headers: Headers,
  guid: string,
  productKey: string,
  orderId: number,
) {
  if (
    headers.get("GUID") !== guid ||
    headers.get("MessageTypeId") !== "8" ||
    headers.get("ErrorCode") !== "1" ||
    !cpayVerify(raw, headers.get("Signature"), productKey)
  )
    throw new Error("Unverified inquiry response");
  const result = z
    .object({
      PaymentInfo: infoSchema.extend({ OrderId: z.number().int().positive() }),
    })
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
  if (!settings.productKey) throw new Error("Missing product HMAC key");
  const envelope = cpayInquiryEnvelope(orderId, accessToken, settings.productKey);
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
  return cpayInquiryResult(
    raw,
    response.headers,
    envelope.headers.GUID,
    settings.productKey,
    orderId,
  );
}

/** Only a signed Payment Inquiry response may enter this function; notifications never call it directly. */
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
  return result.data as {
    status: string;
    duplicate?: boolean;
    collection_id?: string;
  };
}
export async function cpayRecoverRequest(
  requestId: string,
  transport: typeof fetch = fetch,
  stored?: { settings: CpayTestSettings; token: string; gatewayId: string },
) {
  cpayTestEnvironment("http://localhost/api/public/payments/cpay-test/inquiry");
  const settings = stored?.settings ?? cpaySettings();
  const token = stored?.token ?? process.env["CPAY_TEST_ACCESS_TOKEN"];
  if (!token || !settings.productKey) throw new Error("إعداد استعلام C-Pay التجريبي غير مكتمل");
  const { paymentRequest } = await import("./payment-gateway.server");
  const r = await paymentRequest(requestId);
  if (r.gateway_id !== (stored?.gatewayId ?? process.env["CPAY_TEST_GATEWAY_ID"]))
    throw new Error("بوابة اختبار غير مطابقة");
  const order = Number(r.transaction_id);
  if (!Number.isSafeInteger(order) || order <= 0) throw new Error("رقم طلب C-Pay غير متاح");
  const response = await cpayTestInquiry(order, token, settings, transport);
  const p = response.PaymentInfo;
  if (p.PaidAmount !== Number(r.amount) || p.DueAmount !== Number(r.amount) || r.currency !== "SAR")
    throw new Error("مبالغ أو عملة استعلام C-Pay لا تطابق الطلب");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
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
