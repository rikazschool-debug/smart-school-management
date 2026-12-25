import { z } from "zod";
import { CPAY_API_ORIGIN, CPAY_CALLBACK_URL, CPAY_WEBHOOK_URL } from "./cpay-management";
import { cpaySign } from "./cpay-test.server";

/**
 * Classera Payment Flow v2, pp. 2–4. Server-only request construction.
 * No transport and no payment mutation. Do not infer an order ID/URL on a
 * provider response until the signed response contract has been confirmed.
 * The caller must obtain the scope and amounts from the authorized request,
 * never from a browser, and persist the GUID before issuing any request.
 */
const id = z.number().int().positive().safe();
const base = z
  .object({
    organization: z.string().uuid(),
    school: z.string().uuid(),
    gateway: z.string().uuid(),
    merchantId: id,
    invoiceTypeId: id,
    amountHalalas: id.max(Math.floor(Number.MAX_SAFE_INTEGER / 100)),
    currencyCode: z.literal("SAR"),
  })
  .strict();
const text = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .refine((v) => !Array.from(v).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127));
const payer = z
  .object({
    invoiceNo: z.string().regex(/^[A-Za-z0-9]+$/),
    userId: id,
    userPhone: text,
    username: text,
    fullName: text,
    userEmail: z.string().max(50).email(),
    languageCode: z.enum(["ar", "en"]),
  })
  .strict();
const keys = z
  .object({
    token: z.string().regex(/^[^\s]+$/),
    productKey: z
      .string()
      .min(1)
      .refine((v) => v.trim() === v),
  })
  .strict();
type Scope = z.infer<typeof base>;
type Keys = z.infer<typeof keys>;
type Payer = z.infer<typeof payer>;
export type MethodSelection = {
  scope: Scope;
  verifiedMethodIds: readonly number[];
  selectedId: number;
};
function envelope(
  step: "methods" | "initiate",
  guid: string,
  at: Date,
  credentials: Keys,
  payload: Record<string, unknown>,
) {
  z.string().uuid().parse(guid);
  if (!keys.safeParse(credentials).success) throw new Error("Missing CPay credentials");
  const body = JSON.stringify(payload);
  const path = step === "methods" ? "/api/GetPaymentMethods" : "/api/InitiatePayment?guid=" + guid;
  return {
    url: CPAY_API_ORIGIN + path,
    options: {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + credentials.token,
        MessageTypeId: step === "methods" ? "73" : "75",
        Guid: guid,
        Timestamp: at.toISOString().slice(0, 19).replace("T", " "),
        Signature: cpaySign(body, credentials.productKey),
      },
      body,
    } as const,
  };
}
export function paymentMethodsRequest(scope: Scope, guid: string, at: Date, credentials: Keys) {
  const s = base.parse(scope);
  return envelope("methods", guid, at, credentials, {
    MerchantId: s.merchantId,
    CurrencyCode: s.currencyCode,
    Dueamount: s.amountHalalas / 100,
    InvoiceTypeId: s.invoiceTypeId,
  });
}
export function initiateRequest(
  scope: Scope,
  customer: Payer,
  selected: MethodSelection,
  guid: string,
  at: Date,
  credentials: Keys,
) {
  const s = base.parse(scope);
  const quoted = base.parse(selected.scope);
  if (
    (Object.keys(s) as (keyof Scope)[]).some((k) => s[k] !== quoted[k]) ||
    !selected.verifiedMethodIds.includes(id.parse(selected.selectedId))
  ) {
    throw new Error("Payment method outside verified quote");
  }
  const checked = payer.safeParse(customer);
  if (!checked.success) throw new Error("Invalid CPay payer");
  return envelope("initiate", guid, at, credentials, {
    WebhookUrl: CPAY_WEBHOOK_URL,
    CallbackUrl: CPAY_CALLBACK_URL,
    ...checked.data,
    currencyCode: s.currencyCode,
    invoiceTypeId: s.invoiceTypeId,
    merchantId: s.merchantId,
    dueAmount: s.amountHalalas / 100,
    allowPartialPayment: false,
    pspPaymentMethodId: selected.selectedId,
  });
}
