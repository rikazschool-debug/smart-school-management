import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { sanadScope } from "./sanad-scope.server";

const empty = {
  type: "object",
  properties: {},
  required: [],
  additionalProperties: false,
};
export const SANAD_WORKSPACE_READ_TOOLS = [
  {
    name: "school_teachers",
    description:
      "ابحث عن المعلمين المصرح بقراءتهم في المدرسة المحددة قبل طلب جدول معلم؛ لا تختَر من تشابه الاسم وحده.",
    parameters: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "teacher_schedule",
    description:
      "اقرأ جدول معلم محدد من النسخة المنشورة المعتمدة في المدرسة والعام المختارين، دون تعديل الحصص أو تعيين بديل.",
    parameters: {
      type: "object",
      properties: { teacherId: { type: "string" } },
      required: ["teacherId"],
      additionalProperties: false,
    },
  },
  {
    name: "guidance_records",
    description:
      "اقرأ قائمة الإحالات أو الحالات المصرح بها فقط، في تاريخ العام المختار. تعيد صفحة من 50 مع العدد الفعلي؛ لا تعتبر الصفحة جميع النتائج. لا تعيد الملاحظات الخاصة أو خطط الحالات.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["referral", "case"] },
        query: { type: "string" },
        offset: { type: "integer", minimum: 0 },
      },
      required: ["kind", "query", "offset"],
      additionalProperties: false,
    },
  },
  {
    name: "guidance_access",
    description:
      "تحقق من إتاحة الإرشاد والإحالات والإحصاءات للمستخدم في المدرسة المختارة باستخدام صلاحيات ركاز الأصلية؛ لا تستنتج صلاحيات من اسم الدور.",
    parameters: empty,
  },
] as const;

type Scope = Awaited<ReturnType<typeof sanadScope>>;
const search = z.string().trim().max(120);
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** Only called after sanadScope; all reads use the caller's RLS-bound client. */
export async function readSanadWorkspace(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
  scope: Scope,
): Promise<{ output: unknown }> {
  const identity = { schoolName: scope.schoolName, yearName: scope.yearName };
  if (name === "school_teachers") {
    const query = search.parse(args["query"]);
    const r = await db
      .from("teachers")
      .select("id,full_name")
      .eq("school_id", scope.school)
      .ilike("full_name", `%${query.replace(/[%_\\]/g, " ")}%`)
      .order("full_name")
      .limit(50);
    if (r.error) throw new Error("تعذرت قراءة المعلمين المصرح بهم");
    return {
      output: {
        ...identity,
        teachers: r.data,
        count: r.data.length,
        limitedTo: 50,
      },
    };
  }
  if (name === "teacher_schedule") {
    const teacher = z.string().uuid().parse(args["teacherId"]);
    const t = await db
      .from("teachers")
      .select("id,full_name")
      .eq("id", teacher)
      .eq("school_id", scope.school)
      .maybeSingle();
    if (t.error || !t.data) throw new Error("المعلم غير موجود أو خارج المدرسة وصلاحيتك");
    const r = await db
      .from("timetable_slots")
      .select(
        "day,periods(name,start_time,end_time),courses(subjects(name)),sections(name),timetables!inner(year_id,status,is_active)",
      )
      .eq("school_id", scope.school)
      .eq("teacher_id", teacher)
      .eq("timetables.year_id", scope.year)
      .eq("timetables.status", "published")
      .eq("timetables.is_active", true)
      .order("day")
      .limit(100);
    if (r.error) throw new Error("تعذرت قراءة الجدول المنشور المصرح به");
    return {
      output: {
        ...identity,
        teacherName: t.data.full_name,
        slots: r.data,
        count: r.data.length,
        limitedTo: 100,
      },
    };
  }
  if (name === "guidance_access") {
    const r = await db.rpc("edu_guidance_me", { _school: scope.school });
    if (r.error) throw new Error("تعذر التحقق من صلاحيات الإرشاد");
    const value = object(r.data);
    return {
      output: {
        ...identity,
        counselor: value["counselor"] === true,
        canRefer: value["can_refer"] === true,
        canReadStatistics: value["stats"] === true,
      },
    };
  }
  if (name === "guidance_records") {
    const input = z
      .object({
        kind: z.enum(["case", "referral"]),
        query: search,
        offset: z.number().int().min(0).max(100000),
      })
      .parse(args);
    const access = await db.rpc("edu_guidance_me", { _school: scope.school });
    if (access.error) throw new Error("تعذر التحقق من صلاحيات الإرشاد");
    const caps = object(access.data);
    if (caps["counselor"] !== true && (input.kind === "case" || caps["can_refer"] !== true))
      throw new Error("لا تملك صلاحية قراءة هذه السجلات الإرشادية؛ لم تُكشف أي حالة خاصة");
    const r = await db.rpc("edu_find", {
      _school: scope.school,
      _kind: input.kind,
      _f: { q: input.query, from: scope.start, to: scope.end },
      _offset: input.offset,
      _limit: 50,
    });
    if (r.error) throw new Error("تعذرت قراءة السجلات الإرشادية المصرح بها");
    const result = object(r.data);
    const rows = Array.isArray(result["rows"]) ? (result["rows"] as unknown[]) : [];
    // Native edu_find already hides counselor-only referral fields; minimize further for AI.
    const records = rows.map((value) => {
      const row = object(value);
      return Object.fromEntries(
        ["id", "ref_no", "person", "status", "record_date", "title"].map((key) => [
          key,
          row[key] ?? null,
        ]),
      );
    });
    const total = Number(result["total"]);
    if (!Number.isSafeInteger(total) || total < records.length)
      throw new Error("تعذر التحقق من عدد السجلات؛ لا يمكن عرض إجمالي تقديري");
    return {
      output: {
        ...identity,
        records,
        count: records.length,
        total,
        offset: input.offset,
        nextOffset:
          input.offset + records.length < total && records.length > 0
            ? input.offset + records.length
            : null,
      },
    };
  }
  throw new Error("أداة القراءة غير مدعومة");
}
