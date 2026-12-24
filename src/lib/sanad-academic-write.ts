import { z } from "zod";

export const SANAD_WRITE_OPERATIONS = [
  "homework_save",
  "exam_save",
  "homework_publish",
  "grade_save",
  "exam_review",
  "exam_approve",
  "exam_publish",
  "attendance_open",
  "attendance_save",
  "attendance_approve",
  "promotion",
  "transfer_create",
  "transfer_accept",
] as const;
export const SANAD_WRITE_LABELS: Record<(typeof SANAD_WRITE_OPERATIONS)[number], string> = {
  homework_save: "حفظ مسودة الواجب",
  exam_save: "حفظ مسودة الاختبار",
  homework_publish: "نشر الواجب أو الاختبار",
  grade_save: "حفظ الدرجة",
  exam_review: "مراجعة نتيجة الاختبار",
  exam_approve: "اعتماد نتيجة الاختبار",
  exam_publish: "نشر نتيجة الاختبار",
  attendance_open: "فتح كشف الحضور",
  attendance_save: "حفظ الحضور والغياب",
  attendance_approve: "اعتماد كشف الحضور",
  promotion: "ترقية طالب واحد",
  transfer_create: "طلب نقل طالب",
  transfer_accept: "قبول نقل الطالب",
};
const id = z.string().uuid();
const rev = z.number().int().nonnegative();
const text = z.string().max(5000);
const draft = z
  .object({
    course_id: id,
    title: z.string().trim().min(1).max(200),
    instructions: text,
    available_from: z.string().datetime({ offset: true }),
    due_at: z.string().datetime({ offset: true }),
    max_score: z.number().positive().max(1000).nullable(),
    audience: z.enum(["all", "selected"]),
    students: z.array(id).max(50),
    submission_types: z.array(z.enum(["text", "file", "link", "paper"])).min(1),
    criteria: z
      .array(
        z.object({
          label: z.string().min(1).max(200),
          max: z.number().positive(),
        }),
      )
      .max(30),
    late_policy: z.enum(["none", "allow", "until"]),
    late_until: z.string().datetime({ offset: true }).nullable(),
    allow_resubmit: z.boolean(),
    max_attempts: z.number().int().min(1).max(10),
  })
  .strict();
const submission = z.object({ submissionId: id, rev });
const schemas = {
  homework_save: z.union([
    z.object({ id: id.nullable(), d: draft }).strict(),
    z
      .object({
        id,
        d: draft.partial().required({ course_id: true }),
        note: z.string().trim().min(3).max(2000),
      })
      .strict(),
  ]),
  exam_save: z
    .object({
      id: id.nullable(),
      d: draft,
      questions: z
        .array(
          z
            .object({
              type: z.enum([
                "single",
                "multiple",
                "truefalse",
                "short",
                "essay",
                "fill",
                "match",
                "numeric",
                "order",
              ]),
              prompt: z.string().trim().min(1).max(5000),
              points: z.number().positive(),
              options: z.array(z.string().max(2000)).max(6),
              correct: z.array(z.number().int().nonnegative()).max(6),
              answer: z.string().max(5000),
            })
            .strict(),
        )
        .min(1)
        .max(35),
      delivery: z.enum(["online", "paper", "bubble"]),
      duration: z.number().int().positive().max(300),
      count: z.number().int().min(1).max(4),
    })
    .strict(),
  homework_publish: z.object({ id }).strict(),
  grade_save: z
    .object({
      submissionId: id,
      rev: rev.nullable(),
      score: z.number().min(0).max(1000).nullable(),
      criteria: z.array(z.number().nonnegative()).max(30),
      feedback: text,
    })
    .strict(),
  exam_review: submission.strict(),
  exam_approve: submission.strict(),
  exam_publish: submission.strict(),
  attendance_open: z
    .object({
      slotId: id,
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reason: z.string().max(2000).nullable(),
    })
    .strict(),
  attendance_save: z
    .object({
      sheetId: id,
      rev,
      reason: z.string().max(2000).nullable(),
      marks: z
        .array(
          z
            .object({
              student_id: id,
              status: z.enum(["present", "absent", "late", "excused"]),
              note: z.string().max(1000).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(50),
    })
    .strict(),
  attendance_approve: z.object({ sheetId: id, rev }).strict(),
  promotion: z.object({ studentId: id, toYearId: id, sectionId: id }).strict(),
  transfer_create: z
    .object({
      studentId: id,
      toSchoolId: id,
      effective: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reason: z.string().trim().min(3).max(2000),
    })
    .strict(),
  transfer_accept: z
    .object({ transferId: id, rev, sectionId: id, note: z.string().max(2000) })
    .strict(),
};
export const SANAD_PAYLOAD_SCHEMAS = {
  ...schemas,
  homework_save: schemas.homework_save.options[0],
  homework_revision: schemas.homework_save.options[1],
};
export function parseSanadAcademicWrite(input: unknown) {
  const v = z
    .object({
      operation: z.enum(SANAD_WRITE_OPERATIONS),
      payload: z.record(z.string(), z.unknown()),
    })
    .strict()
    .parse(input);
  return {
    operation: v.operation,
    payload: schemas[v.operation].parse(v.payload) as Record<string, unknown>,
  };
}
