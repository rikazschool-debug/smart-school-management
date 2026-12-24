import type { SupabaseClient } from "@supabase/supabase-js";
// New-student intake: the guardian confirms the registered data with a WhatsApp code before the student is saved.
// The confirmed data and the hashed code live in the service-only student_intake_challenges table; SQL student_intake_verify/_save own the rest.
import {
  INTAKE_CODE_MINUTES,
  INTAKE_OTP_TEMPLATE,
  INTAKE_TEMPLATE,
  intakeCodeHash,
  intakeTemplateParams,
  type Intake,
} from "./student-intake";
import { normPhone } from "./people-import";

type Caller = {
  supabase: Pick<SupabaseClient, "from" | "rpc">;
  userId: string;
};
export type IntakeSendResult = { challenge: string; masked: string } | { error: string };

function code6() {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return String(b[0]! % 1_000_000).padStart(6, "0");
}
const mask = (p: string) => "05" + "•".repeat(5) + p.slice(-3);

export async function sendIntakeCode(ctx: Caller, v: Intake): Promise<IntakeSendResult> {
  const phone = normPhone(v.guardian.phone);
  if (!phone) return { error: "جوال ولي الأمر غير صحيح" };
  const can = await ctx.supabase.rpc(
    "can_edit_students" as never,
    { _school: v.schoolId } as never,
  );
  if (can.error || can.data !== true)
    return { error: "لا تملك صلاحية إضافة الطلاب في هذه المدرسة" };
  const dup = await ctx.supabase
    .from("students")
    .select("id")
    .eq("school_id", v.schoolId)
    .eq("national_id", v.student.national_id)
    .limit(1);
  if (dup.error) return { error: "تعذّر التحقق من رقم هوية الطالب" };
  if ((dup.data as unknown[]).length)
    return { error: "رقم هوية الطالب مسجّل من قبل في هذه المدرسة" };
  const school = await ctx.supabase
    .from("schools")
    .select("name")
    .eq("id", v.schoolId)
    .maybeSingle();
  const schoolName = String((school.data as { name?: string } | null)?.name ?? "").trim();
  if (!schoolName) return { error: "تعذّرت قراءة بيانات المدرسة" };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const table = () => supabaseAdmin.from("student_intake_challenges" as never) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  // one registrar cannot flood a guardian: at most 5 codes per 10 minutes
  const recent = await table()
    .select("id", { count: "exact", head: true })
    .eq("created_by", ctx.userId)
    .gte("created_at", new Date(Date.now() - 600_000).toISOString());
  if ((recent.count ?? 0) >= 5)
    return {
      error: "أُرسلت عدة رموز خلال وقت قصير. انتظر بضع دقائق ثم أعد المحاولة",
    };

  const id = crypto.randomUUID(),
    code = code6();
  const { schoolId: _school, ...payload } = v;
  const ins = await table().insert({
    id,
    school_id: v.schoolId,
    created_by: ctx.userId,
    phone,
    code_hash: await intakeCodeHash(id, code),
    payload,
    expires_at: new Date(Date.now() + INTAKE_CODE_MINUTES * 60_000).toISOString(),
  });
  if (ins.error) return { error: "تعذّر تجهيز رمز التأكيد" };
  const mark = (send_status: string) =>
    table().update({ send_status, updated_at: new Date().toISOString() }).eq("id", id);

  const baseUrl = process.env["WATI_API_BASE_URL"],
    token = process.env["WATI_API_TOKEN"];
  if (!baseUrl || !token) {
    await mark("failed");
    return { error: "خدمة واتساب غير مهيأة" };
  }
  const { automaticTemplate, sendAutomatic } = await import("./message-delivery.server");
  // Both templates must be approved before anything is sent, so the guardian never gets a code without the data (or the reverse).
  for (const t of [INTAKE_TEMPLATE, INTAKE_OTP_TEMPLATE] as const) {
    try {
      await automaticTemplate(t, baseUrl, token);
    } catch {
      await mark("waiting_template");
      return {
        error: `قالب واتساب «${t}» غير موجود أو غير معتمد بعد في واتي، أو أن متغيراته لا تطابق المطلوب`,
      };
    }
  }
  // 1) the registered data (Utility, no code) 2) the code alone (Authentication)
  const info = await sendAutomatic(
    baseUrl,
    token,
    INTAKE_TEMPLATE,
    phone,
    `rk-intake-${id}`,
    intakeTemplateParams(v, schoolName),
  );
  if (info.status !== "accepted") {
    await mark(info.status);
    return {
      error:
        "تعذّر إرسال بيانات الطالب عبر واتساب إلى جوال ولي الأمر. تحقق من الرقم ثم أعد المحاولة",
    };
  }
  const sent = await sendAutomatic(
    baseUrl,
    token,
    INTAKE_OTP_TEMPLATE,
    phone,
    `rk-intake-otp-${id}`,
    { "1": code },
  );
  await mark(sent.status);
  if (sent.status !== "accepted")
    return {
      error: "أُرسلت بيانات الطالب، لكن تعذّر إرسال رمز التأكيد. أعد المحاولة بعد قليل",
    };
  return { challenge: id, masked: mask(phone) };
}
