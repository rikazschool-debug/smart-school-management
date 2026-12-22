import type { SupabaseClient } from "@supabase/supabase-js";
import type { SanadContext } from "./sanad-tools.server";
import { z } from "zod";

export async function sanadScope(
  db: SupabaseClient,
  ctx: SanadContext,
  requestedSchool?: unknown,
  requestedYear?: unknown,
  academic = false,
) {
  const school =
    typeof requestedSchool === "string" && requestedSchool ? requestedSchool : ctx.schoolId;
  const year = typeof requestedYear === "string" && requestedYear ? requestedYear : ctx.yearId;
  if (ctx.schoolId && school !== ctx.schoolId)
    throw new Error("المدرسة خارج السياق الحالي؛ اخترها من مبدّل الفرع أولًا");
  if (ctx.yearId && year !== ctx.yearId) throw new Error("العام خارج السياق الحالي؛ اختره أولًا");
  if (!school) throw new Error("حدد المدرسة أولًا");
  z.string().uuid().parse(school);
  const s = await db
    .from("schools")
    .select("id,org_id,name,is_active")
    .eq("id", school)
    .maybeSingle();
  if (s.error || !s.data?.is_active) throw new Error("المدرسة غير متاحة أو خارج صلاحيتك");
  if (ctx.orgId && s.data.org_id !== ctx.orgId) throw new Error("المدرسة خارج المجموعة الحالية");
  if (!year) {
    if (academic) throw new Error("حدد العام الدراسي أولًا؛ لا يتم الانتقال إلى عام آخر تلقائيًا");
    return {
      school,
      year: null,
      schoolName: String(s.data.name),
      yearName: null,
      org: String(s.data.org_id),
      start: null,
      end: null,
    };
  }
  z.string().uuid().parse(year);
  const y = await db
    .from("academic_years")
    .select("id,name,start_date,end_date,available")
    .eq("id", year)
    .eq("school_id", school)
    .maybeSingle();
  const allowed = await db.rpc("year_allowed", { _year: year });
  if (y.error || !y.data?.available || allowed.error || allowed.data !== true)
    throw new Error("العام المحدد غير متاح في هذه المدرسة أو خارج صلاحيتك");
  return {
    school,
    year,
    schoolName: String(s.data.name),
    yearName: String(y.data.name ?? ""),
    org: String(s.data.org_id),
    start: String(y.data.start_date),
    end: String(y.data.end_date),
  };
}
