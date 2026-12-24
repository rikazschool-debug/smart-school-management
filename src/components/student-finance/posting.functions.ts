import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Row } from "@/components/crud-page";

export const getPostingReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { school: string; from: string; to: string }) => input)
  .handler(async ({ data, context }): Promise<Row> => {
    const allowed = await context.supabase.rpc("sf_can", {
      _school: data.school,
      _action: "view",
    });
    if (allowed.error) throw allowed.error;
    if (allowed.data !== true) throw new Error("غير مصرح بعرض تقرير الترحيل");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "sf_posting_report" as never,
      {
        _school: data.school,
        _from: data.from,
        _to: data.to,
        _actor: context.userId,
      } as never,
    );
    if (result.error) throw result.error;
    return result.data as Row;
  });

export const stageBoxAdjustment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { school: string; adjustment: string; connection: string }) => input)
  .handler(async ({ data, context }): Promise<string> => {
    const platform = await context.supabase.rpc("is_platform_admin");
    if (platform.error) throw platform.error;
    if (platform.data !== true) {
      const membership = await context.supabase
        .from("memberships")
        .select("org_id")
        .eq("user_id", context.userId)
        .eq("role", "org_owner")
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (membership.error) throw membership.error;
      if (!membership.data) throw new Error("تجهيز القيد لمدير النظام فقط");
      const school = await context.supabase
        .from("schools")
        .select("id")
        .eq("id", data.school)
        .eq("org_id", membership.data.org_id)
        .maybeSingle();
      if (school.error) throw school.error;
      if (!school.data) throw new Error("المدرسة خارج المجموعة");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "sf_box_adjust_stage" as never,
      {
        _adjustment: data.adjustment,
        _connection: data.connection,
        _actor: context.userId,
      } as never,
    );
    if (result.error) throw result.error;
    return String(result.data);
  });
