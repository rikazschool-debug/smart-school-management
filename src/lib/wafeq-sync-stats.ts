import { RESOURCE_LABELS } from "./wafeq-model";
export type SyncStat = {
  new?: number;
  updated?: number;
  unchanged?: number;
  removed?: number;
  failed?: number;
  reason?: string;
  documents?: { id: string; change: "new" | "updated" }[];
  documentsTruncated?: boolean;
};
export function wafeqSyncPresentation(state: unknown, documentId: unknown) {
  const value = String(state ?? "");
  const label =
    value === "succeeded" && documentId
      ? "تمت المزامنة"
      : value === "pending"
        ? "جاهز للإرسال"
        : value === "processing"
          ? "قيد الإرسال"
          : value === "failed"
            ? "فشل الإرسال"
            : ["unknown", "needs_review"].includes(value)
              ? "يحتاج مراجعة"
              : "غير مرتبط";
  return { label, accountingStatus: "مستقلة عن المزامنة" } as const;
}
const KEY_LABELS: Record<string, string> = {
  branches: "الفروع",
  accounts: "الحسابات",
  bank_accounts: "الحسابات البنكية",
  payment_accounts: "طرق السداد",
  cost_centers: "مراكز التكلفة",
  tax_rates: "الضرائب",
  customers: "العملاء",
  suppliers: "الموردون",
  items: "الخدمات",
};
export function syncLabel(key: string) {
  return KEY_LABELS[key] ?? (RESOURCE_LABELS as Record<string, string>)[key] ?? key;
}
export function syncTotals(stats: Record<string, SyncStat> | null | undefined) {
  const t = { new: 0, updated: 0, unchanged: 0, removed: 0, failed: 0 };
  for (const s of Object.values(stats ?? {})) {
    t.new += s.new ?? 0;
    t.updated += s.updated ?? 0;
    t.unchanged += s.unchanged ?? 0;
    t.removed += s.removed ?? 0;
    t.failed += s.failed ?? 0;
  }
  return t;
}
/** One plain sentence for the accountant: totals, then each failing list with its reason. */
export function syncSummary(stats: Record<string, SyncStat> | null | undefined) {
  const t = syncTotals(stats);
  const failures = Object.entries(stats ?? {})
    .filter(([, s]) => (s.failed ?? 0) > 0)
    .map(([k, s]) => `${syncLabel(k)}: ${s.reason ?? "سبب غير معروف"}`);
  return `جديدة ${t.new} · محدثة ${t.updated} · بلا تغيير ${t.unchanged} · أُزيلت من وافق ${t.removed} · فاشلة ${t.failed}${failures.length ? ` — ${failures.join("؛ ")}` : ""}`;
}
