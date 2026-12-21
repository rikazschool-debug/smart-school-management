import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SanadReply } from "./sanad-contract";

const messageSchema = z.object({ role: z.enum(["user", "model"]), text: z.string().max(5000) });
const askSchema = z.object({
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
    return runSanadAgent(context.supabase, data.messages, {
      userId: context.userId,
      schoolId: data.schoolId,
      yearId: data.yearId ?? null,
      roleLabel: data.roleLabel ?? "مستخدم ركاز",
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
