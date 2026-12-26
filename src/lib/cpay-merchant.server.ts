import { integrationOrigins } from "./integration-origins";
import { request } from "node:https";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  decryptCredentials,
  encryptCredentials,
  productionEnvironment,
} from "./payment-gateway.server";
import { cpayWorkspaceRead, signedCpayAuthentication } from "./cpay-management.server";
import { resolvePaymentUrl } from "./payment-transport.server";
import type { ProfileInput, ProfileResult, MerchantProfile } from "./cpay-merchant.functions";

import { cpayOrderProfile } from "./cpay-v2-profile";
import { cpayInquiryEnvelope, cpayInquiryResult } from "./cpay-test.server";
const merchant = z
  .object({
    merchantName: z.string(),
    checkout: cpayOrderProfile.optional(),
    merchantEmail: z.string(),
    merchantPhone: z.string(),
  })
  .strict();
const keysSchema = z.object({
  secretKey: z.string().min(1),
  productKey: z.string().min(1),
  tokenKey: z.string().min(1),
});
const connectionSchema = z.object({
  productId: z.number().int().positive().safe(),
  revision: z.number().int().positive(),
  cipher: z.string().min(40),
  testedAt: z.string().nullable(),
  ok: z.boolean(),
});
type Connection = z.infer<typeof connectionSchema>;
const productScope = (org: string, product: number, revision: number) =>
  ["cpay", "production", "central-v1", org, product, revision].join(":");
async function readKeys(org: string, connection: Connection) {
  try {
    return keysSchema.parse(
      await decryptCredentials(
        connection.cipher,
        productScope(org, connection.productId, connection.revision),
      ),
    );
  } catch {
    throw new Error("تعذّر التحقق من مفاتيح المجموعة");
  }
}
async function groupRpc(
  actor: string,
  org: string,
  action: string,
  revision: number,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  const result = (await supabaseAdmin.rpc(
    "_cpay_group_admin" as never,
    { _actor: actor, _org: org, _action: action, _revision: revision, ...args } as never,
  )) as { data: unknown; error: unknown };
  if (result.error || !result.data)
    throw new Error("تعذّر تثبيت التغيير. راجع حالة المدارس والطلبات المفتوحة ثم حدّث الصفحة.");
  return result.data;
}
const record = z.object({
  id: z.string().uuid(),
  revision: z.number().int(),
  last_test_at: z.string().nullable(),
  last_test_ok: z.boolean(),
  credential_cipher: z.string(),
  live_verified_revision: z.number().nullable().optional(),
  last_payment_test_at: z.string().nullable().optional(),
  config: z.object({
    schoolId: z.string().uuid(),
    merchantId: z.number().int().positive().safe(),
    productId: z.number().int().positive().safe(),
    verification: z.literal("unsupported"),
    provider: z.literal("cpay"),
    environment: z.literal("production"),
    profile: z.literal("setup-v1"),
  }),
});
type RecordRow = z.infer<typeof record>;
type Scope = RecordRow["config"];
function aad(org: string, c: Pick<Scope, "schoolId" | "merchantId" | "productId">) {
  return ["cpay", "production", "setup-v1", org, c.schoolId, c.merchantId, c.productId].join(":");
}
export function approvedCpayOrigin() {
  const origin = process.env["CPAY_PRODUCTION_API_ORIGIN"] ?? "";
  // Operator pin only. No UI URL, no inferred live address, no staging fallback.
  return /^https:\/\/cpay(?:-[a-z0-9]+)?\.classera\.com$/.test(origin) &&
    !/(stg|stag|sandbox|dev|test|qa|uat|demo)/i.test(origin)
    ? origin
    : null;
}
export const pinnedPost: typeof fetch = async (input, init) => {
  const origin = approvedCpayOrigin();
  if (
    !origin ||
    typeof input !== "string" ||
    !input.startsWith(origin + "/api/") ||
    !/^\/api\/(?:GenerateToken|PaymentInquiry\/|GetPaymentMethods|InitiatePayment\?guid=[a-f0-9-]{36})$/.test(
      input.slice(origin.length),
    ) ||
    init?.method !== "POST" ||
    typeof init.body !== "string"
  )
    throw new Error("cpay_pin");
  const { url, address } = await resolvePaymentUrl(input, [new URL(origin).hostname]);
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      url,
      {
        method: "POST",
        headers: Object.fromEntries(new Headers(init.headers)),
        agent: false,
        servername: url.hostname,
        family: address.family,
        lookup: (_h, _o, done) => done(null, address.address, address.family),
        signal: AbortSignal.timeout(10000),
      },
      (res) => {
        const fail = () => reject(new Error("cpay_auth"));
        if (res.statusCode !== 200) {
          res.destroy();
          fail();
          return;
        }
        const buffers: Buffer[] = [];
        let bytes = 0;
        res.on("error", fail);
        res.on("aborted", fail);
        res.on("data", (b: Buffer) => {
          bytes += b.length;
          if (bytes > 100000) {
            res.destroy();
            fail();
          } else buffers.push(b);
        });
        res.on("end", () => {
          try {
            const headers = new Headers();
            for (const k of ["errorcode", "guid", "messagetypeid", "signature"]) {
              const value = res.headers[k];
              if (typeof value === "string") headers.set(k, value);
            }
            resolve(new Response(Buffer.concat(buffers).toString("utf8"), { headers }));
          } catch {
            fail();
          }
        });
      },
    );
    req.on("error", () => reject(new Error("cpay_transport")));
    req.end(init.body);
  });
};
async function openRecord(org: string, row: RecordRow) {
  try {
    return merchant.parse(await decryptCredentials(row.credential_cipher, aad(org, row.config)));
  } catch {
    throw new Error("تعذّر التحقق من مفاتيح التاجر. لم تُستبدل البيانات.");
  }
}
export async function manageCpayMerchant(
  actor: string,
  input: ProfileInput,
  url: string,
): Promise<ProfileResult> {
  if (
    !productionEnvironment() ||
    process.env["RIKAZ_PUBLIC_ORIGIN"]?.replace(/\/$/, "") !== integrationOrigins.app ||
    Buffer.byteLength(process.env["PAYMENT_GATEWAY_CRED_KEY"] ?? "") < 32
  )
    throw new Error("إعداد الإنتاج غير متاح");
  const org = input.orgId;
  const verified = await cpayWorkspaceRead(actor, org, url);
  if (verified.access !== "production-read" || !verified.merchantSetup) throw new Error("غير مصرح");
  const allowed = new Set(verified.schools.map((s) => s.id));
  if ("schoolId" in input && !allowed.has(input.schoolId)) throw new Error("المدرسة خارج النطاق");
  const origin = approvedCpayOrigin();
  const current = z
    .object({
      connection: connectionSchema.nullable(),
      events: z.array(
        z.object({
          id: z.string().uuid(),
          event: z.string(),
          actor: z.string().optional(),
          created_at: z.string(),
        }),
      ),
    })
    .parse(await groupRpc(actor, org, "read", 0));
  const central = current.connection;
  const done = (outcome: ProfileResult["outcome"]): ProfileResult => ({
    profiles: [],
    testReady: !!origin,
    outcome,
  });
  if (input.action === "connect") {
    if (
      (central?.revision ?? 0) !== input.revision ||
      (central && central.productId !== input.productId)
    )
      throw new Error("تغير اتصال المجموعة");
    const old = central ? await readKeys(org, central) : undefined;
    if (!input.secretKey && !input.productKey && !input.tokenKey)
      throw new Error("أدخل مفاتيح الاتصال");
    const keys = keysSchema.parse({
      secretKey: input.secretKey || old?.secretKey,
      productKey: input.productKey || old?.productKey,
      tokenKey: input.tokenKey || old?.tokenKey,
    });
    await groupRpc(actor, org, "save", input.revision, {
      _product: input.productId,
      _cipher: await encryptCredentials(
        keys,
        productScope(org, input.productId, input.revision + 1),
      ),
    });
    return done("saved");
  }
  if (input.action === "probe") {
    if (!central || !origin || central.revision !== input.revision)
      throw new Error("يلزم إعداد الاتصال واعتماد عنوان كلاسيرا");
    const keys = await readKeys(org, central);
    const { probe } = z
      .object({ probe: z.string().uuid() })
      .parse(await groupRpc(actor, org, "start", central.revision));
    let ok = false;
    try {
      await signedCpayAuthentication(
        central.productId,
        keys.secretKey,
        { productKey: keys.productKey, token: keys.tokenKey },
        pinnedPost,
        origin,
      );
      ok = true;
    } catch {
      ok = false;
    }
    await groupRpc(actor, org, ok ? "success" : "failure", central.revision, { _probe: probe });
    return done(ok ? "verified" : "failed");
  }
  const rows = await supabaseAdmin
    .from("pg_gateways")
    .select(
      "id,config,credential_cipher,revision,last_test_at,last_test_ok,last_payment_test_at,live_verified_revision",
    )
    .eq("org_id", org)
    .eq("config->>provider", "cpay")
    .eq("config->>environment", "production")
    .eq("config->>profile", "setup-v1");
  const parsed = z.array(record).safeParse(rows.data);
  if (rows.error || !parsed.success) throw new Error("تعذّرت قراءة التجار");
  const records = parsed.data.filter((r) => allowed.has(r.config.schoolId));
  const answer = (
    outcome: ProfileResult["outcome"],
    profiles: MerchantProfile[] = [],
  ): ProfileResult => ({ outcome, profiles, testReady: !!origin });
  if (input.action === "list") {
    const profiles = await Promise.all(
      records.map(async (r) => {
        const { merchantName, merchantPhone, merchantEmail, checkout } = await openRecord(org, r);
        const link =
          r.live_verified_revision === r.revision
            ? await supabaseAdmin
                .from("pg_school_gateways")
                .select("gateway_id")
                .eq("gateway_id", r.id)
                .eq("school_id", r.config.schoolId)
                .eq("org_id", org)
                .eq("environment", "production")
                .eq("is_default", true)
                .maybeSingle()
            : null;
        if (link?.error) throw new Error("تعذّر تحديد حالة التفعيل");
        return {
          merchantName,
          ...(checkout ? { checkout } : {}),
          gatewayId: r.id,
          verified: r.live_verified_revision === r.revision && !!r.last_payment_test_at,
          enabled: !!link?.data,
          receiverReady: cpayReceiverReady(),
          merchantPhone,
          merchantEmail,
          schoolId: r.config.schoolId,
          merchantId: r.config.merchantId,
          productId: r.config.productId,
          revision: r.revision,
          testedAt: r.last_test_at,
          ok: r.last_test_ok,
        };
      }),
    );
    return {
      ...answer("list", profiles),
      audit: current.events,
      connection: central
        ? {
            revision: central.revision,
            productId: central.productId,
            ok: central.ok,
            testedAt: central.testedAt,
          }
        : undefined,
    };
  }
  const row = records.find((r) => r.config.schoolId === input.schoolId);
  if ((row?.revision ?? 0) !== input.revision) throw new Error("تغيّر إعداد التاجر. حدّث الصفحة.");
  if (input.action === "save") {
    if (!central || central.revision !== input.connectionRevision)
      throw new Error("حدّث اتصال المجموعة أولًا");
    const details = merchant.parse({
      merchantName: input.merchantName,
      merchantPhone: input.merchantPhone,
      merchantEmail: input.merchantEmail,
      checkout: input.checkout,
    });
    const cipher = await encryptCredentials(
      details,
      aad(org, { ...input, productId: central.productId }),
    );
    await groupRpc(actor, org, "bind", central.revision, {
      _cipher: cipher,
      _merchant: input.merchantId,
      _product: central.productId,
      _school: input.schoolId,
      _school_revision: input.revision,
    });
    return answer("saved");
  }
  if (input.action === "disable" || input.action === "enable" || input.action === "attest") {
    if (!row) throw new Error("التاجر غير موجود");
    if (input.action !== "disable") {
      if (!central?.ok || row.config.productId !== central.productId)
        throw new Error("اختبر اتصال المجموعة أولًا");
      const keys = { ...(await openRecord(org, row)), ...(await readKeys(org, central)) };
      if (!row.last_test_ok || !keys.checkout || !origin)
        throw new Error("يلزم إعداد التاجر واختبار المصادقة");
      if (input.action === "enable" && !cpayReceiverReady()) throw new Error("المستقبل غير جاهز");
      if (input.action === "attest") {
        const p = (await liveInquiry(row, keys, input.order)).PaymentInfo;
        if (
          p.MerchantId !== row.config.merchantId ||
          p.ProductId !== row.config.productId ||
          p.InvoiceNo !== input.invoice ||
          p.PaymentStatusId !== 10 ||
          p.CurrencyCode !== "SAR" ||
          p.PaidAmount !== input.amountHalalas / 100 ||
          p.DueAmount !== p.PaidAmount
        )
          throw new Error("تعذر التحقق من إثبات كلاسيرا");
      }
    }
    const result = await supabaseAdmin.rpc(
      "_cpay_live_manage" as never,
      {
        _actor: actor,
        _gateway: row.id,
        _org: org,
        _school: input.schoolId,
        _revision: row.revision,
        _action: input.action,
        _proof: input.action === "attest" ? input.order : null,
      } as never,
    );
    if (result.error || result.data !== true)
      throw new Error("تعذّر التحقق أو تغيير تفعيل المدرسة");
    return answer(
      input.action === "enable" ? "enabled" : input.action === "disable" ? "disabled" : "attested",
    );
  }
  throw new Error("غير مصرح");
}

export function cpayReceiverReady() {
  return (
    productionEnvironment() &&
    !!approvedCpayOrigin() &&
    process.env["CPAY_LIVE_RECEIVER_READY"] === "1" &&
    process.env["RIKAZ_PUBLIC_ORIGIN"]?.replace(/\/$/, "") === integrationOrigins.app
  );
}
async function runtimeConnection(org: string, row: Pick<RecordRow, "id" | "revision" | "config">) {
  const res = await supabaseAdmin.rpc(
    "_cpay_group_runtime" as never,
    { _org: org, _gateway: row.id, _revision: row.revision } as never,
  );
  const connection = connectionSchema.safeParse(res.data);
  if (res.error || !connection.success || connection.data.productId !== row.config.productId)
    throw new Error("cpay_unverified");
  return connection.data;
}

// Reuse the existing service-only group credential guard. A current verified profile
// witnesses group membership only. It never selects the school to receive a payment.
export async function liveCpayGroup(org: string) {
  if (!cpayReceiverReady()) throw new Error("cpay_receiver_closed");
  const raw = await supabaseAdmin
    .from("pg_gateways")
    .select("id,org_id,revision,config,live_verified_revision,last_payment_test_at")
    .eq("org_id", org)
    .eq("config->>provider", "cpay")
    .eq("config->>environment", "production")
    .eq("config->>profile", "setup-v1")
    .not("live_verified_revision", "is", null)
    .not("last_payment_test_at", "is", null);
  if (raw.error) throw new Error("cpay_group_scope");
  const profile = record
    .pick({
      id: true,
      revision: true,
      config: true,
      live_verified_revision: true,
      last_payment_test_at: true,
    })
    .extend({ org_id: z.literal(org) });
  const profiles = z
    .array(profile)
    .parse(raw.data)
    .filter((p) => p.revision === p.live_verified_revision && p.last_payment_test_at);
  const witness = profiles[0];
  if (!witness) throw new Error("cpay_unverified");
  const connection = await runtimeConnection(org, witness);
  if (profiles.some((p) => p.config.productId !== connection.productId))
    throw new Error("cpay_group_scope");
  const { productKey, tokenKey } = await readKeys(org, connection);
  return { profiles, productId: connection.productId, productKey, tokenKey };
}

export async function liveCpayGateway(id: string) {
  if (!cpayReceiverReady()) throw new Error("cpay_receiver_closed");
  const raw = await supabaseAdmin
    .from("pg_gateways")
    .select(
      "id,org_id,config,credential_cipher,revision,last_test_at,last_test_ok,last_payment_test_at,live_verified_revision",
    )
    .eq("id", id)
    .single();
  const row = record.parse(raw.data);
  if (raw.error || !row.last_payment_test_at || row.live_verified_revision !== row.revision)
    throw new Error("cpay_unverified");
  const org = z.object({ org_id: z.string().uuid() }).parse(raw.data).org_id;
  const connection = await runtimeConnection(org, row);
  return {
    row,
    keys: { ...(await openRecord(org, row)), ...(await readKeys(org, connection)) },
    org,
  };
}
export async function liveInquiry(
  row: RecordRow,
  keys: z.infer<typeof keysSchema> & z.infer<typeof merchant>,
  order: number,
) {
  const origin = approvedCpayOrigin();
  if (!origin || !productionEnvironment()) throw new Error("cpay_pin");
  const { accessToken } = await signedCpayAuthentication(
    row.config.productId,
    keys.secretKey,
    { productKey: keys.productKey, token: keys.tokenKey },
    pinnedPost,
    origin,
  );
  const message = cpayInquiryEnvelope(order, accessToken, keys.productKey);
  const res = await pinnedPost(origin + "/api/PaymentInquiry/", {
    method: "POST",
    headers: message.headers,
    body: message.body,
  });
  return cpayInquiryResult(
    await res.text(),
    res.headers,
    message.headers.GUID,
    keys.productKey,
    order,
  );
}
