import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ReceiptIdentity } from "./wafeq/official-documents";
/** Identity is read as the caller, never through the privileged accounting client. */
export async function readReceiptIdentity(
  client: SupabaseClient<Database>,
  studentId: string,
): Promise<ReceiptIdentity> {
  const [student, guardians] = await Promise.all([
    client
      .from("students")
      .select("full_name,csmart_no,student_no,schools(name)")
      .eq("id", studentId)
      .maybeSingle(),
    client
      .from("student_guardians")
      .select("guardian_id,guardians(full_name,national_id)")
      .eq("student_id", studentId)
      .eq("verified", true)
      .eq("can_follow", true)
      .order("created_at"),
  ]);
  const s = student.error ? null : student.data;
  // Multiple guardians remain distinct. Do not silently substitute the payer or choose an arbitrary identity.
  const gs = guardians.error ? [] : guardians.data;
  const g = gs.length === 1 ? gs[0]?.guardians : null;
  const school = s?.schools as { name?: string } | null;
  const guardian = g as { full_name?: string; national_id?: string } | null;
  const number = s?.csmart_no || s?.student_no || null;
  const identity = {
    student: s?.full_name ?? null,
    studentNumber: number == null ? null : String(number),
    school: school?.name ?? null,
    guardianName: guardian?.full_name ?? null,
    guardianId: guardian?.national_id ?? null,
  };
  return {
    ...identity,
    missing: Object.entries(identity)
      .filter(([, value]) => !value)
      .map(([key]) => key),
    guardianNotice: guardians.error
      ? "تعذرت قراءة ولي الأمر بصلاحية المستخدم الحالي"
      : gs.length > 1
        ? "يوجد أكثر من ولي أمر متحقق؛ لم تُختر هوية بالافتراض"
        : !gs.length
          ? "لا يوجد ولي أمر متحقق ومتاح للقراءة"
          : null,
  };
}
