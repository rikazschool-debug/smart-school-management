import { integrationOrigins } from "./integration-origins";
import type { GatewayConfig } from "./payment-gateway";

export const CPAY_PROVIDER = "cpay" as const;
export const CPAY_TITLE = "C-Pay – كلاسيرا للدفع الإلكتروني";
export const CPAY_API_ORIGIN = integrationOrigins.classeraSandbox;
export const CPAY_RECEIVER_ORIGIN = integrationOrigins.payments;
export const CPAY_CALLBACK_URL = `${CPAY_RECEIVER_ORIGIN}/api/public/payments/cpay-test/callback`;
export const CPAY_WEBHOOK_URL = `${CPAY_RECEIVER_ORIGIN}/api/public/payments/cpay-test/webhook`;

// Public routing hint only. Never use it as authorization or as a school/gateway identifier.
const groupId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export function cpaySandboxLinks(org: string) {
  if (!groupId.test(org)) throw new Error("cpay_group_scope");
  return {
    WebhookUrl: CPAY_WEBHOOK_URL + "?cpay=sandbox." + org,
    CallbackUrl: CPAY_CALLBACK_URL + "?cpay=sandbox." + org,
  };
}
export function cpaySandboxGroup(params: URLSearchParams) {
  const keys = [...params.keys()].filter((k) => k.toLowerCase() === "cpay");
  if (!keys.length) return null;
  const value = params.get("cpay");
  if (keys.length !== 1 || !value?.startsWith("sandbox.") || !groupId.test(value.slice(8)))
    throw new Error("cpay_group_scope");
  return value.slice(8);
}
export function cpayGroupLinks(org: string) {
  if (!groupId.test(org)) throw new Error("cpay_group_scope");
  const base = CPAY_RECEIVER_ORIGIN + "/api/public/payments/";
  return {
    WebhookUrl: base + "webhook?cpay=group." + org,
    CallbackUrl: base + "callback?cpay=group." + org,
  };
}

export function cpayReceiverGroup(params: URLSearchParams) {
  const values = params.getAll("cpay");
  const value = values[0];
  if (
    [...params.keys()].some((k) => k !== "cpay" && k.toLowerCase() === "cpay") ||
    values.length !== 1 ||
    !value?.startsWith("group.") ||
    !groupId.test(value.slice(6))
  )
    throw new Error("cpay_group_scope");
  return value.slice(6);
}

export type CpayMerchant = {
  merchant_id: number;
  product_id: number;
  school_id: string;
  school_name: string;
  school_kind: string;
  merchant_name: string | null;
  merchant_email: string | null;
  merchant_phone: string | null;
  updated_at: string;
  active: boolean;
  default: boolean;
};
export type CpayGateway = {
  id: string;
  revision: number;
  last_test_at: string | null;
  last_test_ok: boolean;
  last_payment_test_at: string | null;
  last_error: string | null;
  last_operation_at: string | null;
  created_at: string;
  merchants: CpayMerchant[];
  config: {
    name: string;
    environment: "test" | "production";
    baseUrl: string;
    signatureProfile?: string;
    receiverOrigin?: string;
  };
  credentials?: {
    secretKey: boolean;
    productKey: boolean;
    tokenKey: boolean;
  };
  receiverBound?: boolean;
  sandboxProductId?: number;
};
export type CpayOperation = {
  id: string;
  gateway_id: string;
  school_id: string;
  school_name: string;
  student_id: string;
  student_name: string;
  student_number: string | null;
  obligation_id: string;
  fee_kind: string;
  amount: number;
  currency: string;
  status: "pending" | "paid" | "failed" | "cancelled";
  provider_status?:
    "approved" | "rejected" | "refunded" | "paid" | "partially_refunded" | "not_paid" | null;
  transaction_id: string | null;
  checkout_url: string | null;
  collection_id: string | null;
  created_at: string;
  updated_at: string;
  invoice_no: string | null;
  order_id: number | null;
  merchant_id: number | null;
  cpay_transaction_id: number | null;
};
export type CpayWorkspaceData = {
  access: "sandbox" | "production-read";
  merchantSetup?: boolean;
  gateways: CpayGateway[];
  schools: { id: string; name: string; kind: string }[];
  counts: {
    total: number;
    paid: number;
    pending: number;
    failed: number;
    matched: number;
  };
  operations: CpayOperation[];
  notifications: {
    guid: string;
    request_id: string;
    gateway_id: string;
    status: string | null;
    duplicate: boolean;
    created_at: string;
  }[];
  events: {
    id: string;
    event: string;
    request_id: string | null;
    gateway_id: string | null;
    actor: string;
    created_at: string;
  }[];
  runtime?: {
    encryptionReady: boolean;
    gatewayConfigured: boolean;
    inquiryAccessReady: boolean;
  };
};

export function cpayGatewayConfig(): GatewayConfig & {
  provider: "cpay";
  signatureProfile: string;
  receiverOrigin: string;
} {
  return {
    provider: CPAY_PROVIDER,
    name: CPAY_TITLE,
    environment: "test",
    baseUrl: CPAY_API_ORIGIN,
    simulated: false,
    auth: "bearer",
    header: "Authorization",
    createPath: "/api/PaymentOrder/",
    createMethod: "POST",
    amountField: "DueAmount",
    currencyField: "CurrencyCode",
    referenceField: "InvoiceNo",
    unit: "major",
    urlField: "PaymentLink",
    transactionField: "OrderId",
    verification: "unsupported",
    queryPath: "/api/PaymentInquiry/",
    statusField: "PaymentStatusId",
    verifiedAmountField: "PaidAmount",
    verifiedCurrencyField: "CurrencyCode",
    verifiedReferenceField: "InvoiceNo",
    verifiedTransactionField: "OrderId",
    // Required by the shared shape only; C-Pay statuses are judged by its own signed path, never these labels.
    success: "paid",
    failure: "failed",
    cancelled: "cancelled",
    signatureHeader: "Signature",
    connectionPath: "/api/GenerateToken",
    checkoutHosts: "cpay-stg.classera.com",
    extraBody: "{}",
    returnUrlField: "CallbackUrl",
    idempotencyHeader: "",
    signatureProfile: "cpay-hmac-sha256-hex64",
    receiverOrigin: CPAY_RECEIVER_ORIGIN,
  };
}

export function cpayCredentialsReady(g: CpayGateway | undefined) {
  const c = g?.credentials;
  return !!(c?.secretKey && c.productKey && c.tokenKey);
}

export function cpayOperationState(o: CpayOperation) {
  if (o.provider_status === "refunded" || o.provider_status === "partially_refunded")
    return o.provider_status;
  if (
    o.provider_status === "approved" ||
    o.provider_status === "rejected" ||
    o.provider_status === "not_paid"
  )
    return o.provider_status;
  if (o.status === "paid" && o.collection_id) return "matched";
  if (o.status === "paid") return "review";
  return o.status;
}
