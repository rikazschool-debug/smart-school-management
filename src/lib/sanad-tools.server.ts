import { sanadScope } from "./sanad-scope.server";
import { runSanadAcademic, SANAD_ACADEMIC_TOOLS } from "./sanad-academic.server";
import { runSanadWrite, SANAD_WRITE_TOOLS } from "./sanad-academic-write.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { distributeCollection } from "./student-finance/allocation";
import {
  channelSelection,
  collectionNeedsEvidence,
  type CollectionChannel,
} from "./student-finance/channel-policy";
import {
  SANAD_METHODS,
  SANAD_METHOD_LABELS,
  type SanadCollectionPreview,
  type SanadActionPreview,
  type SanadToolView,
} from "./sanad-contract";
import { KIND_LABEL, TERM_LABEL } from "./student-finance/labels";

export type SanadContext = {
  orgId?: string;
  userId: string;
  schoolId: string | null;
  yearId: string | null;
  roleLabel: string;
};
export type SanadToolResult = {
  output: unknown;
  view: SanadToolView;
  action?: SanadActionPreview;
};
type Args = Record<string, unknown>;
type Student = {
  id: string;
  full_name: string;
  student_no: string | null;
  csmart_no: string | null;
  school_id: string;
  is_synthetic: boolean;
};
type Fee = {
  id: string;
  fee_kind: string;
  label: string;
  amount: number;
  paid: number;
  discount: number;
  remaining: number;
  carried: boolean;
};
type Obligation = {
  id: string;
  kind: string;
  term: number;
  status: string;
  amount: number;
  original?: number;
  year_id: string;
  balance?: {
    remaining?: number;
    recorded?: number;
    discount?: number;
    gross?: number;
  };
};
type Account = {
  student?: Record<string, unknown>;
  caps?: { collect?: boolean };
  summary?: Record<string, unknown>;
  obligations?: Obligation[];
  previous?: Array<{ year?: string; obligation?: Obligation }>;
  year_key?: string;
};

const titles: Record<string, string> = {
  find_students: "البحث عن الطلاب",
  student_account: "قراءة حساب الطالب",
  family_accounts: "قراءة حسابات الأبناء",
  student_attendance: "قراءة الحضور والغياب",
  student_homework: "قراءة الواجبات",
  school_finance_summary: "قراءة ملخص الرسوم",
  prepare_collection: "تجهيز معاينة السداد",
  school_sections: "قراءة الشعب",
  student_placement: "قراءة تسكين الطالب",
  student_schedule: "قراءة الجدول المنشور",
  guidance_summary: "قراءة إحصاءات الإرشاد",
  prepare_placement: "تجهيز معاينة التسكين",
  academic_records: "قراءة السجلات الأكاديمية",
  prepare_academic_change: "تجهيز معاينة التغيير الأكاديمي",
};
const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const str = (value: unknown) => (typeof value === "string" ? value : "");
const money = (value: unknown) =>
  Number.isFinite(Number(value)) ? Number(Number(value).toFixed(2)) : 0;
const required = (args: Args, key: string) => {
  const value = str(args[key]).trim();
  if (!value) throw new Error(`الحقل ${key} مطلوب`);
  return value;
};
async function rpc<T>(db: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name as never, args as never);
  if (error) {
    console.error("[sanad]", {
      stage: "rpc",
      procedure: name,
      code: error.code,
    });
    throw new Error(error.message);
  }
  return data as T;
}
async function audit(
  db: SupabaseClient,
  school: string | null,
  tool: string,
  target: string | null,
  result: string,
  count = 0,
) {
  await rpc(db, "sanad_log", {
    _school: school,
    _tool: tool,
    _target: target,
    _result: result,
    _count: count,
  });
}
async function student(db: SupabaseClient, id: string, ctx: SanadContext) {
  const { data, error } = await db
    .from("students")
    .select("id,full_name,student_no,csmart_no,school_id,is_synthetic")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("الطالب غير موجود أو خارج نطاق صلاحيتك");
  const row = data as Student;
  await sanadScope(db, ctx, row.school_id);
  return row;
}
async function account(db: SupabaseClient, studentId: string, yearId: string | null) {
  return obj(await rpc(db, "sf_get", { _student: studentId, _year: yearId })) as Account;
}
function feeLabel(row: Obligation) {
  return `${KIND_LABEL[row.kind] ?? row.kind} — ${TERM_LABEL(row.term)}`;
}
function openObligations(value: Account): Fee[] {
  const current = (Array.isArray(value.obligations) ? value.obligations : []).map((row) => ({
    row,
    carried: false,
    year: value.year_key,
  }));
  const previous = (Array.isArray(value.previous) ? value.previous : [])
    .filter((item) => item.obligation)
    .map((item) => ({ row: item.obligation!, carried: true, year: item.year }));
  return [...previous, ...current]
    .filter((item) => item.row.status === "pending" && money(item.row.balance?.remaining) > 0)
    .map((item) => ({
      id: item.row.id,
      fee_kind: item.row.kind,
      label: `${feeLabel(item.row)}${item.carried && item.year ? ` — المرحّل من ${item.year}` : ""}`,
      amount: money(item.row.amount),
      paid: money(item.row.balance?.recorded),
      discount: money(item.row.balance?.discount),
      remaining: money(item.row.balance?.remaining),
      carried: item.carried,
    }));
}
function publicStudent(row: Student) {
  return {
    id: row.id,
    name: row.full_name,
    number: row.csmart_no || row.student_no || "لا يوجد",
    schoolId: row.school_id,
  };
}
function accountFacts(value: Account) {
  return {
    student: value.student,
    summary: value.summary,
    yearKey: value.year_key,
    canCollect: value.caps?.collect === true,
    openFees: openObligations(value).map((f) => ({
      label: f.label,
      kind: f.fee_kind,
      amount: f.amount,
      discount: f.discount,
      paid: f.paid,
      remaining: f.remaining,
      carried: f.carried,
    })),
  };
}
async function findStudents(db: SupabaseClient, args: Args, ctx: SanadContext) {
  const query = required(args, "query").slice(0, 120);
  const escaped = query.replace(/[\\%,()"]/g, " ").trim();
  if (!escaped) throw new Error("اكتب اسم الطالب أو رقمه");
  const schoolId = str(args["schoolId"]) || ctx.schoolId;
  if (schoolId) await sanadScope(db, ctx, schoolId);
  const columns = "id,full_name,student_no,csmart_no,school_id,is_synthetic,schools!inner(org_id)";
  let exact = db
    .from("students")
    .select(columns)
    .or(`student_no.eq.${escaped},csmart_no.eq.${escaped}`)
    .limit(8);
  if (schoolId) exact = exact.eq("school_id", schoolId);
  if (ctx.orgId) exact = exact.eq("schools.org_id", ctx.orgId);
  const exactResult = await exact;
  if (exactResult.error) throw new Error(exactResult.error.message);
  let rows = (exactResult.data ?? []) as Student[];
  const exactNumber = rows.length > 0;
  if (!exactNumber) {
    let byName = db
      .from("students")
      .select(columns)
      .ilike("full_name", `%${escaped}%`)
      .order("full_name")
      .limit(8);
    if (schoolId) byName = byName.eq("school_id", schoolId);
    if (ctx.orgId) byName = byName.eq("schools.org_id", ctx.orgId);
    const nameResult = await byName;
    if (nameResult.error) throw new Error(nameResult.error.message);
    rows = (nameResult.data ?? []) as Student[];
  }
  await audit(db, schoolId || null, "find_students", null, "completed", rows.length);
  return {
    students: rows.map(publicStudent),
    count: rows.length,
    exactNumber,
    limitedTo: 8,
    note: "العدد هو عدد النتائج المعروضة وليس إجمالي طلاب المدرسة",
  };
}
async function studentAccount(db: SupabaseClient, args: Args, ctx: SanadContext) {
  const id = required(args, "studentId");
  const row = await student(db, id, ctx);
  const value = await account(db, id, ctx.yearId);
  await audit(
    db,
    row.school_id,
    "student_account",
    id,
    "completed",
    value.obligations?.length ?? 0,
  );
  return { ...accountFacts(value), student: publicStudent(row) };
}
async function familyAccounts(db: SupabaseClient, ctx: SanadContext) {
  if (ctx.schoolId) await sanadScope(db, ctx);
  const data = obj(await rpc(db, "sf_family", ctx.yearId ? { _year: ctx.yearId } : {}));
  let children = (Array.isArray(data["children"]) ? data["children"].map(obj) : []).filter(
    (child) => !ctx.schoolId || obj(child["student"])["school_id"] === ctx.schoolId,
  );
  if (ctx.orgId && children.length) {
    const schools = await db.from("schools").select("id").eq("org_id", ctx.orgId);
    if (schools.error) throw new Error("تعذر تحديد مدارس المجموعة");
    const allowed = new Set((schools.data ?? []).map((row) => row.id));
    children = children.filter((child) => allowed.has(str(obj(child["student"])["school_id"])));
  }
  const result = children.map((child) => {
    const value = child as Account;
    const childStudent = obj(value.student);
    return {
      student: {
        id: str(childStudent["id"]),
        name: str(childStudent["full_name"]) || str(childStudent["name"]),
        number: str(childStudent["csmart_no"]) || str(childStudent["student_no"]),
        schoolId: str(childStudent["school_id"]),
      },
      yearKey: value.year_key,
      summary: value.summary,
      openFees: openObligations(value).map((f) => ({
        label: f.label,
        kind: f.fee_kind,
        remaining: f.remaining,
        carried: f.carried,
      })),
    };
  });
  const first = obj(children[0]?.["student"]);
  await audit(
    db,
    str(first["school_id"]) || null,
    "family_accounts",
    str(first["id"]) || null,
    "completed",
    result.length,
  );
  return { children: result, count: result.length };
}
async function attendance(db: SupabaseClient, args: Args, ctx: SanadContext) {
  const studentId = str(args["studentId"]);
  const schoolId = studentId
    ? (await student(db, studentId, ctx)).school_id
    : str(args["schoolId"]) || ctx.schoolId;
  if (!schoolId && !studentId) throw new Error("حدد الطالب أو المدرسة");
  const scope = await sanadScope(db, ctx, schoolId, null, true);
  let q = db
    .from("attendance_days")
    .select("student_id,date,status,late_minutes")
    .gte("date", scope.start)
    .lte("date", scope.end)
    .order("date", { ascending: false })
    .limit(20);
  if (studentId) q = q.eq("student_id", studentId);
  else if (schoolId) q = q.eq("school_id", schoolId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  await audit(
    db,
    schoolId || null,
    "student_attendance",
    studentId || null,
    "completed",
    data?.length ?? 0,
  );
  return { days: data ?? [], count: data?.length ?? 0 };
}
async function homework(db: SupabaseClient, args: Args, ctx: SanadContext) {
  const studentId = str(args["studentId"]);
  const schoolId = studentId
    ? (await student(db, studentId, ctx)).school_id
    : str(args["schoolId"]) || ctx.schoolId;
  if (!schoolId) throw new Error("حدد المدرسة أولًا");
  const scope = await sanadScope(db, ctx, schoolId, null, true);
  let q = db
    .from("homework")
    .select("id,title,due_at,status,created_at,homework_targets!inner(student_id,removed_at)")
    .eq("school_id", schoolId)
    .eq("year_id", scope.year)
    .order("created_at", { ascending: false })
    .limit(15);
  if (studentId)
    q = q.eq("homework_targets.student_id", studentId).is("homework_targets.removed_at", null);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  await audit(db, schoolId, "student_homework", studentId || null, "completed", data?.length ?? 0);
  return {
    homework: data ?? [],
    count: data?.length ?? 0,
    note: "هذه الواجبات المستهدفة المصرح بها في العام المحدد، وليست إثباتًا على التسليم أو الدرجة.",
  };
}
async function financeSummary(db: SupabaseClient, args: Args, ctx: SanadContext) {
  const schoolId = str(args["schoolId"]) || ctx.schoolId;
  const yearId = str(args["yearId"]) || ctx.yearId;
  if (!schoolId || !yearId) throw new Error("يلزم تحديد المدرسة والعام الدراسي");
  const scope = await sanadScope(db, ctx, schoolId, yearId, true);
  const data = await rpc(db, "sf_dashboard", {
    _school: schoolId,
    _year: yearId,
  });
  await audit(db, schoolId, "school_finance_summary", null, "completed", 1);
  return {
    ...obj(data),
    schoolName: scope.schoolName,
    yearName: scope.yearName,
  };
}
async function prepareCollection(
  db: SupabaseClient,
  args: Args,
  ctx: SanadContext,
): Promise<{ output: unknown; action: SanadCollectionPreview | null }> {
  const studentId = required(args, "studentId");
  const row = await student(db, studentId, ctx);
  const value = await account(db, studentId, ctx.yearId);
  const amount = Number(args["amount"]);
  if (amount <= 0 || !Number.isFinite(amount) || Math.round(amount * 100) !== amount * 100)
    throw new Error("أدخل مبلغًا صحيحًا أكبر من صفر وحتى منزلتين عشريتين");
  if (value.caps?.collect !== true) throw new Error("لا تملك صلاحية تسجيل السداد لهذا الطالب");
  const fees = openObligations(value);
  const distribution = distributeCollection(
    String(amount),
    fees.map((fee) => ({
      id: fee.id,
      kind: fee.fee_kind,
      remaining: fee.remaining,
      carried: fee.carried,
    })),
    false,
  );
  if (!distribution.canConfirm || distribution.excess !== "0.00")
    throw new Error("المبلغ أكبر من الرسوم المتاحة أو لا توجد رسوم مستحقة؛ لم تُنشأ معاينة");
  const allocatedRows = distribution.rows.filter((row) => row.allocated !== "0.00");
  const requestedMethod = required(args, "method");
  if (!(SANAD_METHODS as readonly string[]).includes(requestedMethod))
    throw new Error("طريقة السداد غير مدعومة");
  const channels = obj(await rpc(db, "sf_my_channels", { _school: row.school_id })) as unknown as {
    enforced: boolean;
    configured?: boolean;
    outlets: CollectionChannel[];
  };
  const selected = channelSelection(
    channels,
    false,
    false,
    str(args["outletId"]),
    str(args["methodId"]),
  );
  if (!selected.ok) {
    return {
      output: {
        needsChannel: true,
        outlets: selected.outlets.map((o) => ({
          id: o.id,
          name: o.name,
          methods: o.methods.map((m) => ({
            id: m.id,
            name: m.name,
            baseMethod: m.base_method,
          })),
        })),
      },
      action: null,
    };
  }
  if (selected.method && selected.method.base_method !== requestedMethod)
    throw new Error("طريقة السداد لا تطابق وسيلة القبض المختارة");
  const reference = str(args["reference"]).trim().slice(0, 120);
  if (selected.method && collectionNeedsEvidence(selected.method.config ?? {}) && !reference)
    throw new Error("وسيلة القبض تتطلب الرقم المرجعي");
  const payers = await rpc<{
    saved?: Array<{ id: string; name: string }>;
    default_name?: string | null;
  }>(db, "sf_payers_for", { _student: studentId });
  const enteredPayer = str(args["payerName"]).trim();
  const payerName = (
    enteredPayer ||
    payers.default_name ||
    (payers.saved?.length === 1 ? payers.saved[0]?.name : "") ||
    ""
  ).trim();
  if (!payerName) throw new Error("اسم المسدد مطلوب قبل إنشاء المعاينة");
  if (payerName.length > 160) throw new Error("اسم المسدد طويل");
  const today = await rpc<string>(db, "school_today", {});
  const paidAt = str(args["paidAt"]) || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidAt) || paidAt > today)
    throw new Error("تاريخ السداد غير صالح");
  const { data: profile } = await db
    .from("profiles")
    .select("full_name")
    .eq("id", ctx.userId)
    .maybeSingle();
  const receiverName = str(obj(profile)["full_name"]) || "مستخدم ركاز";
  const school = await db.from("schools").select("name").eq("id", row.school_id).single();
  if (school.error) throw new Error(school.error.message);
  const payload: Record<string, unknown> = {
    method: requestedMethod,
    paid_at: paidAt,
    ref: reference,
    payer: receiverName,
    payer_name: payerName,
    notes: str(args["notes"]).slice(0, 500),
    collection_confirmed: true,
    outlet_id: selected.outlet?.id ?? null,
    method_id: selected.method?.id ?? null,
    allocations: allocatedRows.map((row) => ({
      obligation_id: row.id,
      amount: row.allocated,
    })),
  };
  const preview: SanadCollectionPreview = {
    actionId: null,
    studentId,
    studentName: row.full_name,
    studentNumber: row.csmart_no || row.student_no || "لا يوجد",
    schoolName: str(obj(school.data)["name"]),
    amount,
    allocated: money(distribution.allocated),
    method: requestedMethod,
    methodLabel: SANAD_METHOD_LABELS[requestedMethod] ?? requestedMethod,
    outletName: selected.outlet?.name ?? null,
    channelName: selected.method?.name ?? null,
    payerName,
    receiverName,
    paidAt,
    reference,
    notes: payload["notes"] as string,
    allocations: allocatedRows.map((row) => {
      const fee = fees.find((item) => item.id === row.id);
      return {
        id: row.id,
        label: fee?.label ?? row.kind,
        amount: money(row.allocated),
        remaining: money(row.after),
        kind: row.kind,
      };
    }),
    executable: false,
    reason: "التنفيذ متاح فقط لطالب اصطناعي في منظمة اختبار معزولة ومن دون اتصال وافق.",
  };
  if (!row.is_synthetic) {
    await audit(db, row.school_id, "prepare_collection", studentId, "blocked", 0);
    return {
      output: { preview, execution: "test_scope_required" },
      action: preview,
    };
  }
  const prepared = obj(
    await rpc(db, "sanad_collection_prepare", {
      _student: studentId,
      _p: payload,
    }),
  );
  preview.actionId = str(prepared["actionId"]) || null;
  preview.executable = !!preview.actionId;
  preview.reason = preview.executable ? null : "لم تُحفظ المعاينة؛ لا يمكن التنفيذ.";
  return {
    output: {
      preview,
      execution: preview.executable ? "awaiting_confirmation" : "blocked",
    },
    action: preview,
  };
}

async function runSanadToolUnchecked(
  db: SupabaseClient,
  name: string,
  args: Args,
  ctx: SanadContext,
): Promise<SanadToolResult> {
  let output: unknown;
  let action: SanadActionPreview | undefined;
  if (name === "find_students") output = await findStudents(db, args, ctx);
  else if (name === "student_account") output = await studentAccount(db, args, ctx);
  else if (name === "family_accounts") output = await familyAccounts(db, ctx);
  else if (name === "student_attendance") output = await attendance(db, args, ctx);
  else if (name === "student_homework") output = await homework(db, args, ctx);
  else if (name === "school_finance_summary") output = await financeSummary(db, args, ctx);
  else if (name === "prepare_collection") {
    const result = await prepareCollection(db, args, ctx);
    output = result.output;
    action = result.action === null ? undefined : result.action;
  } else if (
    name === "prepare_academic_change" ||
    SANAD_WRITE_TOOLS.some((tool) => tool.name === name)
  ) {
    const result = await runSanadWrite(db, name, args, ctx);
    output = result.output;
    action = result.action;
    if (!action)
      await audit(db, ctx.schoolId, name, null, "completed", Number(obj(output)["count"] ?? 1));
  } else if (SANAD_ACADEMIC_TOOLS.some((tool) => tool.name === name)) {
    const result = await runSanadAcademic(db, name, args, ctx);
    output = result.output;
    action = result.action;
    if (name !== "prepare_placement")
      await audit(
        db,
        ctx.schoolId,
        name,
        str(args["studentId"]) || null,
        "completed",
        Number(obj(output)["count"] ?? 1),
      );
  } else throw new Error("الأداة غير مدعومة");
  const count = typeof obj(output)["count"] === "number" ? Number(obj(output)["count"]) : 1;
  return {
    output,
    ...(action ? { action } : {}),
    view: {
      id: crypto.randomUUID(),
      name,
      title:
        titles[name] ??
        SANAD_WRITE_TOOLS.find((tool) => tool.name === name)?.description.split(".")[0] ??
        SANAD_ACADEMIC_TOOLS.find((tool) => tool.name === name)?.description.split(".")[0] ??
        name,
      status: "completed",
      summary: action ? "تم تجهيز المعاينة دون تنفيذ" : `اكتملت القراءة · ${count} عنصر`,
    },
  };
}

export async function runSanadTool(
  db: SupabaseClient,
  name: string,
  args: Args,
  ctx: SanadContext,
): Promise<SanadToolResult> {
  try {
    return await runSanadToolUnchecked(db, name, args, ctx);
  } catch (error) {
    // Audit no private error text; an unauthorized audit scope must not hide the original refusal.
    try {
      await audit(
        db,
        ctx.schoolId,
        /^[a-z_]+$/.test(name) ? name : "unknown_tool",
        null,
        "error",
        0,
      );
    } catch {
      /* no authorized audit scope */
    }
    throw error;
  }
}

export function sanadToolError(name: string, error: unknown): SanadToolResult {
  const raw = error instanceof Error ? error.message : "تعذرت العملية";
  const message =
    /[a-f0-9]{8}-[a-f0-9-]{27,}|permission denied|relation |column |function |constraint|invalid input/i.test(
      raw,
    )
      ? "الطلب غير متاح في نطاق صلاحيتك أو تعذرت قراءة السجل؛ لم تُنفذ عملية"
      : raw;
  return {
    output: { error: message },
    view: {
      id: crypto.randomUUID(),
      name,
      title:
        titles[name] ??
        SANAD_WRITE_TOOLS.find((tool) => tool.name === name)?.description.split(".")[0] ??
        SANAD_ACADEMIC_TOOLS.find((tool) => tool.name === name)?.description.split(".")[0] ??
        name,
      status: "error",
      summary: message,
    },
  };
}
