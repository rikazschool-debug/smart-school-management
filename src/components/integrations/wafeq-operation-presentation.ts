import type { WafeqRow } from "@/lib/wafeq-display";
export const operationTypeLabels: Record<string, string> = {
  "invoice.create": "فاتورة",
  "payment.create": "سداد",
  "credit.create": "إشعار دائن",
  "credit.apply": "تخصيص رصيد دائن",
  "opening.review": "رصيد افتتاحي",
  "contact.create": "جهة اتصال",
};
export function operationReference(row: WafeqRow) {
  return String(
    row["operation_reference"] ||
      row["external_id"] ||
      row["wafeq_id"] ||
      row["source_id"] ||
      row["id"] ||
      "—",
  );
}
export function operationPageRows(items: WafeqRow[], status: string, query: string) {
  const term = query.trim().toLocaleLowerCase();
  return items.filter(
    (o) =>
      (!status || o["state"] === status) &&
      (!term ||
        ["operation_reference", "external_id", "wafeq_id", "source_id", "id"].some((k) =>
          String(o[k] ?? "")
            .toLocaleLowerCase()
            .includes(term),
        )),
  );
}
/** Only returned source/audit timestamps are events. An attempt does not prove an HTTP send. */
export function operationTimeline(row: WafeqRow) {
  const events: { label: string; at: string }[] = [];
  const add = (label: string, value: unknown) => {
    if (typeof value === "string" && Number.isFinite(Date.parse(value)))
      events.push({ label, at: value });
  };
  add("سُجّل المصدر في ركاز", row["source_recorded_at"]);
  add("جُهّزت العملية للترحيل", row["created_at"]);
  add("آخر محاولة معالجة — لا تثبت الإرسال", row["last_attempt_at"]);
  if (row["state"] === "succeeded" && row["wafeq_id"])
    add("تأكد المستند في وافق", row["last_success_at"]);
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
export function operationNextStep(row: WafeqRow) {
  if (row["state"] === "unknown" || row["state"] === "sending" || row["state"] === "sent")
    return "بانتظار التحقق من وافق. راجع المستند القائم؛ لا تعِد الإرسال عندما تكون النتيجة غير مؤكدة.";
  if (row["state"] === "succeeded" && row["wafeq_id"])
    return "ظهرت في وافق. راجع حالة المستند المحاسبية بصورة مستقلة عن نجاح الترحيل.";
  if (row["state"] === "blocked" || row["state"] === "needs_review" || row["state"] === "failed")
    return "راجع السبب والتعيين المرتبط بالمدرسة قبل أي إجراء جديد.";
  return "بانتظار المعالجة ضمن النطاق المعتمد. تجهيز العملية أو المحاكاة لا يثبت إرسالها.";
}
