import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inboxPolicy } from "./wati-inbox-policy";
import { safeError } from "./integration-services";

/**
 * «التكاملات وواجهات API ← الخدمات المتصلة»: status and connection tests for the existing Maqsam and WATI links.
 * Authority = org owner, re-checked by int_services_status through the caller's own session. Nothing secret is returned;
 * tests are read-only (Maqsam: mqTest; WATI: one template list call) and never place a call or send a message.
 */
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const orgIn = (d: { orgId: string }) => {
  if (!UUID.test(d?.orgId ?? "")) throw new Error("معرّف غير صالح");
  return { orgId: d.orgId };
};
type T = string | null;
type MqStatus = {
  linked: boolean;
  has_creds: boolean;
  key_hint: T;
  base_url: T;
  creds_updated_at: T;
  last_test_at: T;
  last_test_ok: boolean | null;
  last_test_error: T;
  last_sync_at: T;
  last_sync_ok: boolean | null;
  last_sync_error: T;
  calls: number;
};
type WaStatus = {
  bound: boolean;
  last_test_at: T;
  last_test_ok: boolean | null;
  last_test_error: T;
  last_event_at: T;
  last_event_error: T;
  last_event_error_at: T;
  messages: number | null;
};
type Status = { maqsam: MqStatus; wati: WaStatus };
export type ServicesStatus = {
  maqsam: MqStatus & { env_fallback: boolean; cred_key_set: boolean };
  wati: WaStatus & {
    keysSet: boolean;
    host: T;
    channelSet: boolean;
    webhookSecretSet: boolean;
    accountTemplateSet: boolean;
    inboxEnabled: boolean;
  };
};

export const intServices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(orgIn)
  .handler(async ({ data, context }): Promise<ServicesStatus> => {
    const r = await context.supabase.rpc(
      "int_services_status" as never,
      { _org: data.orgId } as never,
    );
    if (r.error) throw new Error("غير مصرح");
    const s = r.data as unknown as Status;
    const { watiEnv } = await import("./integration-services.server");
    const { LEGACY_ORG } = await import("./maqsam-creds.server");
    const policy = inboxPolicy(process.env);
    const envFallback =
      data.orgId === LEGACY_ORG &&
      !!process.env["MAQSAM_ACCESS_KEY_ID"] &&
      !!process.env["MAQSAM_ACCESS_SECRET"];
    return {
      maqsam: {
        ...s.maqsam,
        env_fallback: envFallback,
        cred_key_set: !!process.env["MQ_CRED_KEY"],
      },
      wati: {
        ...s.wati,
        ...(s.wati.bound
          ? watiEnv(process.env)
          : {
              keysSet: false,
              host: null,
              channelSet: false,
              webhookSecretSet: false,
              accountTemplateSet: false,
            }),
        inboxEnabled: !!s.wati.bound && policy.enabled && policy.org === data.orgId,
      },
    };
  });

export const watiTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(orgIn)
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc(
      "int_services_status" as never,
      { _org: data.orgId } as never,
    );
    if (r.error) throw new Error("غير مصرح");
    if (!(r.data as unknown as Status).wati.bound)
      return {
        ok: false as const,
        error: "واتساب (WATI) غير مربوط بهذه المجموعة",
      };
    const { watiProbe } = await import("./integration-services.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let result: { ok: true; templates: number } | { ok: false; error: string };
    try {
      result = { ok: true, templates: await watiProbe(process.env) };
    } catch (e) {
      result = { ok: false, error: safeError(e) || "خطأ" };
    }
    await supabaseAdmin.rpc(
      "_int_check_put" as never,
      {
        _org: data.orgId,
        _provider: "wati",
        _ok: result.ok,
        _err: result.ok ? null : result.error,
        _user: context.userId,
      } as never,
    );
    return result;
  });
