import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isConnectionTestBackend } from "./connection-test-policy";

// Narrow browser acceptance journey on the authorized TEST backend, never a production execution shortcut.
export const runConnectionTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      orgId: z.string().uuid(),
      keyId: z.string().uuid(),
      idem: z.string().uuid(),
      body: z.record(z.string(), z.unknown()),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
      throw new Error("التنفيذ متاح على بيئة الاختبار فقط");
    const owned = await context.supabase.rpc(
      "api_keys_list" as never,
      { _org: data.orgId } as never,
    );
    const rows = owned.data as unknown as { id: string }[] | null;
    if (owned.error || !Array.isArray(rows) || !rows.some((k) => k.id === data.keyId))
      throw new Error("غير مصرح");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const key = await supabaseAdmin
      .from("api_keys" as never)
      .select("id,org_id,key_hash,env,scopes,description")
      .eq("id", data.keyId)
      .eq("org_id", data.orgId)
      .single();
    const k = key.data as unknown as {
      key_hash: string;
      env: string;
      scopes: Record<string, unknown>;
      description: string;
    } | null;
    let meta: { source?: string; resource?: string } = {};
    try {
      meta = JSON.parse(k?.description ?? "{}");
    } catch {
      throw new Error("إعداد غير صالح");
    }
    if (
      key.error ||
      !k ||
      k.env !== "live" ||
      meta.source !== "connected-services" ||
      meta.resource !== "admissions" ||
      Object.keys(k.scopes).some((r) => r !== "admissions")
    )
      throw new Error("هذه العملية ليست ربط قبول مفعّلًا للاختبار");
    // The existing gateway rechecks status, allowed schools/fields, rate limits, idempotency and records the result.
    const result = await supabaseAdmin.rpc(
      "_api_call" as never,
      {
        _hash: k.key_hash,
        _env: "live",
        _ip: "198.51.100.7",
        _method: "POST",
        _path: ["admissions"],
        _q: {},
        _body: data.body,
        _idem: data.idem,
      } as never,
    );
    if (result.error) throw new Error("تعذر تنفيذ عملية الاختبار");
    const response = result.data as unknown as {
      status: number;
      body: Record<string, unknown>;
    };
    return { status: response.status, bodyJson: JSON.stringify(response.body) };
  });
