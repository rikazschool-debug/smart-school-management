import { z } from "zod";
const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const reason = z.string().trim().min(3).max(500);
export const SANAD_SERVICE_LABELS = {
  substitute_assign: "تكليف معلم بديل",
  substitute_cancel: "إلغاء تكليف البديل",
  guidance_referral_save: "حفظ أو إرسال إحالة طلابية",
  guidance_session_save: "تسجيل جلسة إرشادية فردية",
  guidance_session_record: "تسجيل نتيجة الجلسة الإرشادية",
  guidance_follow: "حفظ متابعة الحالة الإرشادية",
} as const;
export const SANAD_SERVICE_SCHEMAS = {
  substitute_assign: z.object({ absenceId: id, slotId: id, teacherId: id, reason }).strict(),
  substitute_cancel: z.object({ substitutionId: id, reason }).strict(),
  guidance_referral_save: z
    .object({
      referralId: id.nullable(),
      rev: z.number().int().nonnegative().nullable(),
      studentId: id,
      status: z.enum(["draft", "sent"]),
      title: z.string().trim().min(3).max(200),
      description: z.string().max(5000),
      category: z.enum([
        "academic",
        "behavioral",
        "social",
        "psychological",
        "health",
        "family",
        "other",
      ]),
      date,
      observedOn: date,
      priorSupport: z.string().max(2000),
    })
    .strict(),
  guidance_session_save: z
    .object({
      caseId: id,
      status: z.enum(["planned", "done"]),
      date,
      startTime: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .nullable(),
      place: z.string().max(200),
      activity: z.string().trim().min(2).max(1000),
      achieved: z.string().max(2000),
      note: z.string().max(4000),
      nextStep: z.string().max(1000),
      goalIndex: z.number().int().nonnegative().nullable(),
    })
    .strict(),
  guidance_session_record: z
    .object({
      sessionId: id,
      d: z
        .object({
          status: z.enum(["done", "missed", "cancelled"]),
          reason: z.string().max(500),
          activity: z.string().max(1000),
          achieved: z.string().max(2000),
          note: z.string().max(4000),
          next_step: z.string().max(1000),
        })
        .strict(),
    })
    .strict(),
  guidance_follow: z
    .object({
      caseId: id,
      rev: z.number().int().nonnegative(),
      goalIndex: z.number().int().nonnegative().nullable(),
      progress: z.enum(["in_progress", "partial", "achieved", "not_achieved"]).nullable(),
      note: z.string().trim().min(3).max(4000),
    })
    .strict(),
};
export type SanadServiceKind = keyof typeof SANAD_SERVICE_SCHEMAS;
export function isSanadServiceKind(kind: string): kind is SanadServiceKind {
  return Object.hasOwn(SANAD_SERVICE_SCHEMAS, kind);
}
export function parseSanadService(kind: SanadServiceKind, value: unknown): Record<string, unknown> {
  return SANAD_SERVICE_SCHEMAS[kind].parse(value);
}

/** A saved case is not by itself proof that its requested session/follow-up was saved. */
export function verifySanadServiceResult(
  result: {
    substitutionId?: string;
    substitutionStatus?: string;
    guidanceId?: string;
    sessionIds?: string[];
    followupId?: string;
  },
  record: unknown,
): boolean {
  if (!record || typeof record !== "object" || Array.isArray(record)) return false;
  const row = record as Record<string, unknown>;
  if (result.substitutionId)
    return row["id"] === result.substitutionId && row["status"] === result.substitutionStatus;
  if (!result.guidanceId) return true;
  if (row["id"] !== result.guidanceId) return false;
  const ids = (items: unknown) =>
    new Set(
      (Array.isArray(items) ? items : []).map((item: unknown) =>
        item && typeof item === "object" ? (item as Record<string, unknown>)["id"] : null,
      ),
    );
  if (
    result.sessionIds &&
    (!result.sessionIds.length || !result.sessionIds.every((id) => ids(row["sessions"]).has(id)))
  )
    return false;
  if (result.followupId && !ids(row["followups"]).has(result.followupId)) return false;
  return true;
}
