import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
const scope = z.object({
  orgId: z.string().uuid(),
  connectionId: z.string().uuid(),
});
const source = scope.extend({
  sourceType: z.enum([
    "sf_obligations",
    "sf_collections",
    "pc_expenses",
    "sf_carries",
    "sf_credit_moves",
    "students",
    "guardians",
    "pc_requests",
    "pc_disb",
    "pc_custodies",
    "pc_refunds",
    "pc_moves",
  ]),
  sourceId: z.string().uuid(),
});
export const processRecordedStudentCollection = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ studentId: z.string().uuid(), collectionId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    // Finance tables are RPC-only (RLS has no direct SELECT policy). Read the
    // caller-authorized account before resolving the exact saved collection.
    const account = await context.supabase.rpc("sf_get", {
      _student: data.studentId,
    });
    const finance = account.data as unknown as {
      collections?: Record<string, unknown>[];
    } | null;
    const saved = finance?.collections?.find(
      (c) => c["id"] === data.collectionId && c["student_id"] === data.studentId,
    );
    if (
      account.error ||
      !saved ||
      typeof saved["school_id"] !== "string" ||
      typeof saved["org_id"] !== "string"
    )
      throw new Error("السداد غير متاح ضمن حساب الطالب");
    const allowed = await context.supabase.rpc("sf_can", {
      _school: saved["school_id"],
      _action: "collect",
    });
    if (allowed.error) throw new Error("غير مصرح بمعالجة هذا السداد");
    if (allowed.data !== true) {
      if (saved["method"] !== "bank") throw new Error("غير مصرح بمعالجة هذا السداد");
      const approval = await context.supabase.rpc("sf_can", {
        _school: saved["school_id"],
        _action: "approve",
      });
      if (approval.error || approval.data !== true) throw new Error("غير مصرح بمعالجة هذا السداد");
    }
    const { processRecordedCollection } = await import("./wafeq-financial.server");
    return processRecordedCollection(context.userId, saved["org_id"], data.collectionId);
  });
/** Per-imported-student fee choices: caller-bound permissions and placement are proved before the service-only writer. */
export const prepareImportedStudentFees = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      studentId: z.string().uuid(),
      yearId: z.string().uuid(),
      terms: z
        .array(z.number().int().min(1).max(2))
        .min(1)
        .max(2)
        .refine((v) => new Set(v).size === v.length),
      due1: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable(),
      due2: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const student = await context.supabase
      .from("students")
      .select("id,school_id")
      .eq("id", data.studentId)
      .single();
    if (student.error) throw new Error("الطالب غير متاح");
    const [edit, place, enrollment] = await Promise.all([
      context.supabase.rpc("can_edit_students", {
        _school: student.data.school_id,
      }),
      context.supabase.rpc("can_place_students", {
        _school: student.data.school_id,
      }),
      context.supabase
        .from("enrollments")
        .select("id")
        .eq("student_id", data.studentId)
        .eq("school_id", student.data.school_id)
        .eq("year_id", data.yearId)
        .eq("status", "active")
        .maybeSingle(),
    ]);
    if (edit.error || place.error || edit.data !== true || place.data !== true)
      throw new Error("غير مصرح");
    if (enrollment.error || !enrollment.data) throw new Error("الطالب غير مسكّن في هذا العام");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const saved = await supabaseAdmin.rpc(
      "_student_import_fees" as never,
      {
        _student: data.studentId,
        _year: data.yearId,
        _terms: data.terms,
        _due1: data.due1,
        _due2: data.due2,
      } as never,
    );
    if (saved.error) {
      if (saved.error.code === "PGRST202" || saved.error.code === "42883")
        throw new Error(
          "لم يكتمل تحديث خدمة رسوم الاستيراد؛ الطالب محفوظ ولم تُرسل فاتورته. يلزم تحديث الخدمة قبل إعادة المحاولة.",
        );
      throw new Error(saved.error.message);
    }
    return saved.data as { fees: number; skipped: number };
  });
/** After a student is saved: issue their invoices automatically when sending is open for their year. */
export const issueSavedStudentInvoices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ studentId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const student = await context.supabase
      .from("students")
      .select("id,school_id,schools!inner(org_id)")
      .eq("id", data.studentId)
      .single();
    if (student.error) throw new Error("الطالب غير متاح");
    const can = await context.supabase.rpc("can_edit_students", {
      _school: student.data.school_id,
    });
    if (can.error || can.data !== true) throw new Error("غير مصرح");
    const { issueStudentInvoices } = await import("./wafeq-financial.server");
    return issueStudentInvoices(
      context.userId,
      (student.data.schools as unknown as { org_id: string }).org_id,
      data.studentId,
    );
  });
export const prepareWafeqPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(source)
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc(
      "wf_checked_call" as never,
      {
        _org: data.orgId,
        _connection: data.connectionId,
        _call: "wf_preview_source",
        _args: { _type: data.sourceType, _id: data.sourceId },
      } as never,
    );
    const checked = r.data as unknown as {
      ok: boolean;
      data: Record<string, unknown>;
    };
    if (r.error || !checked?.ok) throw new Error("المصدر خارج الصلاحية أو غير متاح");
    const { stageWafeqSourceJourney } = await import("./wafeq-financial.server");
    return stageWafeqSourceJourney(
      context.userId,
      data.orgId,
      data.connectionId,
      data.sourceType,
      data.sourceId,
    );
  });
export const simulateWafeqOperation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ operationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    // Run only against the explicitly authorized test backend, never a later production binding.
    if (process.env["SUPABASE_URL"] !== "https://czoaudsfbinpkwqsmhrd.supabase.co")
      throw new Error("المحاكاة متاحة في بيئة الاختبار فقط");
    const { simulateFinancialOperation } = await import("./wafeq-financial.server");
    return simulateFinancialOperation(
      context.userId,
      data.orgId,
      data.connectionId,
      data.operationId,
    );
  });
export const executeApprovedWafeqTestOperation = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ operationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    if (process.env["SUPABASE_URL"] !== "https://czoaudsfbinpkwqsmhrd.supabase.co")
      throw new Error("التنفيذ الاختباري غير متاح خارج قاعدة الاختبار");
    const { runApprovedWafeqTestOperation } = await import("./wafeq-financial.server");
    return runApprovedWafeqTestOperation(
      context.userId,
      data.orgId,
      data.connectionId,
      data.operationId,
    );
  });
/** Owner approval of one resend for the single rejected test invoice; nothing is sent here. */
export const requalifyWafeqRejectedInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ operationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    if (process.env["SUPABASE_URL"] !== "https://czoaudsfbinpkwqsmhrd.supabase.co")
      throw new Error("التنفيذ الاختباري غير متاح خارج قاعدة الاختبار");
    const { requalifyRejectedWafeqInvoice } = await import("./wafeq-financial.server");
    return requalifyRejectedWafeqInvoice(
      context.userId,
      data.orgId,
      data.connectionId,
      data.operationId,
    );
  });
export const inspectWafeqTestPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ operationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { inspectExistingWafeqPayment } = await import("./wafeq-financial.server");
    return inspectExistingWafeqPayment(
      context.userId,
      data.orgId,
      data.connectionId,
      data.operationId,
    );
  });
export const correctWafeqInvoiceFields = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ operationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { correctApprovedInvoiceFields } = await import("./wafeq-invoice-fields.server");
    return correctApprovedInvoiceFields(
      context.userId,
      data.orgId,
      data.connectionId,
      data.operationId,
    );
  });
export const finalizeWafeqTestInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ operationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { finalizeApprovedWafeqInvoice } = await import("./wafeq-invoice-finalize.server");
    return finalizeApprovedWafeqInvoice(
      context.userId,
      data.orgId,
      data.connectionId,
      data.operationId,
    );
  });
export const prepareWafeqOutboxOperations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope)
  .handler(async ({ data, context }) => {
    if (process.env["SUPABASE_URL"] !== "https://czoaudsfbinpkwqsmhrd.supabase.co")
      throw new Error("test_backend_required");
    const { prepareWafeqOutbox } = await import("./wafeq-financial.server");
    return prepareWafeqOutbox(context.userId, data.orgId, data.connectionId);
  });
const invoiceYear = scope.extend({ yearId: z.string().uuid() });
export const getWafeqInvoiceBacklog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(invoiceYear)
  .handler(async ({ data, context }) => {
    const { readWafeqInvoiceBacklog } = await import("./wafeq-financial.server");
    return readWafeqInvoiceBacklog(context.userId, data.orgId, data.connectionId, data.yearId);
  });
export const sendWafeqInvoiceBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    invoiceYear.extend({
      cursor: z.string().uuid().nullable(),
      reason: z.string().trim().min(3).max(500),
      limit: z.number().int().min(1).max(10).default(10),
    }),
  )
  .handler(async ({ data, context }) => {
    const { processWafeqInvoiceBatch } = await import("./wafeq-financial.server");
    return processWafeqInvoiceBatch(
      context.userId,
      data.orgId,
      data.connectionId,
      data.yearId,
      data.cursor,
      data.reason,
      data.limit,
    );
  });
const pair = z.object({
  leftOrg: z.string().uuid(),
  leftConnection: z.string().uuid(),
  rightOrg: z.string().uuid(),
  rightConnection: z.string().uuid(),
  key: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/),
  leftNodes: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
  rightNodes: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
});
export const approveWafeqPair = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(pair)
  .handler(async ({ data, context }) => {
    const { approveWafeqPairSide } = await import("./wafeq-pairs.server");
    return approveWafeqPairSide(context.userId, data);
  });
export const stageWafeqPair = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(pair)
  .handler(async ({ data, context }) => {
    const { stageApprovedWafeqPair } = await import("./wafeq-pairs.server");
    return stageApprovedWafeqPair(context.userId, data);
  });
