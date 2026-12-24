import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { verifySanadServiceResult } from "./sanad-service-write";
import type { SanadReply } from "./sanad-contract";

const messageSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().max(5000),
});
const askSchema = z.object({
  orgId: z.string().uuid(),
  schoolId: z.string().uuid().nullable(),
  yearId: z.string().uuid().nullable().optional(),
  roleLabel: z.string().max(100).optional(),
  messages: z.array(messageSchema).min(1).max(24),
});
export const askSanad = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => askSchema.parse(data))
  .handler(async ({ data, context }): Promise<SanadReply> => {
    const { runSanadAgent } = await import("./sanad-agent.server");
    const { resolveSanadIdentity, SanadAccessError } = await import("./sanad-access.server");
    let identity;
    try {
      identity = await resolveSanadIdentity(
        context.supabase,
        context.userId,
        data.orgId,
        data.schoolId,
      );
    } catch (error) {
      if (!(error instanceof SanadAccessError)) throw error;
      console.error("[sanad]", { stage: "authorization", code: error.code });
      return { text: error.message, tools: [], action: null };
    }
    return runSanadAgent(context.supabase, data.messages, {
      ...(data.orgId ? { orgId: data.orgId } : {}),
      userId: context.userId,
      schoolId: data.schoolId,
      yearId: data.yearId ?? null,
      roleLabel: identity.roleLabel,
    });
  });

export const executeSanadCollection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ actionId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc(
      "sanad_collection_execute" as never,
      { _action: data.actionId } as never,
    );
    if (result.error)
      return {
        status: "failed" as const,
        message: "تعذر تنفيذ السداد. لم تُنشأ عملية جديدة؛ أعد المحاولة من المعاينة نفسها.",
      };
    const value = result.data as unknown as {
      status?: string;
      collectionId?: string;
      replayed?: boolean;
      message?: string;
    };
    if (value.status !== "succeeded" || !value.collectionId)
      return {
        status: "failed" as const,
        message:
          "رُفض السداد أو تغيّرت الصلاحية أو بيانات الرسوم. راجع حساب الطالب وأنشئ معاينة جديدة.",
      };
    const student = await context.supabase
      .from("sanad_actions")
      .select("student_id,payload")
      .eq("id", data.actionId)
      .maybeSingle();
    if (student.error || !student.data)
      return {
        status: "unknown" as const,
        message: "تم تنفيذ العملية لكن تعذر جلب السند. لا تكرر السداد؛ راجع سجل الطالب.",
      };
    const receipts = await context.supabase.rpc(
      "sf_student_receipts" as never,
      { _student: student.data.student_id } as never,
    );
    if (receipts.error)
      return {
        status: "unknown" as const,
        message: "تم تنفيذ العملية لكن تعذر جلب السند. لا تكرر السداد؛ راجع سجل الطالب.",
      };
    const list = receipts.data as unknown as Array<{
      collection_id?: string;
      number?: string;
      status?: string;
    }>;
    const receipt = list.find((r) => r.collection_id === value.collectionId);
    const bank = (student.data.payload as { method?: string }).method === "bank";
    if (!receipt && !bank)
      return {
        status: "unknown" as const,
        message:
          "تم تسجيل السداد لكن لم يظهر سنده بعد. لا تُنشئ عملية أخرى؛ أعد قراءة السند من حساب الطالب.",
      };
    return {
      status: "succeeded" as const,
      receiptNumber: receipt?.number ?? null,
      pendingReview: bank || receipt?.status === "pending",
      replayed: value.replayed === true,
      message:
        bank || receipt?.status === "pending"
          ? "تم تسجيل التحويل وهو بانتظار اعتماد المحاسب."
          : "تم تسجيل السداد وإصدار السند الداخلي في ركاز؛ لا يُعد سند وافق رسميًا.",
    };
  });

export const executeSanadPlacement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ actionId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { isConnectionTestBackend } = await import("./connection-test-policy");
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
      throw new Error("التنفيذ متاح في بيئة الاختبار فقط");
    const r = await context.supabase.rpc("sanad_placement_execute", {
      _action: data.actionId,
    });
    if (r.error)
      return {
        status: "failed",
        message: "رُفض التسكين؛ تحقق من الصلاحية والعام وبيانات الطالب.",
      };
    const value = r.data as {
      status: string;
      enrollmentId?: string;
      replayed?: boolean;
    };
    if (value.status !== "succeeded" || !value.enrollmentId)
      return {
        status: "failed",
        message: "لم يُنفذ التغيير. المعاينة قديمة أو الشعبة غير متاحة؛ التسكين السابق محفوظ.",
      };
    const verified = await context.supabase
      .from("enrollments")
      .select("id,section_id")
      .eq("id", value.enrollmentId)
      .maybeSingle();
    if (verified.error || !verified.data)
      return {
        status: "unknown",
        message: "تعذر قراءة نتيجة التسكين؛ لا تبدأ عملية أخرى قبل مراجعة سجل الطالب.",
      };
    return {
      status: "succeeded",
      replayed: value.replayed === true,
      message: "تم التسكين وتحقق سند من ظهوره في سجل الطالب.",
    };
  });

export const executeSanadAcademic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ actionId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { isConnectionTestBackend } = await import("./connection-test-policy");
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
      throw new Error("التنفيذ متاح في بيئة الاختبار فقط");
    const r = await context.supabase.rpc("sanad_academic_execute", {
      _action: data.actionId,
    });
    const value = r.data as {
      status?: string;
      replayed?: boolean;
      homeworkId?: string;
      submissionId?: string;
      sheetId?: string;
      studentId?: string;
      transferId?: string;
      substitutionId?: string;
      guidanceId?: string;
      substitutionStatus?: string;
      sessionIds?: string[];
      followupId?: string;
    } | null;
    if (r.error || value?.status !== "succeeded")
      return {
        status: "failed",
        message:
          "لم يُنفذ التغيير؛ راجع الصلاحية والعام والسعة وإصدار السجلات، ثم أنشئ معاينة صحيحة.",
      };
    const readback = value.substitutionId
      ? await context.supabase
          .from("substitutions")
          .select("id,status")
          .eq("id", value.substitutionId)
          .maybeSingle()
      : value.guidanceId
        ? await context.supabase.rpc("edu_detail", { _id: value.guidanceId })
        : value.homeworkId
          ? await context.supabase
              .from("homework")
              .select("id")
              .eq("id", value.homeworkId)
              .maybeSingle()
          : value.submissionId
            ? await context.supabase
                .from("homework_grades")
                .select("id")
                .eq("submission_id", value.submissionId)
                .maybeSingle()
            : value.sheetId
              ? await context.supabase
                  .from("lesson_attendance")
                  .select("id")
                  .eq("id", value.sheetId)
                  .maybeSingle()
              : value.transferId
                ? await context.supabase.rpc("ad_transfer_get", {
                    _id: value.transferId,
                  })
                : await context.supabase
                    .from("students")
                    .select("id")
                    .eq("id", value.studentId ?? "")
                    .maybeSingle();
    if (
      readback.error ||
      !readback.data ||
      ((value.substitutionId || value.guidanceId) &&
        !verifySanadServiceResult(value, readback.data))
    )
      return {
        status: "unknown",
        message: "تمت العملية لكن تعذرت قراءة نتيجتها؛ لا تبدأ تغييرًا آخر.",
      };
    return {
      status: "succeeded",
      message: value.replayed
        ? "تم استرجاع نتيجة العملية الأصلية دون تكرارها."
        : "تم تنفيذ التغيير وتحقق سند من وجود نتيجته في سجلات ركاز.",
    };
  });
