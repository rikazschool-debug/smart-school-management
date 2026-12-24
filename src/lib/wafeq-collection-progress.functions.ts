import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
/** Three independent states of one recorded collection; read-only, nothing is staged or sent. */
export const readCollectionWafeqProgress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ studentId: z.string().uuid(), collectionId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const account = await context.supabase.rpc("sf_get", {
      _student: data.studentId,
    });
    const finance = account.data as unknown as {
      collections?: Record<string, unknown>[];
    } | null;
    const saved = finance?.collections?.find(
      (c) => c["id"] === data.collectionId && c["student_id"] === data.studentId,
    );
    if (account.error || !saved || typeof saved["org_id"] !== "string")
      throw new Error("السداد غير متاح ضمن حساب الطالب");
    const { collectionWafeqProgress } = await import("./wafeq-collection-progress.server");
    return collectionWafeqProgress(saved["org_id"], data.collectionId);
  });
