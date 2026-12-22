import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Every entry point: signed-in session → organization owner → test-environment guard inside the server helper.
const org = z.object({ orgId: z.string().uuid() });
const secret = z.string().max(4000);

export const cpayWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org)
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", { _org: data.orgId });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayWorkspaceRead } = await import("./cpay-management.server");
    return cpayWorkspaceRead(context.userId, data.orgId, getRequest().url);
  });

export const saveCpayConfiguration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    org.extend({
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
      signatureConfirmed: z.boolean(),
      secrets: z.object({
        secretKey: secret,
        incomingKey: secret,
        outgoingKey: secret,
        tokenKey: secret,
      }),
    }),
  )
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", { _org: data.orgId });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpaySaveConfiguration } = await import("./cpay-management.server");
    return cpaySaveConfiguration(context.userId, data, getRequest().url);
  });

export const testCpayConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org.extend({ gatewayId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", { _org: data.orgId });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayRunConnectionTest } = await import("./cpay-management.server");
    return cpayRunConnectionTest(context.userId, data.orgId, data.gatewayId, getRequest().url);
  });

export const checkCpayReceivers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org)
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", { _org: data.orgId });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayCheckReceivers } = await import("./cpay-management.server");
    return cpayCheckReceivers(getRequest().url);
  });

export const inquireCpayPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org.extend({ requestId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const own = await context.supabase.rpc("is_org_owner", { _org: data.orgId });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { cpayInquire } = await import("./cpay-management.server");
    return cpayInquire(data.orgId, data.requestId, getRequest().url);
  });
