import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const saveCpaySandboxMerchant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      orgId: z.string().uuid(),
      gatewayId: z.string().uuid(),
      schoolId: z.string().uuid(),
      merchantId: z.number().int().positive().safe(),
      productId: z.number().int().positive().safe(),
    }),
  )
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", {
      _org: data.orgId,
    });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { cpayTestEnvironment } = await import("./cpay-test.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    cpayTestEnvironment(getRequest().url);
    const { gateway } = await import("./payment-gateway.server");
    const g = await gateway(data.gatewayId);
    if (g.row.org_id !== data.orgId) throw new Error("غير مصرح");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("_cpay_test_merchant_save", {
      _actor: context.userId,
      _gateway: data.gatewayId,
      _school: data.schoolId,
      _merchant: data.merchantId,
      _product: data.productId,
    });
    if (result.error)
      throw new Error(
        "تعذر حفظ ربط تاجر الاختبار؛ تحقق من المدرسة والبوابة وعدم وجود طلبات مرتبطة",
      );
    return { saved: true };
  });

export const inquireCpaySandboxPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ requestId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    // This is the same existing request authority used by guardian verification.
    const permitted = await context.supabase.rpc("pg_request_get", {
      _request: data.requestId,
    });
    if (permitted.error || !permitted.data) throw new Error("غير مصرح بقراءة طلب الدفع");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayTestEnvironment } = await import("./cpay-test.server");
    cpayTestEnvironment(getRequest().url);
    const { paymentRequest } = await import("./payment-gateway.server");
    const request = await paymentRequest(data.requestId);
    const { cpayInquire } = await import("./cpay-management.server");
    return cpayInquire(request.org_id, data.requestId, getRequest().url);
  });

export const cpaySandboxReadiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ orgId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", {
      _org: data.orgId,
    });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayTestEnvironment } = await import("./cpay-test.server");
    cpayTestEnvironment(getRequest().url);
    const { cpayWorkspaceRead } = await import("./cpay-management.server");
    const workspace = await cpayWorkspaceRead(context.userId, data.orgId, getRequest().url);
    const g = workspace.gateways.length === 1 ? workspace.gateways[0] : undefined;
    return {
      productKeyReady: !!g?.credentials?.productKey,
      tokenReady: !!g?.credentials?.tokenKey,
      inquiryAccessReady: !!g?.credentials?.secretKey,
      gatewayConfigured: !!g?.receiverBound,
    };
  });
