export const CLAIM_STATUSES = {
  submitted: "مقدم",
  under_review: "قيد المراجعة",
  awaiting_txn: "بانتظار وصول الحوالة",
  needs_info: "يحتاج استكمال بيانات",
  matched: "مطابق بنكيًا",
  pending_financial: "بانتظار الاعتماد المالي",
  approved: "معتمد ماليًا",
  rejected: "مرفوض",
  cancelled: "ملغى",
} as const;
export type ClaimStatus = keyof typeof CLAIM_STATUSES;
export const LIVE_CLAIM_STATUSES = ["submitted", "under_review", "awaiting_txn", "needs_info", "matched", "pending_financial", "rejected", "cancelled"] as const;
export const ALLOCATION_KINDS = { tuition: "الرسوم الدراسية", transport: "النقل المدرسي", previous: "الأرصدة السابقة", credit: "رصيد دائن مقترح" } as const;
export type AllocationKind = keyof typeof ALLOCATION_KINDS;
export interface ClaimAllocation {
  student_id: string;
  obligation_id?: string | undefined;
  year_id?: string | undefined;
  kind: AllocationKind;
  amount: string;
}
export interface ClaimPayload {
  account_id: string;
  request_key: string;
  amount: string;
  transfer_date: string;
  transfer_time?: string;
  sender_bank?: string;
  payer_name?: string;
  claimed_ref?: string;
  payer_account?: string;
  guardian_note?: string;
  remainder_kind: "unassigned" | "credit_proposed";
  remainder_student_id?: string | undefined;
  allocations: ClaimAllocation[];
}
export function claimMinor(value: string | number): bigint {
  const text = String(value);
  if (!/^\d+(\.\d{1,2})?$/.test(text)) throw new Error("أدخل المبلغ بالريال حتى منزلتين عشريتين");
  const [whole, fraction = ""] = text.split(".");
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
}
export function claimDecimal(value: bigint): string {
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}
export function allocationSummary(amount: string, allocations: readonly ClaimAllocation[]) {
  const total = claimMinor(amount);
  if (total <= 0n) throw new Error("مبلغ الحوالة يجب أن يكون أكبر من صفر");
  let allocated = 0n;
  const students = new Set<string>();
  for (const line of allocations) {
    if (!line.student_id) throw new Error("اختر الطالب لكل توزيع");
    if (!(line.kind in ALLOCATION_KINDS)) throw new Error("نوع التوزيع غير صالح");
    const value = claimMinor(line.amount);
    if (value <= 0n) throw new Error("كل مبلغ موزع يجب أن يكون أكبر من صفر");
    allocated += value;
    students.add(line.student_id);
  }
  if (allocated > total) throw new Error("التوزيع المقترح يتجاوز مبلغ الحوالة");
  if (!students.size) throw new Error("اختر ابنًا واحدًا على الأقل");
  return { total, allocated, remaining: total - allocated, students: students.size };
}
export function validateClaimPayload(payload: ClaimPayload, today: string) {
  if (!/^[0-9a-f-]{36}$/i.test(payload.request_key)) throw new Error("مفتاح الطلب غير صالح");
  if (!payload.account_id) throw new Error("اختر الحساب المستفيد");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.transfer_date) || payload.transfer_date > today) throw new Error("تاريخ الحوالة لا يمكن أن يكون في المستقبل");
  if (payload.transfer_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(payload.transfer_time)) throw new Error("وقت الحوالة غير صالح");
  if (payload.claimed_ref && payload.claimed_ref.length > 120) throw new Error("المرجع البنكي أطول من المسموح");
  const summary = allocationSummary(payload.amount, payload.allocations);
  if (summary.remaining > 0n) {
    if (payload.remainder_kind === "credit_proposed" && !payload.remainder_student_id) throw new Error("حدد الطالب للرصيد الدائن المقترح");
    if (payload.remainder_kind === "credit_proposed" && !payload.allocations.some(a => a.student_id === payload.remainder_student_id)) throw new Error("الطالب المختار للرصيد المقترح غير موجود في التوزيع");
  }
  return summary;
}
export function safeSpreadsheetCell(value: unknown): string | number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  let text = value == null ? "" : String(value);
  if (/^[\s\u0000-\u001f\u007f\ufeff]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return text;
}
export function claimWaiting(createdAt: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / 60000));
  if (minutes < 60) return `${minutes} دقيقة`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} ساعة`;
  return `${Math.floor(minutes / 1440)} يوم`;
}
