import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
const base = z.object({
  orgId: z.string().uuid(),
  connectionId: z.string().uuid(),
});
export const getWafeqDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(base)
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-documents.server");
    return JSON.stringify(await s.documentWorkspace(context.userId, data.orgId, data.connectionId));
  });
export const inspectWafeqDocumentBranch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    base.extend({
      resource: z.enum(["invoices", "payments", "credit_notes"]),
      documentId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-documents.server");
    return s.inspectDocumentBranch(
      context.userId,
      data.orgId,
      data.connectionId,
      data.resource,
      data.documentId,
    );
  });
const review = base.extend({
  resource: z.enum(["invoices", "payments", "credit_notes", "debit_notes"]),
  documentId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
  reason: z.string().trim().min(3).max(1000),
});
export const proposeWafeqDocumentScope = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(review.extend({ schoolId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { isConnectionTestBackend } = await import("./connection-test-policy");
    if (
      !isConnectionTestBackend(process.env["SUPABASE_URL"]) &&
      !(await import("./wafeq.server")).liveReadRuntime()
    )
      throw new Error("بيئة اتصال غير معتمدة");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc(
      "wf_document_scope_propose" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
        _resource: data.resource,
        _external: data.documentId,
        _school: data.schoolId,
        _reason: data.reason,
      } as never,
    );
    if (r.error) throw new Error("تعذر حفظ الاقتراح؛ تحقق من الصلاحية والمدرسة ومرجع المستند");
    return { saved: true, noProviderWrites: true };
  });
export const decideWafeqDocumentScope = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(review.extend({ approve: z.boolean() }))
  .handler(async ({ data, context }) => {
    const { isConnectionTestBackend } = await import("./connection-test-policy");
    if (
      !isConnectionTestBackend(process.env["SUPABASE_URL"]) &&
      !(await import("./wafeq.server")).liveReadRuntime()
    )
      throw new Error("بيئة اتصال غير معتمدة");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc(
      "wf_document_scope_decide" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
        _resource: data.resource,
        _external: data.documentId,
        _approve: data.approve,
        _reason: data.reason,
      } as never,
    );
    if (r.error) throw new Error("تعذر اعتماد القرار؛ تحقق من التفويض المستقل وصلاحية المراجعة");
    return { saved: true, noProviderWrites: true };
  });
