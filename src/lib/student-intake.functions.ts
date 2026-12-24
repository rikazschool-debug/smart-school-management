import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { intakeSchema } from "./student-intake";
import { sendIntakeCode, type IntakeSendResult } from "./student-intake.server";

/** Sends the registered data and a confirmation code to the guardian's WhatsApp; the code itself never reaches the browser. */
export const sendStudentIntakeCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => intakeSchema.parse(d))
  .handler(async ({ data, context }): Promise<IntakeSendResult> =>
    sendIntakeCode(context as never, data),
  );
