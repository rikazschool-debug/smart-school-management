import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { RpcClient } from "./wafeq.server";
import type { WafeqSetupCatalog } from "./wafeq-setup";
import { READ_APPROVAL_DURATION_VALUES } from "./wafeq/read-approval-duration";

const org = z.object({ orgId: z.string().uuid() });
const connection = org.extend({ connectionId: z.string().uuid() });
const saveSchema = org.extend({
  id: z.string().uuid().nullable(),
  name: z.string().trim().min(2).max(120),
  environment: z.enum(["demo", "test", "live"]),
  authMethod: z.enum(["api_key", "oauth"]),
  apiKey: z.string().max(4000).default(""),
  oauthClientId: z.string().max(500).default(""),
  oauthClientSecret: z.string().max(4000).default(""),
  webhookSecret: z.string().max(4000).default(""),
});
async function authorize(
  context: { supabase: unknown; userId: string },
  orgId: string,
  action: "manage" | "sync" | "view" = "manage",
  connectionId?: string,
) {
  const client = context.supabase as RpcClient;
  const r = await client.rpc("wf_access", { _org: orgId });
  if (r.error) throw new Error("غير مصرح بخدمة وافق");
  const access = r.data as Record<string, boolean> | null;
  if (!access?.[action]) throw new Error("غير مصرح بخدمة وافق");
  if (connectionId) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const checked = await supabaseAdmin.rpc(
      "_wf_connection_authorize" as never,
      {
        _actor: context.userId,
        _org: orgId,
        _connection: connectionId,
        _action: action,
      } as never,
    );
    if (checked.error) throw new Error("الاتصال خارج الصلاحية");
  }
}

export const saveWafeqConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(saveSchema)
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.id ?? undefined);
    const s = await import("./wafeq.server");
    const id = await s.saveConnection(context.userId, data.orgId, data.id, data);
    return { id };
  });

export const testWafeqConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection.extend({ organizationId: z.string().max(200).optional() }))
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const s = await import("./wafeq.server");
    return s.testConnection(context.userId, data.connectionId, data.organizationId);
  });

export const syncWafeqReference = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    connection.extend({
      resources: z
        .array(
          z.enum([
            "organization",
            "organizations",
            "branches",
            "accounts",
            "bankAccounts",
            "paymentAccounts",
            "costCenters",
            "taxRates",
            "customers",
            "suppliers",
            "items",
            "financial_settings",
            "invoices",
            "payments",
            "creditNotes",
            "debitNotes",
            "bills",
            "expenses",
            "purchaseOrders",
            "journals",
          ]),
        )
        .min(1)
        .max(20),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "sync", data.connectionId);
    const s = await import("./wafeq.server");
    if (s.liveReadRuntime()) await authorize(context, data.orgId, "manage", data.connectionId);
    return s.syncReferences(context.userId, data.connectionId, data.resources);
  });

export const startWafeqOAuth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection.extend({ write: z.boolean().optional() }))
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = new URL(getRequest().url).origin;
    if (origin !== "http://localhost:8080" && !origin.startsWith("https://"))
      throw new Error("عنوان OAuth غير آمن");
    const s = await import("./wafeq.server");
    const prepared = await s.beginOAuth(
      context.userId,
      data.connectionId,
      origin,
      data.write === true,
    );
    const { setCookie } = await import("@tanstack/react-start/server");
    setCookie("wf_oauth_state", prepared.state, {
      httpOnly: true,
      secure: origin.startsWith("https:"),
      sameSite: origin.startsWith("https:") ? "none" : "lax",
      path: "/api/public/wafeq/oauth/callback",
      maxAge: 600,
    });
    return { url: prepared.url };
  });

export const revokeWafeqConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection)
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const s = await import("./wafeq.server");
    return s.revokeConnection(context.userId, data.connectionId);
  });

export const setWafeqConnectionDisabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    connection.extend({
      disabled: z.boolean(),
      reason: z.string().max(500).default(""),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc(
      "_wf_connection_disabled" as never,
      {
        _actor: context.userId,
        _connection: data.connectionId,
        _disabled: data.disabled,
        _reason: data.reason,
      } as never,
    );
    if (r.error) throw new Error(r.error.message);
    return { ok: true as const };
  });

export const archiveWafeqConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection.extend({ reason: z.string().trim().min(3).max(500) }))
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc(
      "_wf_connection_archive" as never,
      {
        _actor: context.userId,
        _connection: data.connectionId,
        _reason: data.reason,
      } as never,
    );
    if (r.error) throw new Error(r.error.message);
    return { ok: true as const };
  });

export const deleteWafeqConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection.extend({ reason: z.string().max(500).default("") }))
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc(
      "_wf_connection_delete" as never,
      {
        _actor: context.userId,
        _connection: data.connectionId,
        _reason: data.reason,
      } as never,
    );
    if (r.error) throw new Error(r.error.message);
    return { ok: true as const };
  });

export const tickWafeqWorker = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(org)
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId);
    const { runExternalWafeqWorker } = await import("./wafeq-financial.server");
    return runExternalWafeqWorker(context.userId, data.orgId);
  });

export const getWafeqSecurity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection)
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const s = await import("./wafeq-webhook.server");
    return s.connectionSecurity(context.userId, data.orgId, data.connectionId);
  });
export const approveWafeqRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    connection.extend({
      revision: z.number().int().positive(),
      organization: z.string().max(200).default(""),
      resources: z.array(z.string().min(1).max(80)).min(1).max(21),
      duration: z.enum(READ_APPROVAL_DURATION_VALUES).default("30d"),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = new URL(getRequest().url).origin;
    const s = await import("./wafeq-webhook.server");
    return s.approveConnectionRead(
      context.userId,
      data.orgId,
      data.connectionId,
      data.revision,
      data.organization,
      data.resources,
      origin,
      data.duration,
    );
  });
export const revokeWafeqRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection)
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const s = await import("./wafeq-webhook.server");
    return s.revokeConnectionRead(context.userId, data.orgId, data.connectionId);
  });
export const setupWafeqWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection.extend({ action: z.enum(["setup", "test", "reconcile"]) }))
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const s = await import("./wafeq-webhook.server");
    return s.manageWebhook(context.userId, data.connectionId, data.action);
  });
export const saveWafeqWebhookSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    connection.extend({
      revision: z.number().int().positive(),
      secret: z
        .string()
        .regex(/^whsec_[A-Za-z0-9+/=]+$/)
        .max(4000),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const s = await import("./wafeq-webhook.server");
    return s.saveManualWebhook(
      context.userId,
      data.orgId,
      data.connectionId,
      data.revision,
      data.secret,
    );
  });
export const syncWafeqEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection)
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { syncAccountingEvents } = await import("./wafeq-status.server");
    return syncAccountingEvents(context.userId, data.orgId, data.connectionId);
  });

export const getWafeqSetupSources = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    connection.extend({
      kind: z.enum([
        "revenue",
        "service",
        "tax",
        "discount",
        "payment",
        "expense",
        "customer",
        "credit",
        "obligation",
        "receivable",
      ]),
      schoolId: z.string().uuid(),
      yearId: z.string().uuid().nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "view", data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "_wf_setup_sources" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
        _kind: data.kind,
        _school: data.schoolId,
        _year: data.yearId,
      } as never,
    );
    if (result.error) throw new Error("تعذر تحميل مصادر ركاز");
    return result.data as WafeqSetupCatalog;
  });

export const setWafeqMappingState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    org.extend({
      id: z.string().uuid(),
      action: z.enum(["disable", "enable", "cancel"]),
      reason: z.string().max(500).default(""),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "_wf_mapping_state" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _id: data.id,
        _action: data.action,
        _reason: data.reason,
      } as never,
    );
    if (result.error) throw new Error("تعذر تغيير حالة التعيين");
    return { ok: true as const };
  });

export const cancelWafeqSchoolLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    org.extend({
      id: z.string().uuid(),
      reason: z.string().trim().min(3).max(500),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "_wf_school_link_cancel" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _id: data.id,
        _reason: data.reason,
      } as never,
    );
    if (result.error) throw new Error("تعذر إلغاء ربط المدرسة");
    return { ok: true as const };
  });

export const getWafeqSyncMonitor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection)
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc(
      "_wf_sync_monitor" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
      } as never,
    );
    if (r.error) throw new Error("تعذر قراءة حالة المزامنة");
    return JSON.parse(JSON.stringify(r.data)) as Record<string, MonitorJson>;
  });
export const setWafeqAutoSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(connection.extend({ enabled: z.boolean() }))
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc(
      "_wf_sync_set_enabled" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
        _enabled: data.enabled,
      } as never,
    );
    if (r.error)
      throw new Error(
        r.error.message.includes("مدير النظام")
          ? "مدير النظام فقط"
          : "تعذر تغيير المزامنة التلقائية",
      );
    // Live enqueue is atomic with the owner switch in the VPS function.
    if (data.enabled && !(await import("./wafeq.server")).liveReadRuntime()) {
      const queued = await supabaseAdmin.rpc(
        "_wf_sync_request" as never,
        { _connection: data.connectionId, _reason: "enabled" } as never,
      );
      if (queued.error || queued.data !== true) throw new Error("تعذرت جدولة مزامنة وافق");
    }
    return { ok: true };
  });

export const setWafeqTaxIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    connection.extend({
      studentId: z.string().uuid(),
      citizenship: z.enum(["saudi", "non_saudi"]),
      reason: z.string().trim().min(5).max(500),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "wf_tax_identity_set" as never,
      {
        _org: data.orgId,
        _connection: data.connectionId,
        _student: data.studentId,
        _citizenship: data.citizenship,
        _reason: data.reason,
      } as never,
    );
    if (result.error) throw new Error(result.error.message);
    return { ok: true as const };
  });

type MonitorJson =
  string | number | boolean | null | MonitorJson[] | { [key: string]: MonitorJson };

export const prepareWafeqSyntheticCollections = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator(connection)
  .handler(async ({ data, context }) => {
    await authorize(context, data.orgId, "manage", data.connectionId);
    const { prepareSyntheticStudentJourneys } = await import("./wafeq-financial.server");
    return prepareSyntheticStudentJourneys(context.userId, data.orgId, data.connectionId);
  });
