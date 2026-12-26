import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// All reads require the owner and an identified runtime. Mutations remain sandbox-only. Production may check the two fixed public test routes.
const org = z.object({ orgId: z.string().uuid() });
const secret = z.string().max(4000);

export const cpayWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org)
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", {
      _org: data.orgId,
    });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayWorkspaceRead } = await import("./cpay-management.server");
    return cpayWorkspaceRead(context.userId, data.orgId, getRequest().url);
  });

export const saveCpayConfiguration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.union([
      org
        .extend({
          action: z.literal("group"),
          gatewayId: z.string().uuid().nullable(),
          revision: z.number().int().nonnegative(),
          productId: z.number().int().positive().safe(),
          secrets: z.object({ secretKey: secret, productKey: secret, tokenKey: secret }),
        })
        .strict(),
      org
        .extend({
          gatewayId: z.string().uuid().nullable(),
          schoolId: z.string().uuid(),
          merchantId: z.number().int().positive().safe(),
          productId: z.number().int().positive().safe(),
          merchantName: z.string().trim().max(100),
          merchantEmail: z.union([z.literal(""), z.string().trim().email().max(100)]),
          merchantPhone: z
            .string()
            .trim()
            .max(25)
            .regex(/^[+0-9 ]*$/),
          secrets: z.object({
            secretKey: secret,
            productKey: secret,
            tokenKey: secret,
          }),
        })
        .strict(),
    ]),
  )
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", {
      _org: data.orgId,
    });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpaySaveConfiguration, saveSandboxGroup, validateSandboxTarget } =
      await import("./cpay-management.server");
    const url = getRequest().url;
    if ("action" in data) return saveSandboxGroup(context.userId, data, url);
    await validateSandboxTarget(context.userId, data, url);
    return cpaySaveConfiguration(context.userId, data, url);
  });

export const testCpayConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org.extend({ gatewayId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", {
      _org: data.orgId,
    });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayRunConnectionTest } = await import("./cpay-management.server");
    return cpayRunConnectionTest(context.userId, data.orgId, data.gatewayId, getRequest().url);
  });

export const checkCpayReceivers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org)
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", {
      _org: data.orgId,
    });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayCheckReceivers, cpayWorkspaceRead, probeCpayTestPaths } =
      await import("./cpay-management.server");
    if (process.env["RIKAZ_PAYMENT_RUNTIME"] === "production") {
      const workspace = await cpayWorkspaceRead(context.userId, data.orgId, getRequest().url);
      if (workspace.access !== "production-read" || !workspace.merchantSetup)
        throw new Error("غير مصرح");
      return probeCpayTestPaths(fetch, data.orgId);
    }
    return cpayCheckReceivers(getRequest().url, fetch, data.orgId);
  });

export const inquireCpayPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org.extend({ requestId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", {
      _org: data.orgId,
    });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    if (process.env["RIKAZ_PAYMENT_RUNTIME"] === "production") {
      const { checkMerchantRequest } = await import("./cpay-live.server");
      return checkMerchantRequest(context.userId, data.orgId, data.requestId);
    }
    const { cpayInquire } = await import("./cpay-management.server");
    return cpayInquire(data.orgId, data.requestId, getRequest().url);
  });
