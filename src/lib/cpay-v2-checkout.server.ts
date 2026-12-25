import { z } from "zod";
import { CPAY_API_ORIGIN, CPAY_RECEIVER_ORIGIN } from "./cpay-management";
import { cpayVerify, cpaySign } from "./cpay-test.server";
import { initiateRequest, paymentMethodsRequest } from "./cpay-v2-contract.server";

// These are provider-supplied response selectors, never executable expressions or URLs.
// The supplied v2 guide documents the request messages, not the complete signed replies.
import { cpayReplySchema } from "./cpay-v2-profile";
type Scope = Parameters<typeof paymentMethodsRequest>[0];
type Customer = Parameters<typeof initiateRequest>[1];
type Keys = Parameters<typeof paymentMethodsRequest>[3];
export type CpayReplyProfile = z.infer<typeof cpayReplySchema>;
type Binding = {
  scope: Scope;
  requestId: string;
  revision: number;
  invoiceNo: string;
  guid: string;
};
type Route = { environment: "test" } | { environment: "production"; origin: string };
type Dependencies = {
  authorize: (binding: Binding, step: "methods" | "initiate" | "commit") => Promise<boolean>;
  transport: typeof fetch;
  validateCheckout: (url: string) => Promise<void>;
  bind: (binding: Binding, order: number, link: string) => Promise<boolean>;
};
function read(value: unknown, path: string): unknown {
  for (const key of path.split(".")) {
    if (
      value === null ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      !Object.hasOwn(value, key)
    )
      throw new Error("cpay_reply_shape");
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
export function checkoutOrigin(route: Route) {
  if (route.environment === "test") return CPAY_API_ORIGIN;
  if (
    !/^https:\/\/cpay(?:-[a-z0-9]+)?\.classera\.com$/.test(route.origin) ||
    /stg|stag|sandbox|dev|test|qa|uat|demo/i.test(route.origin)
  )
    throw new Error("cpay_pin");
  return route.origin;
}
async function signedResponse(res: Response, message: string, guid: string, key: string) {
  if (
    res.status !== 200 ||
    res.redirected ||
    !res.body ||
    res.headers.get("ErrorCode") !== "1" ||
    res.headers.get("MessageTypeId") !== message ||
    res.headers.get("Guid") !== guid
  ) {
    await res.body?.cancel();
    throw new Error("cpay_reply_refused");
  }
  const reader = res.body.getReader();
  const bytes: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 100000) {
      await reader.cancel();
      throw new Error("cpay_reply_size");
    }
    bytes.push(value);
  }
  const raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    Buffer.concat(bytes),
  );
  if (!cpayVerify(raw, res.headers.get("Signature"), key)) throw new Error("cpay_reply_signature");
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error("cpay_reply_shape");
  }
}
/** The caller owns an atomic single-use claim before entry. No automatic retry after initiation. */
export async function createCpayCheckout(
  binding: Binding,
  customer: Customer,
  methodId: number,
  keys: Keys,
  profile: CpayReplyProfile,
  route: Route,
  io: Dependencies,
) {
  const { scope, requestId, revision, invoiceNo, guid } = binding;
  const schema = cpayReplySchema.parse(profile);
  const origin = checkoutOrigin(route);
  if (
    !z.string().uuid().safeParse(requestId).success ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    invoiceNo !== customer.invoiceNo ||
    !/^[A-Za-z0-9]{1,25}$/.test(invoiceNo)
  )
    throw new Error("cpay_request_scope");
  async function send(
    request: ReturnType<typeof paymentMethodsRequest>,
    step: "methods" | "initiate",
  ) {
    if (!(await io.authorize(binding, step))) throw new Error("cpay_checkout_revoked");
    const url = new URL(request.url);
    if (url.origin !== CPAY_API_ORIGIN) throw new Error("cpay_pin");
    let body = request.options.body;
    if (step === "initiate" && route.environment === "production") {
      const base = CPAY_RECEIVER_ORIGIN + "/api/public/payments/";
      body = JSON.stringify({
        ...JSON.parse(body),
        WebhookUrl: base + "webhook?cpay=" + scope.gateway,
        CallbackUrl: base + "callback?cpay=" + scope.gateway,
      });
    }
    const res = await io.transport(origin + url.pathname + url.search, {
      ...request.options,
      signal: AbortSignal.timeout(10000),
      body,
      headers: { ...request.options.headers, Signature: cpaySign(body, keys.productKey) },
    });
    return signedResponse(
      res,
      step === "methods" ? schema.methodsMessage : schema.orderMessage,
      guid,
      keys.productKey,
    );
  }
  const methods = await send(paymentMethodsRequest(scope, guid, new Date(), keys), "methods");
  const list = read(methods, schema.methodsPath);
  if (!Array.isArray(list) || !list.length || list.length > 100) throw new Error("cpay_methods");
  const ids = list.map((row) =>
    z.number().int().positive().safe().parse(read(row, schema.methodIdPath)),
  );
  if (new Set(ids).size !== ids.length) throw new Error("cpay_duplicate_method");
  const request = initiateRequest(
    scope,
    customer,
    { scope, verifiedMethodIds: ids, selectedId: methodId },
    guid,
    new Date(),
    keys,
  );
  const reply = await send(request, "initiate");
  const order = z.number().int().positive().safe().parse(read(reply, schema.orderPath));
  const link = z.string().max(2048).url().parse(read(reply, schema.linkPath));
  const target = new URL(link);
  if (
    target.origin !== origin ||
    target.username ||
    target.password ||
    target.hash ||
    target.protocol !== "https:"
  )
    throw new Error("cpay_link_host");
  await io.validateCheckout(link);
  if (!(await io.authorize(binding, "commit")) || !(await io.bind(binding, order, link)))
    throw new Error("cpay_bind_failed");
  return { id: requestId, url: link };
}
