import type { SupabaseClient } from "@supabase/supabase-js";
import type { SanadContext } from "./sanad-tools.server";
import type { SanadPlacementPreview } from "./sanad-contract";
import { sanadScope } from "./sanad-scope.server";
import { readSanadWorkspace, SANAD_WORKSPACE_READ_TOOLS } from "./sanad-workspace-read.server";

export const SANAD_ACADEMIC_TOOLS = [
  ...SANAD_WORKSPACE_READ_TOOLS,
  {
    name: "school_sections",
    description: "اقرأ الشعب المتاحة في المدرسة والعام الحاليين قبل اختيار شعبة للتسكين.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "student_placement",
    description: "اقرأ تسكين طالب محدد في العام الحالي من سجلات ركاز.",
    parameters: {
      type: "object",
      properties: { studentId: { type: "string" } },
      required: ["studentId"],
      additionalProperties: false,
    },
  },
  {
    name: "student_schedule",
    description: "اقرأ حصص شعبة الطالب من الجدول المنشور للعام الحالي فقط.",
    parameters: {
      type: "object",
      properties: { studentId: { type: "string" } },
      required: ["studentId"],
      additionalProperties: false,
    },
  },
  {
    name: "guidance_summary",
    description:
      "اقرأ إحصاءات الإرشاد المسموح بها فقط؛ القيم -1 محجوبة ولا يجوز استنتاجها. لا تقرأ الحالات السرية.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "prepare_placement",
    description:
      "جهز معاينة تسكين/تغيير شعبة لطالب اصطناعي في نفس المدرسة والعام. حدد الطالب والشعبة من أدوات القراءة دون تخمين. التنفيذ من زر تأكيد مستقل فقط.",
    parameters: {
      type: "object",
      properties: {
        studentId: { type: "string" },
        sectionId: { type: "string" },
      },
      required: ["studentId", "sectionId"],
      additionalProperties: false,
    },
  },
] as const;

export async function runSanadAcademic(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
  ctx: SanadContext,
): Promise<{ output: unknown; action?: SanadPlacementPreview }> {
  const scope = await sanadScope(db, ctx, null, null, true);
  if (SANAD_WORKSPACE_READ_TOOLS.some((tool) => tool.name === name))
    return readSanadWorkspace(db, name, args, scope);
  if (name === "school_sections") {
    const r = await db
      .from("sections")
      .select("id,name,capacity,grade_id")
      .eq("school_id", scope.school)
      .eq("year_id", scope.year)
      .order("name")
      .limit(50);
    if (r.error) throw new Error("تعذرت قراءة الشعب المصرح بها");
    return {
      output: { sections: r.data, count: r.data.length, limitedTo: 50 },
    };
  }
  if (name === "guidance_summary") {
    const r = await db.rpc("edu_guidance_stats", {
      _school: scope.school,
      _from: scope.start,
      _to: scope.end,
    });
    if (r.error) throw new Error("إحصاءات الإرشاد غير متاحة لصلاحيتك");
    return {
      output: {
        statistics: r.data,
        note: "-1 تعني قيمة محجوبة؛ لا تخمّنها ولا تستنتجها من الإجماليات",
      },
    };
  }
  const id = typeof args["studentId"] === "string" ? args["studentId"] : "";
  const st = await db
    .from("students")
    .select("id,full_name,csmart_no,student_no,is_synthetic")
    .eq("id", id)
    .eq("school_id", scope.school)
    .maybeSingle();
  if (st.error || !st.data) throw new Error("الطالب غير موجود أو خارج السياق والصلاحية");
  const e = await db
    .from("enrollments")
    .select("id,section_id,status,sections(name)")
    .eq("student_id", id)
    .eq("school_id", scope.school)
    .eq("year_id", scope.year)
    .eq("status", "active");
  if (e.error) throw new Error("تعذرت قراءة تسكين الطالب");
  if (name === "student_placement")
    return {
      output: {
        student: st.data.full_name,
        placements: e.data,
        count: e.data.length,
      },
    };
  if (name === "student_schedule") {
    if (e.data.length !== 1) throw new Error("لا يوجد تسكين واحد واضح للطالب في العام المحدد");
    const r = await db
      .from("timetable_slots")
      .select(
        "day,periods(name,start_time,end_time),courses(subjects(name)),timetables!inner(year_id,status)",
      )
      .eq("school_id", scope.school)
      .eq("section_id", e.data[0]!.section_id)
      .eq("timetables.year_id", scope.year)
      .eq("timetables.status", "published")
      .eq("timetables.is_active", true)
      .order("day")
      .limit(100);
    if (r.error) throw new Error("تعذر جلب الجدول المنشور المصرح به");
    return { output: { slots: r.data, count: r.data.length, limitedTo: 100 } };
  }
  if (name !== "prepare_placement") throw new Error("الأداة الأكاديمية غير مدعومة");
  const section = typeof args["sectionId"] === "string" ? args["sectionId"] : "";
  const sc = await db
    .from("sections")
    .select("id,name")
    .eq("id", section)
    .eq("school_id", scope.school)
    .eq("year_id", scope.year)
    .maybeSingle();
  if (sc.error || !sc.data) throw new Error("الشعبة خارج المدرسة أو العام المحدد");
  const prepared = await db.rpc("sanad_placement_prepare", {
    _student: id,
    _section: section,
    _school: scope.school,
    _year: scope.year,
  });
  if (prepared.error)
    throw new Error(
      "لم تُنشأ معاينة: تحقق من صلاحية التسكين والعام ومن كون الطالب اصطناعيًا في اختبار معزول",
    );
  const value = prepared.data as { actionId: string };
  const action: SanadPlacementPreview = {
    kind: "placement",
    actionId: value.actionId,
    studentId: id,
    studentName: String(st.data.full_name),
    studentNumber: String(st.data.csmart_no || st.data.student_no || "لا يوجد"),
    schoolName: scope.schoolName,
    sectionName: String(sc.data.name),
    previousSection:
      e.data
        .map((row) => {
          const s = row.sections as unknown as { name?: string } | null;
          return s?.name ?? "غير محدد";
        })
        .join("، ") || "غير مسكن",
    executable: true,
  };
  return {
    output: { preview: action, execution: "awaiting_confirmation" },
    action,
  };
}
