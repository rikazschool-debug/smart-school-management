import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const key = z
  .string()
  .max(4000)
  .refine((v) => v === "" || v.trim().length > 0);
const ids = z.object({
  orgId: z.string().uuid(),
  schoolId: z.string().uuid(),
  revision: z.number().int().nonnegative().safe(),
});
export const profileInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list"), orgId: z.string().uuid() }).strict(),
  ids.extend({ action: z.literal("probe") }).strict(),
  ids
    .extend({
      action: z.literal("save"),
      merchantId: z.number().int().positive().safe(),
      productId: z.number().int().positive().safe(),
      merchantName: z.string().trim().min(1).max(100),
      merchantEmail: z.string().trim().email().max(254),
      merchantPhone: z
        .string()
        .trim()
        .regex(/^\+?[0-9][0-9 -]{5,23}$/),
      secretKey: key,
      productKey: key,
      tokenKey: key,
    })
    .strict(),
]);
export type ProfileInput = z.infer<typeof profileInput>;
export type MerchantProfile = {
  schoolId: string;
  revision: number;
  merchantId: number;
  productId: number;
  merchantName: string;
  merchantEmail: string;
  merchantPhone: string;
  testedAt: string | null;
  ok: boolean;
};
export type ProfileResult = {
  profiles: MerchantProfile[];
  testReady: boolean;
  outcome: "list" | "saved" | "verified" | "failed";
};
export const cpayMerchantAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(profileInput)
  .handler(async ({ data, context }): Promise<ProfileResult> => {
    const own = await context.supabase.rpc("is_org_owner", { _org: data.orgId });
    if (own.error || own.data !== true) throw new Error("غير مصرح");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { manageCpayMerchant } = await import("./cpay-merchant.server");
    return manageCpayMerchant(context.userId, data, getRequest().url);
  });
