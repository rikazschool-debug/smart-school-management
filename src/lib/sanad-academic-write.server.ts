import {
  SANAD_SERVICE_TOOLS,
  readSanadService,
  prepareSanadService,
} from "./sanad-service-write.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { SanadContext } from "./sanad-tools.server";
import type { SanadAcademicPreview } from "./sanad-contract";
import { sanadScope } from "./sanad-scope.server";
import { isConnectionTestBackend } from "./connection-test-policy";
import {
  parseSanadAcademicWrite,
  SANAD_WRITE_LABELS,
  SANAD_WRITE_OPERATIONS,
  SANAD_PAYLOAD_SCHEMAS,
} from "./sanad-academic-write";

const parameters = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: "input", reused: "inline", target: "draft-7" });

export const SANAD_WRITE_TOOLS = [
  ...SANAD_SERVICE_TOOLS,
  {
    name: "academic_records",
    description:
      "اقرأ من السياق الحالي: courses للمقررات، homework لواجبات مقرر id، homework_detail لواجب id مع تسليماته ودرجاته للمعلم فقط، attendance لكشف id، slots للحصص، years للأعوام، schools للمدارس، transfers لطلبات النقل الواردة. لا تستخدم معرفًا لم تره في القراءة.",
    parameters: {
      type: "object",
      properties: {
        category: {
          type: "string",
          enum: [
            "courses",
            "homework",
            "homework_detail",
            "attendance",
            "slots",
            "years",
            "schools",
            "transfers",
          ],
        },
        id: { type: ["string", "null"] },
      },
      required: ["category", "id"],
      additionalProperties: false,
    },
  },
  ...SANAD_WRITE_OPERATIONS.map((operation) => ({
    name: `prepare_${operation}`,
    description: `${SANAD_WRITE_LABELS[operation]}. معاينة فقط لا تنفذ. حدد كل الحقول المطلوبة صراحة، واقرأ الهدف والإصدار من الأدوات. اطلب الناقص ولا تخمّن. سجلات اصطناعية في اختبار معزول فقط؛ تأكيد مستقل من البطاقة.`,
    parameters: parameters(SANAD_PAYLOAD_SCHEMAS[operation]),
  })),
  {
    name: "prepare_homework_revision",
    description:
      "تعديل الواجب المنشور. معاينة فقط؛ مرر معرف الواجب والمقرر والحقول المراد تغييرها فقط وسببًا صريحًا. لا تغيّر قواعد التسليم والدرجات بعد التسليم. التأكيد من بطاقة مستقلة.",
    parameters: parameters(SANAD_PAYLOAD_SCHEMAS.homework_revision),
  },
] as const;

export async function runSanadWrite(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
  ctx: SanadContext,
): Promise<{ output: unknown; action?: SanadAcademicPreview }> {
  const scope = await sanadScope(db, ctx, null, null, true);
  if (SANAD_SERVICE_TOOLS.some((tool) => tool.name === name))
    return name.startsWith("prepare_")
      ? prepareSanadService(db, name, args, scope)
      : readSanadService(db, name, args, scope);
  if (name.startsWith("prepare_")) {
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
      throw new Error("معاينات الكتابة متاحة في بيئة الاختبار فقط");
    const { operation, payload } = parseSanadAcademicWrite(
      name === "prepare_academic_change"
        ? args
        : {
            operation:
              name === "prepare_homework_revision"
                ? "homework_save"
                : name.slice("prepare_".length),
            payload: args,
          },
    );
    const r = await db.rpc("sanad_academic_prepare", {
      _kind: operation,
      _p: payload,
      _school: scope.school,
      _year: scope.year!,
    });
    const v = r.data as {
      actionId?: string;
      status?: string;
      display?: Array<{ label: string; value: string }>;
    } | null;
    if (r.error || !v?.actionId)
      throw new Error(
        "لم تُنشأ معاينة: راجع الصلاحية والبيانات الأصلية والعام، واستخدم سجلات اصطناعية في اختبار معزول فقط",
      );
    const d = payload["d"] as Record<string, unknown> | undefined;
    const fields: Array<{ label: string; value: string }> = [
      { label: "المدرسة", value: scope.schoolName },
      ...(v.display ?? []),
    ];
    const year = await db.from("academic_years").select("name").eq("id", scope.year!).single();
    if (year.data) fields.push({ label: "العام الدراسي", value: year.data.name });
    for (const [key, label] of [
      ["title", "العنوان"],
      ["instructions", "التعليمات"],
      ["available_from", "وقت الإتاحة"],
      ["due_at", "موعد التسليم"],
      ["max_score", "الدرجة القصوى"],
    ] as const) {
      if (d?.[key] != null) fields.push({ label, value: String(d[key]) });
    }
    const courseId = d?.["course_id"];
    if (typeof courseId === "string") {
      const c = await db
        .from("courses")
        .select("subjects(name),sections(name)")
        .eq("id", courseId)
        .maybeSingle();
      const row = c.data as unknown as {
        subjects?: { name: string };
        sections?: { name: string };
      } | null;
      if (row?.subjects) fields.push({ label: "المقرر", value: row.subjects.name });
      if (row?.sections) fields.push({ label: "الشعبة", value: row.sections.name });
      fields.push({
        label: "المستهدفون",
        value: d?.["audience"] === "all" ? "طلاب الشعبة المصرح بها" : "الطلاب المحددون فقط",
      });
      if (
        Array.isArray(d?.["students"]) &&
        !v.display?.some((field) => field.label === "طالب مستهدف")
      )
        for (const studentId of d["students"] as string[]) {
          const st = await db
            .from("students")
            .select("full_name")
            .eq("id", studentId)
            .maybeSingle();
          if (!st.data) throw new Error("تعذر عرض الطالب المستهدف؛ لم يُنفذ التغيير");
          fields.push({ label: "طالب مستهدف", value: st.data.full_name });
        }
    }
    if (typeof payload["id"] === "string") {
      const hw = await db
        .from("homework")
        .select("title,status")
        .eq("id", payload["id"])
        .maybeSingle();
      if (!hw.data) throw new Error("تعذر عرض الواجب في المعاينة؛ لم يُنفذ التغيير");
      fields.push({ label: "الواجب أو الاختبار الحالي", value: hw.data.title });
    }
    if (typeof payload["sheetId"] === "string") {
      const sheet = await db.rpc("la_get", { _id: payload["sheetId"] });
      const row = sheet.data as { section?: string; date?: string } | null;
      if (sheet.error || !row) throw new Error("تعذر عرض كشف الحضور؛ لم يُنفذ التغيير");
      fields.push({
        label: "كشف الحضور",
        value: `${row.section ?? ""} · ${row.date ?? ""}`,
      });
    }
    if (typeof payload["transferId"] === "string") {
      const transfer = await db.rpc("ad_transfer_get", {
        _id: payload["transferId"],
      });
      const row = (
        transfer.data as {
          transfer?: {
            student_name?: string;
            from_school_name?: string;
            to_school_name?: string;
          };
        } | null
      )?.transfer;
      if (transfer.error || !row) throw new Error("تعذر عرض هوية طلب النقل؛ لم يُنفذ التغيير");
      fields.push(
        { label: "الطالب", value: row.student_name ?? "غير متاح" },
        {
          label: "النقل",
          value: `${row.from_school_name ?? ""} ← ${row.to_school_name ?? ""}`,
        },
      );
    }
    if (Array.isArray(payload["questions"]))
      for (const [i, value] of payload["questions"].entries()) {
        const q = value as Record<string, unknown>;
        fields.push({
          label: `السؤال ${i + 1}`,
          value: `${String(q["prompt"] ?? "")} · الدرجة ${String(q["points"] ?? "")} · الخيارات ${JSON.stringify(q["options"] ?? [])} · الإجابة ${JSON.stringify(q["correct"] ?? q["answer"] ?? "")}`,
        });
      }
    for (const [key, label] of [
      ["score", "الدرجة"],
      ["feedback", "الملاحظة"],
      ["note", "سبب التعديل"],
      ["reason", "السبب"],
      ["date", "التاريخ"],
      ["effective", "تاريخ النقل"],
    ] as const) {
      if (payload[key] != null) fields.push({ label, value: String(payload[key]) });
    }
    for (const [key, table, column, label] of [
      ["studentId", "students", "full_name", "الطالب"],
      ["sectionId", "sections", "name", "الشعبة المستهدفة"],
      ["toYearId", "academic_years", "name", "العام المستهدف"],
      ["toSchoolId", "schools", "name", "المدرسة المستقبلة"],
    ] as const) {
      if (typeof payload[key] === "string") {
        const row = await db.from(table).select(column).eq("id", payload[key]).maybeSingle();
        const value = row.data as unknown as Record<string, unknown> | null;
        if (value?.[column]) fields.push({ label, value: String(value[column]) });
      }
    }
    if (typeof payload["submissionId"] === "string") {
      const sub = await db
        .from("homework_submissions")
        .select("students(full_name),homework(title)")
        .eq("id", payload["submissionId"])
        .maybeSingle();
      const row = sub.data as unknown as {
        students?: { full_name: string };
        homework?: { title: string };
      } | null;
      if (row?.students) fields.push({ label: "الطالب", value: row.students.full_name });
      if (row?.homework) fields.push({ label: "الواجب أو الاختبار", value: row.homework.title });
    }
    if (Array.isArray(payload["marks"]) && !v.display?.length) {
      for (const mark of payload["marks"] as Array<{
        student_id: string;
        status: string;
      }>) {
        const st = await db
          .from("students")
          .select("full_name")
          .eq("id", mark.student_id)
          .maybeSingle();
        if (!st.data) throw new Error("تعذر عرض هوية الطالب في المعاينة؛ لم يُنفذ التغيير");
        fields.push({
          label: st.data.full_name,
          value:
            (
              {
                present: "حاضر",
                absent: "غائب",
                late: "متأخر",
                excused: "بعذر",
              } as Record<string, string>
            )[mark.status] ?? mark.status,
        });
      }
    }
    const action: SanadAcademicPreview = {
      kind: "academic",
      actionId: v.actionId,
      operation,
      title:
        operation === "homework_save" && payload["note"]
          ? "تعديل الواجب المنشور"
          : SANAD_WRITE_LABELS[operation],
      fields: fields.filter(
        (field, i) =>
          fields.findIndex(
            (other) => other.label === field.label && other.value === field.value,
          ) === i,
      ),
      executable: true,
    };
    return {
      output: { preview: action, execution: "awaiting_confirmation" },
      action,
    };
  }
  const category = String(args["category"] ?? "");
  const id = typeof args["id"] === "string" ? args["id"] : "";
  let r;
  if (category === "courses")
    r = await db
      .from("courses")
      .select("id,subjects(name),sections(name)")
      .eq("school_id", scope.school)
      .eq("year_id", scope.year!)
      .limit(50);
  else if (category === "homework")
    r = await db
      .from("homework")
      .select("id,title,kind,status,course_id,due_at,max_score")
      .eq("school_id", scope.school)
      .eq("year_id", scope.year!)
      .eq("course_id", id)
      .limit(50);
  else if (category === "homework_detail") {
    const h = await db
      .from("homework")
      .select(
        "id,course_id,school_id,year_id,title,instructions,status,available_from,due_at,max_score,criteria,submission_types,late_policy,late_until,allow_resubmit,max_attempts,audience,selected_students,version",
      )
      .eq("id", id)
      .eq("school_id", scope.school)
      .eq("year_id", scope.year!)
      .maybeSingle();
    if (!h.data) throw new Error("الواجب خارج النطاق أو الصلاحية");
    const teacher = await db.rpc("is_course_teacher", {
      _course: h.data.course_id,
    });
    if (teacher.error || teacher.data !== true)
      throw new Error("تفاصيل التصحيح متاحة لمعلم المقرر المخول فقط");
    const details = await db.rpc("exam_get", { _hw: id });
    const roster = await db.rpc("course_roster", { _course: h.data.course_id });
    const subs = await db
      .from("homework_submissions")
      .select(
        "id,student_id,status,attempt_count,students(full_name),homework_grades(score,rev,exam_reviewed_at,exam_approved_at,published_at)",
      )
      .eq("homework_id", id)
      .limit(50);
    if (subs.error) throw new Error("تعذر قراءة التسليمات");
    return {
      output: {
        homework: h.data,
        exam: details.error ? null : details.data,
        submissions: subs.data.map((sub) => ({
          ...sub,
          studentName:
            (
              roster.data as Array<{
                student_id: string;
                full_name: string;
              }> | null
            )?.find((st) => st.student_id === sub.student_id)?.full_name ?? null,
        })),
        count: subs.data.length,
      },
    };
  } else if (category === "attendance") {
    const sheet = await db
      .from("lesson_attendance")
      .select("id,school_id,date,course_id,courses(year_id)")
      .eq("id", id)
      .eq("school_id", scope.school)
      .maybeSingle();
    const c = sheet.data?.courses as unknown as { year_id: string } | null;
    if (!sheet.data || c?.year_id !== scope.year) throw new Error("كشف الحضور خارج النطاق");
    r = await db.rpc("la_get", { _id: id });
  } else if (category === "slots")
    r = await db
      .from("timetable_slots")
      .select(
        "id,school_id,day,section_id,courses(subjects(name)),timetables!inner(year_id,status,is_active)",
      )
      .eq("school_id", scope.school)
      .eq("timetables.year_id", scope.year!)
      .eq("timetables.status", "published")
      .eq("timetables.is_active", true)
      .limit(50);
  else if (category === "years")
    r = await db
      .from("academic_years")
      .select("id,name,status,available")
      .eq("school_id", scope.school)
      .eq("available", true)
      .limit(20);
  else if (category === "schools")
    r = await db
      .from("schools")
      .select("id,name")
      .eq("org_id", scope.org)
      .eq("is_active", true)
      .eq("kind", "school")
      .limit(30);
  else if (category === "transfers") {
    const list = await db.rpc("ad_transfer_list", {
      _org: scope.org,
      _direction: "incoming",
      _status: null,
      _q: null,
      _limit: 200,
      _offset: 0,
    });
    if (list.error) throw new Error("تعذرت قراءة طلبات النقل المصرح بها");
    const data = list.data as {
      rows: Array<Record<string, unknown>>;
      total: number;
    };
    const rows = data.rows.filter(
      (row) =>
        row["to_school_id"] === scope.school &&
        (!row["to_year_id"] || row["to_year_id"] === scope.year),
    );
    return { output: { records: rows, count: rows.length, limitedTo: 200 } };
  } else throw new Error("نوع القراءة غير مدعوم");
  if (r.error) throw new Error("تعذرت قراءة السجلات المصرح بها");
  return {
    output: {
      records: r.data,
      count: Array.isArray(r.data) ? r.data.length : 1,
    },
  };
}
