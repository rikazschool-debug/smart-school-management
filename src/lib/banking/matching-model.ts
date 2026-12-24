// Phase 06 matching labels + pure helpers (client-safe). Scores are rule weights, not probabilities.
export const MATCH_TABS = [
  "suggestions",
  "conflicts",
  "confirmed",
  "previous",
  "pending_financial",
  "decided",
] as const;
export type MatchTab = (typeof MATCH_TABS)[number];
export const MATCH_TAB_LABELS: Record<MatchTab, string> = {
  suggestions: "اقتراحات المطابقة",
  conflicts: "حالات التعارض",
  confirmed: "المطابقات المؤكدة",
  previous: "السدادات المسجلة سابقًا",
  pending_financial: "بانتظار الاعتماد المالي",
  decided: "القرارات المرفوضة والملغاة",
};
export const CLASS_LABELS: Record<string, string> = {
  strong: "اقتراح قوي",
  possible: "اقتراح محتمل",
  weak: "اقتراح ضعيف",
  conflict: "مطابقة متعارضة",
};
export const MATCH_STATUS_LABELS: Record<string, string> = {
  possible: "مقترح",
  withdrawn: "مسحوب",
  confirmed: "مطابقة مؤكدة بنكيًا",
  pending_approval: "بانتظار الاعتماد المالي",
  rejected: "مرفوض",
  cancelled: "أُلغي التأكيد",
  approved: "معتمد ماليًا",
};
export const TXN_MATCH_LABELS: Record<string, string> = {
  unmatched: "غير مطابقة",
  possible: "اقتراح مطابقة متاح",
  review: "قيد المراجعة",
  conflict: "مطابقة متعارضة",
  confirmed: "مطابقة مؤكدة بنكيًا",
  previous_payment: "مرتبطة بسداد سابق",
  pending_approval: "بانتظار الاعتماد المالي",
  not_student: "غير متعلقة بتحصيل الطلاب",
  special: "تحتاج معالجة خاصة",
  approved: "معتمدة",
  rejected: "مرفوضة",
};
export const FACTOR_LABELS: Record<string, string> = {
  ref: "المرجع البنكي",
  amount: "المبلغ بالهللة",
  payer_account: "حساب المحول",
  date: "تاريخ الحوالة",
  date_near: "تاريخ قريب",
  payer_name: "اسم المحول",
  sender_bank: "البنك المحول منه",
};
export const WARNING_LABELS: Record<string, string> = {
  ref_guardian_entered_uniqueness_unproven: "المرجع أدخله ولي الأمر، وتفرده غير مثبت من البنك",
  payer_account_not_proof_of_student: "حساب المحول الموثق لا يثبت أن الحوالة تخص هذا الطالب",
  shared_payer_account: "حساب محول مشترك بين أكثر من ولي أمر",
  amount_difference: "يوجد فرق في المبلغ",
  reversal_exists: "توجد حركة عكس أو ارتجاع",
  claim_duplicate_suspected: "يشتبه بتكرار الطلب",
  transaction_fully_used: "الحركة مستخدمة بالكامل",
  insufficient_identity_factors: "لا يوجد عامل هوية كافٍ (المبلغ أو التاريخ وحدهما لا يكفيان)",
  possible_previous_manual_payment: "قد تكون الحوالة مسجلة يدويًا سابقًا",
};
export const SPECIAL_LABELS: Record<string, string> = {
  multi_child: "حوالة لعدة أبناء",
  split: "جزء من عدة حوالات",
  multi_claim: "حوالة لعدة طلبات",
  amount_diff: "اختلاف مبلغ",
  overpay: "حوالة زائدة",
};
export function classify(
  score: number,
  t = { strong: 90, possible: 70, weak: 40 },
): "strong" | "possible" | "weak" | "none" {
  return score >= t.strong
    ? "strong"
    : score >= t.possible
      ? "possible"
      : score >= t.weak
        ? "weak"
        : "none";
}
export function weightsValid(w: Record<string, number>) {
  const keys = ["w_ref", "w_amount", "w_payer", "w_date", "w_name", "w_bank"];
  const v = keys.map((k) => Number(w[k]));
  return v.every((n) => Number.isInteger(n) && n >= 0) && v.reduce((a, b) => a + b, 0) === 100;
}
export const label = (map: Record<string, string>, k: string | null | undefined) =>
  (k && map[k]) || k || "—";
