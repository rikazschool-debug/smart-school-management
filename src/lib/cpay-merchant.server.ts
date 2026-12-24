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

const vault = z.object({
  merchantName: z.string(),
  merchantEmail: z.string(),
  merchantPhone: z.string(),
  secretKey: z.string().min(1),
  productKey: z.string().min(1),
  tokenKey: z.string().min(1),
});
const record = z.object({
  id: z.string().uuid(),
  revision: z.number().int(),
  last_test_at: z.string().nullable(),
  last_test_ok: z.boolean(),
  credential_cipher: z.string(),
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
const pinnedPost: typeof fetch = async (input, init) => {
  const origin = approvedCpayOrigin();
  if (
    !origin ||
    input !== origin + "/api/GenerateToken" ||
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
    return vault.parse(await decryptCredentials(row.credential_cipher, aad(org, row.config)));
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
    process.env["RIKAZ_PUBLIC_ORIGIN"]?.replace(/\/$/, "") !== "https://app.kalmalki.com" ||
    Buffer.byteLength(process.env["PAYMENT_GATEWAY_CRED_KEY"] ?? "") < 32
  )
    throw new Error("إعداد الإنتاج غير متاح");
  const org = input.orgId;
  const verified = await cpayWorkspaceRead(actor, org, url);
  if (verified.access !== "production-read" || !verified.merchantSetup) throw new Error("غير مصرح");
  const allowed = new Set(verified.schools.map((s) => s.id));
  if (input.action !== "list" && !allowed.has(input.schoolId))
    throw new Error("المدرسة خارج النطاق");
  const rows = await supabaseAdmin
    .from("pg_gateways")
    .select("id,config,credential_cipher,revision,last_test_at,last_test_ok")
    .eq("org_id", org)
    .eq("config->>provider", "cpay")
    .eq("config->>environment", "production")
    .eq("config->>profile", "setup-v1");
  const parsed = z.array(record).safeParse(rows.data);
  if (rows.error || !parsed.success) throw new Error("تعذّرت قراءة التجار");
  const records = parsed.data.filter((r) => allowed.has(r.config.schoolId));
  const origin = approvedCpayOrigin();
  const answer = (
    outcome: ProfileResult["outcome"],
    profiles: MerchantProfile[] = [],
  ): ProfileResult => ({ outcome, profiles, testReady: !!origin });
  if (input.action === "list") {
    const profiles = await Promise.all(
      records.map(async (r) => {
        const { merchantName, merchantPhone, merchantEmail } = await openRecord(org, r);
        return {
          merchantName,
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
    return answer("list", profiles);
  }
  const row = records.find((r) => r.config.schoolId === input.schoolId);
  if ((row?.revision ?? 0) !== input.revision) throw new Error("تغيّر إعداد التاجر. حدّث الصفحة.");
  async function action(op: "save" | "probe" | "passed" | "failed", cipher: string | null = null) {
    if (input.action === "list") throw new Error("غير مصرح");
    const res = await supabaseAdmin.rpc(
      "_cpay_merchant_setup" as never,
      {
        _actor: actor,
        _org: org,
        _school: input.schoolId,
        _revision: input.revision,
        _action: op,
        _merchant: input.action === "save" ? input.merchantId : null,
        _product: input.action === "save" ? input.productId : null,
        _cipher: cipher,
      } as never,
    );
    if (res.error || !res.data)
      throw new Error(
        res.error?.message?.includes("cpay_wait")
          ? "انتظر دقيقة قبل تكرار الفحص"
          : res.error?.code === "23505"
            ? "راجع ارتباط التاجر بالمدرسة"
            : "تعذّر تثبيت الإجراء. حدّث حالة التاجر قبل المحاولة مجددًا.",
      );
  }
  if (input.action === "save") {
    const same =
      row && row.config.merchantId === input.merchantId && row.config.productId === input.productId;
    const old = same && row ? await openRecord(org, row) : undefined;
    const saved = vault.safeParse({
      ...input,
      secretKey: input.secretKey || old?.secretKey,
      productKey: input.productKey || old?.productKey,
      tokenKey: input.tokenKey || old?.tokenKey,
    });
    if (!saved.success)
      throw new Error("أدخل المفاتيح الثلاثة عند إضافة تاجر أو تغيير هوية التاجر أو المنتج");
    await action("save", await encryptCredentials(saved.data, aad(org, input)));
    return answer("saved");
  }
  if (!row || !origin) throw new Error("يلزم حفظ التاجر واعتماد عنوان إنتاج كلاسيرا أولًا");
  await action("probe");
  const keys = await openRecord(org, row);
  let ok = false;
  try {
    await signedCpayAuthentication(
      row.config.productId,
      keys.secretKey,
      { productKey: keys.productKey, token: keys.tokenKey },
      pinnedPost,
      origin,
    );
    ok = true;
  } catch {
    ok = false;
  }
  await action(ok ? "passed" : "failed");
  return answer(ok ? "verified" : "failed");
}
