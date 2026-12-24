import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { SanadAcademicPreview } from "./sanad-contract";
import { isConnectionTestBackend } from "./connection-test-policy";
import {
  SANAD_SERVICE_SCHEMAS,
  SANAD_SERVICE_LABELS,
  isSanadServiceKind,
  parseSanadService,
} from "./sanad-service-write";
import type { sanadScope } from "./sanad-scope.server";
type Scope = Awaited<ReturnType<typeof sanadScope>>;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const reads = {
  substitute_needs: z.object({ date }).strict(),
  substitute_available: z
    .object({ slotId: z.string().uuid(), date, query: z.string().max(100) })
    .strict(),
  guidance_record: z.object({ id: z.string().uuid() }).strict(),
};
export const SANAD_SERVICE_TOOLS = [
  ...Object.entries(reads).map(([name, schema]) => ({
    name,
    description:
      name === "substitute_needs"
        ? "اعرض الغياب والحصص المحتاجة بديلًا والتكليفات القائمة من الجدول المنشور الساري في التاريخ والعام الحاليين"
        : name === "substitute_available"
          ? "ابحث عن البدلاء المتاحين فقط؛ ركاز يتحقق من تعارض الحصص والغياب والتكليفات والأحمال. المعلم الغائب لا يكون بديلًا"
          : "اقرأ هوية الإحالة أو الحالة أو الجلسة المصرح بها وإصدار الحالة وأهدافها ومواعيدها؛ يقبل رقم السجل أو الجلسة ويحل هوية الجلسة من أجندة الموجّه فقط. لا تُرجع الملاحظات أو الخطط السرية",
    parameters: z.toJSONSchema(schema, {
      io: "input",
      reused: "inline",
      target: "draft-7",
    }),
  })),
  ...Object.entries(SANAD_SERVICE_SCHEMAS).map(([kind, schema]) => ({
    name: `prepare_${kind}`,
    description: `${SANAD_SERVICE_LABELS[kind as keyof typeof SANAD_SERVICE_LABELS]}. معاينة فقط في اختبار معزول، استخدم المعرفات من القراءة واطلب المعلومات الناقصة. لا تخمن الملاحظات أو التقدم أو خطط الحالات؛ لا ينفذ إلا بتأكيد مستقل من البطاقة`,
    parameters: z.toJSONSchema(schema, {
      io: "input",
      reused: "inline",
      target: "draft-7",
    }),
  })),
];
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
async function rpc(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const r = await db.rpc(name, args);
  if (r.error)
    throw new Error(
      r.error.code === "42501" || r.error.message.includes("غير مصرح")
        ? "لا تملك صلاحية هذه العملية في ركاز؛ لم يُنفذ أي تغيير"
        : "تعذرت قراءة السجل أو رفضت إجراءات ركاز البيانات؛ لم يُنفذ تغيير",
    );
  return r.data;
}
async function guidanceDetail(db: SupabaseClient, id: string, scope: Scope) {
  const detail = await db.rpc("edu_detail", { _id: id });
  if (!detail.error) return object(detail.data);
  if (detail.error.code !== "42501") throw new Error("تعذرت قراءة السجل الإرشادي؛ لم يُنفذ تغيير");
  // An appointment ID is not a case ID. Resolve it only through the native counselor agenda,
  // never through a privileged table read or an unscoped session lookup.
  const me = object(await rpc(db, "edu_guidance_me", { _school: scope.school }));
  if (me["counselor"] !== true || !scope.start || !scope.end)
    throw new Error("لا تملك صلاحية هذه العملية في ركاز؛ لم يُنفذ أي تغيير");
  for (let from = scope.start; from <= scope.end;) {
    const end = new Date(Date.parse(from + "T12:00:00Z") + 62 * 86400000)
      .toISOString()
      .slice(0, 10);
    const to = end < scope.end ? end : scope.end;
    const agenda = object(
      await rpc(db, "edu_guidance_agenda", {
        _school: scope.school,
        _from: from,
        _to: to,
      }),
    );
    const session = (Array.isArray(agenda["rows"]) ? agenda["rows"] : [])
      .map(object)
      .find((row) => row["id"] === id);
    if (session && typeof session["record_id"] === "string")
      return object(await rpc(db, "edu_detail", { _id: session["record_id"] }));
    from = new Date(Date.parse(to + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
  }
  throw new Error("السجل أو الجلسة خارج النطاق أو صلاحيتك");
}
async function timetable(db: SupabaseClient, scope: Scope, day: string) {
  if (!scope.start || !scope.end || day < scope.start || day > scope.end)
    throw new Error("التاريخ خارج العام الدراسي المحدد");
  const id = await rpc(db, "current_timetable", {
    _school: scope.school,
    _date: day,
  });
  const r = await db
    .from("timetables")
    .select("id")
    .eq("id", id)
    .eq("school_id", scope.school)
    .eq("year_id", scope.year!)
    .eq("status", "published")
    .eq("is_active", true)
    .maybeSingle();
  if (r.error || !r.data)
    throw new Error("لا يوجد جدول منشور سارٍ في المدرسة والعام والتاريخ المحددين");
  return r.data.id as string;
}
export async function readSanadService(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
  scope: Scope,
): Promise<{ output: unknown }> {
  if (name === "guidance_record") {
    const input = reads.guidance_record.parse(args);
    const r = await guidanceDetail(db, input.id, scope);
    if (
      r["school_id"] !== scope.school ||
      typeof r["record_date"] !== "string" ||
      !scope.start ||
      !scope.end ||
      r["record_date"] < scope.start ||
      r["record_date"] > scope.end
    )
      throw new Error("السجل خارج المدرسة أو العام المحدد");
    if (!["case", "referral"].includes(String(r["kind"]))) throw new Error("نوع السجل غير مدعوم");
    if (r["kind"] === "case") {
      const me = object(await rpc(db, "edu_guidance_me", { _school: scope.school }));
      if (me["counselor"] !== true) throw new Error("الحالات والجلسات متاحة للموجّه المخول فقط");
    }
    return {
      output: {
        record: {
          id: r["id"],
          kind: r["kind"],
          ref_no: r["ref_no"],
          person: r["person"],
          studentId: r["student_id"],
          title: r["title"],
          status: r["status"],
          rev: r["rev"],
          goals: r["goals"],
          sessions: (Array.isArray(r["sessions"]) ? r["sessions"] : [])
            .filter((item: unknown) => {
              const day = object(item)["session_date"];
              return (
                typeof day === "string" &&
                !!scope.start &&
                !!scope.end &&
                day >= scope.start &&
                day <= scope.end
              );
            })
            .map((item: unknown) => {
              const s = object(item);
              return {
                id: s["id"],
                date: s["session_date"],
                status: s["status"],
                activity: s["activity"],
              };
            }),
        },
        count: 1,
      },
    };
  }
  const input =
    name === "substitute_needs"
      ? reads.substitute_needs.parse(args)
      : reads.substitute_available.parse(args);
  const tt = await timetable(db, scope, input.date);
  if (name === "substitute_available" && "slotId" in input) {
    const s = await db
      .from("timetable_slots")
      .select("id")
      .eq("id", input.slotId)
      .eq("school_id", scope.school)
      .eq("timetable_id", tt)
      .eq("day", new Date(input.date + "T12:00:00Z").getUTCDay())
      .maybeSingle();
    if (s.error || !s.data) throw new Error("الحصة خارج الجدول المنشور المحدد أو صلاحيتك");
    const available = await rpc(db, "available_substitutes", {
      _slot: input.slotId,
      _date: input.date,
    });
    const all = Array.isArray(available) ? available : [];
    const rows = all.filter((item: unknown) =>
      String(object(item)["full_name"] ?? "").includes("query" in input ? String(input.query) : ""),
    );
    return {
      output: {
        teachers: rows,
        count: rows.length,
        checkedBy: "available_substitutes",
      },
    };
  }
  const absences = await db
    .from("teacher_absences")
    .select("id,teacher_id,teachers(full_name)")
    .eq("school_id", scope.school)
    .eq("date", input.date)
    .limit(100);
  if (absences.error) throw new Error("لا يمكن قراءة الغياب ضمن صلاحيتك");
  const slots = await db
    .from("timetable_slots")
    .select("id")
    .eq("school_id", scope.school)
    .eq("timetable_id", tt);
  if (slots.error) throw new Error("تعذر التحقق من حصص الجدول");
  const ids = new Set((slots.data ?? []).map((s) => s.id));
  const rows: Array<Record<string, unknown>> = [];
  for (const a of absences.data ?? []) {
    const affected = await rpc(db, "affected_slots", { _absence: a.id });
    for (const item of Array.isArray(affected) ? affected : []) {
      const s = object(item);
      if (ids.has(s["slot_id"])) rows.push({ ...s, absenceId: a.id, absentTeacher: a.teachers });
    }
  }
  return {
    output: {
      slots: rows,
      needsSubstitute: rows.filter((s) => !s["substitution_id"]).length,
      count: rows.length,
      absenceLimit: 100,
    },
  };
}
export async function prepareSanadService(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
  scope: Scope,
): Promise<{ output: unknown; action: SanadAcademicPreview }> {
  if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
    throw new Error("الكتابة متاحة في بيئة الاختبار فقط");
  const kind = name.slice("prepare_".length);
  if (!isSanadServiceKind(kind)) throw new Error("العملية غير مدعومة");
  const payload = parseSanadService(kind, args);
  const r = object(
    await rpc(db, "sanad_academic_prepare", {
      _kind: kind,
      _p: payload,
      _school: scope.school,
      _year: scope.year!,
    }),
  );
  if (typeof r["actionId"] !== "string") {
    const code = String(r["code"] ?? "");
    throw new Error(
      /[\u0600-\u06ff]/.test(code)
        ? code
        : "رفضت ركاز المعاينة: راجع الصلاحية والسجلات الاصطناعية والنطاق والإصدار؛ لم يُنفذ تغيير",
    );
  }
  const fields = [{ label: "المدرسة", value: scope.schoolName }];
  const year = await db.from("academic_years").select("name").eq("id", scope.year!).maybeSingle();
  if (!year.data) throw new Error("تعذر عرض العام؛ لم يُنفذ تغيير");
  fields.push({ label: "العام الدراسي", value: year.data.name });
  const display = Array.isArray(r["display"]) ? r["display"] : [];
  if (!display.length) throw new Error("تعذر عرض هوية العملية؛ لم يُنفذ تغيير");
  for (const item of display) {
    const field = object(item);
    if (typeof field["label"] === "string" && typeof field["value"] === "string")
      fields.push({ label: field["label"], value: field["value"] });
  }
  const labels: Record<string, string> = {
    reason: "السبب",
    status: "الحالة",
    title: "العنوان",
    description: "الملاحظات الواقعية",
    category: "التصنيف",
    date: "التاريخ",
    observedOn: "تاريخ الملاحظة",
    priorSupport: "الدعم السابق",
    startTime: "وقت الجلسة",
    place: "المكان",
    activity: "هدف الجلسة والنشاط",
    achieved: "المنجز",
    note: "الملاحظة",
    nextStep: "الخطوة التالية",
    goalIndex: "رقم الهدف (يبدأ من 0)",
    progress: "مستوى التقدم",
    rev: "الإصدار",
    next_step: "الخطوة التالية",
  };
  const values = { ...payload, ...object(payload["d"]) };
  const words: Record<string, string> = {
    planned: "موعد مجدول",
    done: "منفذة",
    missed: "لم يحضر",
    cancelled: "ملغاة",
    draft: "مسودة",
    sent: "مرسلة",
    in_progress: "قيد التنفيذ",
    partial: "تحقق جزئي",
    achieved: "تحقق",
    not_achieved: "لم يتحقق",
    academic: "أكاديمي",
    behavioral: "سلوكي",
    social: "اجتماعي",
    psychological: "نفسي",
    health: "صحي",
    family: "أسري",
    other: "أخرى",
  };
  for (const [key, label] of Object.entries(labels))
    if (values[key] != null && values[key] !== "") {
      const raw = String(values[key]);
      fields.push({
        label,
        value: ["status", "progress", "category"].includes(key) ? (words[raw] ?? raw) : raw,
      });
    }
  const shown = fields
    .map((field) => ({
      ...field,
      value: field.value.replace(/(\d{2}:\d{2}):00/g, "$1"),
    }))
    .filter(
      (field, i, all) =>
        all.findIndex((x) => x.label === field.label && x.value === field.value) === i,
    );
  const action: SanadAcademicPreview = {
    kind: "academic",
    actionId: r["actionId"],
    operation: kind,
    title: SANAD_SERVICE_LABELS[kind],
    fields: shown,
    executable: true,
  };
  return {
    output: { preview: action, execution: "awaiting_confirmation" },
    action,
  };
}
