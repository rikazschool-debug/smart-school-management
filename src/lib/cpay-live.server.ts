import { createHash } from "node:crypto";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  approvedCpayOrigin,
  cpayReceiverReady,
  liveCpayGateway,
  liveCpayGroup,
  liveInquiry,
  pinnedPost,
} from "./cpay-merchant.server";
import { signedCpayAuthentication } from "./cpay-management.server";
import { createCpayCheckout } from "./cpay-v2-checkout.server";
import {
  cpayTestCallbackSignature,
  cpayVerify,
  sameSecret,
  notificationSchema,
  refundNotificationSchema,
  cpayRefundStatus,
  cpayWebhookTimestamp,
  cpaySign,
  CPAY_PAYMENT_STATUSES,
} from "./cpay-test.server";
import { resolvePaymentUrl } from "./payment-transport.server";
import { CPAY_RECEIVER_ORIGIN, cpayReceiverGroup } from "./cpay-management";
import type { paymentRequest } from "./payment-gateway.server";
type RequestRow = Awaited<ReturnType<typeof paymentRequest>>;
type Bound = Awaited<ReturnType<typeof liveCpayGateway>>;
type Payment = Awaited<ReturnType<typeof liveInquiry>>["PaymentInfo"];
async function rpc(name: string, args: Record<string, unknown>) {
  const r = (await supabaseAdmin.rpc(name as never, args as never)) as {
    error: unknown;
    data: unknown;
  };
  if (r.error || !r.data) throw new Error("cpay_binding");
  return r.data as unknown;
}
export async function createLiveCheckout(r: RequestRow, actor: string) {
  const origin = approvedCpayOrigin();
  if (!actor || actor !== r.guardian_id || !origin || !cpayReceiverReady())
    throw new Error("cpay_unavailable");
  const { row, keys, org } = await liveCpayGateway(r.gateway_id);
  const config = row.config;
  if (
    !row.last_test_ok ||
    !keys.checkout ||
    org !== r.org_id ||
    config.schoolId !== r.school_id ||
    row.revision !== r.gateway_revision ||
    r.currency !== "SAR"
  )
    throw new Error("cpay_scope");
  const action = (step: string, guid?: string, order?: number, link?: string) =>
    rpc("_cpay_live_checkout", {
      _actor: actor,
      _request: r.id,
      _step: step,
      _guid: guid ?? null,
      _order: order ?? null,
      _link: link ?? null,
    });
  const validateCheckout = async (url: string) => {
    if (new URL(url).origin !== origin) throw new Error("cpay_pin");
    await resolvePaymentUrl(url, [new URL(origin).hostname]);
  };
  if (r.checkout_url && r.transaction_id) {
    const url = z
      .string()
      .url()
      .parse(await action("existing"));
    await validateCheckout(url);
    return { id: r.id, url };
  }
  const amountHalalas = Math.round(Number(r.amount) * 100);
  if (!Number.isSafeInteger(amountHalalas) || amountHalalas / 100 !== Number(r.amount))
    throw new Error("cpay_amount");
  const claim = z
    .object({
      invoice: z.string(),
      guid: z.string().uuid(),
      phone: z.string(),
      email: z.string(),
      name: z.string(),
      userId: z.number().int().positive().safe(),
    })
    .parse(await action("claim"));
  try {
    const { accessToken } = await signedCpayAuthentication(
      config.productId,
      keys.secretKey,
      { productKey: keys.productKey, token: keys.tokenKey },
      pinnedPost,
      origin,
    );
    return await createCpayCheckout(
      {
        scope: {
          organization: org,
          gateway: row.id,
          school: config.schoolId,
          merchantId: config.merchantId,
          currencyCode: "SAR",
          amountHalalas,
          invoiceTypeId: keys.checkout.invoiceTypeId,
        },
        requestId: r.id,
        revision: row.revision,
        invoiceNo: claim.invoice,
        guid: claim.guid,
      },
      {
        invoiceNo: claim.invoice,
        fullName: claim.name,
        userId: claim.userId,
        userPhone: claim.phone,
        username: String(claim.userId),
        userEmail: claim.email,
        languageCode: "ar",
      },
      keys.checkout.methodId,
      { token: accessToken, productKey: keys.productKey },
      keys.checkout.replies,
      { environment: "production", origin },
      {
        transport: pinnedPost,
        validateCheckout,
        authorize: async () => cpayReceiverReady() && (await action("check", claim.guid)) === true,
        bind: async (_, order, url) => (await action("commit", claim.guid, order, url)) === true,
      },
    );
  } catch {
    // One-shot. Even if the provider accepted an order but the reply was lost, never send it again.
    await supabaseAdmin
      .from("pg_requests")
      .update({ creation_state: "unknown" } as never)
      .eq("id", r.id)
      .eq("gateway_id", row.id)
      .eq("creation_state" as never, "creating")
      .is("transaction_id", null);
    throw new Error("لم يتأكد إنشاء رابط الدفع. راجع حالة الطلب قبل المحاولة مجددًا.");
  }
}
type Info = z.infer<typeof notificationSchema>["PaymentInfo"];
const resultShape = z.object({
  order: z.number().positive().int().safe().optional(),
  replay: z.object({ status: z.string(), duplicate: z.boolean().optional() }).optional(),
});
async function result(bound: Bound, p: Info, guid: string, hash: string, order: number | null) {
  const { row } = bound;
  if (
    p.ProductId !== row.config.productId ||
    p.MerchantId !== row.config.merchantId ||
    p.CurrencyCode !== "SAR"
  )
    throw new Error("cpay_identity");
  return resultShape.parse(
    await rpc("_cpay_live_result", {
      _gateway: row.id,
      _revision: row.revision,
      _merchant: p.MerchantId,
      _product: p.ProductId,
      _invoice: p.InvoiceNo,
      _guid: guid,
      _hash: hash,
      _order: order,
      _transaction: p.CPayTransactionId,
      _status: p.PaymentStatusId,
      _due: p.DueAmount,
      _paid: p.PaidAmount,
    }),
  );
}
export async function checkLiveRequest(r: RequestRow, actor: string) {
  if (!actor || r.guardian_id !== actor || !r.transaction_id) throw new Error("cpay_request");
  return inquireBoundRequest(r);
}
export async function checkMerchantRequest(actor: string, org: string, id: string) {
  const { cpayWorkspaceRead } = await import("./cpay-management.server");
  const access = await cpayWorkspaceRead(actor, org, "https://app.kalmalki.com");
  if (access.access !== "production-read" || !access.merchantSetup || !cpayReceiverReady())
    throw new Error("cpay_access");
  const { paymentRequest } = await import("./payment-gateway.server");
  const r = await paymentRequest(id);
  if (
    r.org_id !== org ||
    !r.transaction_id ||
    r.status !== "pending" ||
    !access.schools.some((s) => s.id === r.school_id)
  )
    throw new Error("cpay_scope");
  const status = await inquireBoundRequest(r);
  return { ok: true, status: status.status, duplicate: false, text: "" };
}
async function inquireBoundRequest(r: RequestRow) {
  const bound = await liveCpayGateway(r.gateway_id);
  if (
    bound.org !== r.org_id ||
    bound.row.config.schoolId !== r.school_id ||
    bound.row.revision !== r.gateway_revision
  )
    throw new Error("cpay_scope");
  const p = (await liveInquiry(bound.row, bound.keys, Number(r.transaction_id))).PaymentInfo;
  if (p.OrderId !== Number(r.transaction_id) || p.DueAmount !== Number(r.amount))
    throw new Error("cpay_order_mismatch");
  const hash = createHash("sha256").update(JSON.stringify(p)).digest("hex");
  const saved = await result(bound, p, crypto.randomUUID(), hash, p.OrderId);
  return { status: saved.replay?.status === "paid" ? "paid" : "pending" };
}
const rejection = () =>
  new Response("Payment verification unavailable", {
    status: 400,
    headers: { "Cache-Control": "no-store" },
  });
async function bodyText(req: Request) {
  if (!req.body || Number(req.headers.get("content-length") ?? 0) > 100000) throw new Error("size");
  const reader = req.body.getReader(),
    parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 100000) {
      await reader.cancel();
      throw new Error("size");
    }
    parts.push(value);
  }
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(parts));
}
function acknowledgement(guid: string, key: string, body: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      GUID: guid,
      MessageTypeId: "18",
      ErrorCode: "1",
      ErrorDesc: "Success",
      Timestamp: new Date().toISOString().slice(0, 19).replace("T", " "),
      Signature: cpaySign(body, key),
    },
  });
}
export async function liveCpayReceiver(req: Request) {
  try {
    const url = new URL(req.url);
    const callback = req.method === "GET" && url.pathname === "/api/public/payments/callback";
    if (
      !cpayReceiverReady() ||
      url.origin !== CPAY_RECEIVER_ORIGIN ||
      (!callback && (req.method !== "POST" || url.pathname !== "/api/public/payments/webhook"))
    )
      return rejection();
    const org = cpayReceiverGroup(url.searchParams);
    const group = await liveCpayGroup(org);
    const key = group.productKey;
    if (callback) {
      if (!cpayTestCallbackSignature(req, key)) return rejection();
      // The browser return is informational only. A signed order must still belong
      // to exactly one request under this group's verified school and revision.
      const order = String(Number(url.searchParams.get("OrderId")));
      const matches = await supabaseAdmin
        .from("pg_requests")
        .select("org_id,gateway_id,gateway_revision,school_id,transaction_id")
        .eq("org_id", org)
        .eq("transaction_id", order)
        .eq("creation_state" as never, "ready")
        .in(
          "gateway_id",
          group.profiles.map((p) => p.id),
        )
        .limit(2);
      const r = matches.data?.[0];
      if (
        matches.error ||
        matches.data?.length !== 1 ||
        !r ||
        r.org_id !== org ||
        r.transaction_id !== order ||
        !group.profiles.some(
          (p) =>
            p.id === r.gateway_id &&
            p.revision === r.gateway_revision &&
            p.config.schoolId === r.school_id &&
            p.org_id === org,
        )
      )
        return rejection();
      return new Response("تم استلام العودة. تحقق من حالة السداد داخل ركاز.", {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          "X-Robots-Tag": "noindex",
        },
      });
    }
    const h = req.headers,
      guid = z.string().uuid().parse(h.get("GUID"));
    if (
      h.get("MessageTypeId") !== "17" ||
      !sameSecret(h.get("TokenKey"), group.tokenKey) ||
      !cpayWebhookTimestamp(h.get("Timestamp"))
    )
      return rejection();
    const raw = await bodyText(req);
    if (!cpayVerify(raw, h.get("Signature"), key)) return rejection();
    const payload: unknown = JSON.parse(raw);
    const hash = createHash("sha256").update(raw).digest("hex");
    const refund = refundNotificationSchema.safeParse(payload);
    const payment = notificationSchema.safeParse(payload);
    const notice = refund.success
      ? refund.data.RefundInfo
      : payment.success
        ? payment.data.PaymentInfo
        : null;
    if (!notice || notice.ProductId !== group.productId) return rejection();
    // Resolve both payment and refund notices by authenticated merchant/product,
    // never by profile order or a browser-supplied school. Retain PR #41's revision/key checks.
    const profiles = group.profiles.filter(
      (profile) =>
        profile.org_id === org &&
        profile.config.merchantId === notice.MerchantId &&
        profile.config.productId === notice.ProductId,
    );
    const profile = profiles[0];
    if (profiles.length !== 1 || !profile) return rejection();
    const bound = await liveCpayGateway(profile.id);
    if (
      bound.org !== org ||
      bound.row.id !== profile.id ||
      bound.row.revision !== profile.revision ||
      bound.row.config.schoolId !== profile.config.schoolId ||
      bound.row.config.merchantId !== notice.MerchantId ||
      bound.row.config.productId !== notice.ProductId ||
      !sameSecret(bound.keys.productKey, key) ||
      !sameSecret(bound.keys.tokenKey, group.tokenKey)
    )
      return rejection();
    if (refund.success) {
      const verified = (await liveInquiry(bound.row, bound.keys, refund.data.RefundInfo.OrderId))
        .PaymentInfo;
      const expected = cpayRefundStatus(refund.data.RefundInfo, verified);
      // The existing RPC verifies exact order, gateway revision, invoice and GUID/hash replay.
      // Only Inquiry statuses 7/13 can reach it on this branch; the original receipt remains intact.
      const saved = (await result(bound, verified, guid, hash, refund.data.RefundInfo.OrderId))
        .replay;
      if (
        saved?.status !== expected &&
        !(
          saved?.duplicate &&
          (saved.status === "refunded" || saved.status === "partially_refunded")
        )
      )
        return rejection();
      return acknowledgement(guid, key, "{}");
    }
    if (!payment.success) return rejection();
    const p = payment.data.PaymentInfo;
    const expected = CPAY_PAYMENT_STATUSES[p.PaymentStatusId as keyof typeof CPAY_PAYMENT_STATUSES];
    if (!expected) return rejection();
    const binding = await result(bound, p, guid, hash, null);
    let saved = binding.replay;
    if (!saved && binding.order) {
      const verified: Payment = (await liveInquiry(bound.row, bound.keys, binding.order))
        .PaymentInfo;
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
      if (verified.OrderId !== binding.order || fields.some((k) => verified[k] !== p[k]))
        return rejection();
      saved = (await result(bound, verified, guid, hash, binding.order)).replay;
    }
    if (saved?.status !== expected) return rejection();
    const body = JSON.stringify(
      expected === "paid"
        ? {
            MerchantId: p.MerchantId,
            InvoiceNo: p.InvoiceNo,
            DueAmount: p.DueAmount,
            PaidAmount: p.PaidAmount,
            PaymentStatusId: p.PaymentStatusId,
          }
        : {},
    );
    return acknowledgement(guid, key, body);
  } catch {
    return rejection();
  }
}
