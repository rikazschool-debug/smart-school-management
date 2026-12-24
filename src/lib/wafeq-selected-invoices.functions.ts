import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
const input = z.object({
  orgId: z.string().uuid(),
  connectionId: z.string().uuid(),
  schoolId: z.string().uuid(),
  yearId: z.string().uuid(),
  studentIds: z.array(z.string().uuid()).min(1).max(100),
});
export const previewStudentInvoiceBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const allowed = await context.supabase.rpc("sf_can", {
      _school: data.schoolId,
      _action: "view",
    });
    if (allowed.error || allowed.data !== true) throw new Error("غير مصرح بعرض حسابات الطلاب");
    const s = await import("./wafeq-selected-invoices.server");
    return s.previewSelectedInvoices(context.userId, data);
  });
export const issueStudentInvoiceBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input.extend({ simulation: z.boolean().default(true) }))
  .handler(async ({ data, context }) => {
    const allowed = await context.supabase.rpc("sf_can", {
      _school: data.schoolId,
      _action: "view",
    });
    if (allowed.error || allowed.data !== true) throw new Error("غير مصرح");
    // This release is authorized for simulation only. Real sends require separate release approval.
    if (!data.simulation) throw new Error("الإرسال الفعلي ينتظر موافقة منفصلة");
    const s = await import("./wafeq-selected-invoices.server");
    return s.issueSelectedInvoices(context.userId, data, true);
  });
