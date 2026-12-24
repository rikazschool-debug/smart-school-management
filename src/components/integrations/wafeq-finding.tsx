import { documentRow, type DocumentRow } from "@/lib/wafeq-documents";
import { WafeqDetailPanel } from "./wafeq-ui";
const KINDS: Record<string, string> = {
  rikaz_only: "عملية في ركاز لم يُثبت مستندها في وافق",
  wafeq_only: "مستند خارجي يحتاج مراجعة",
  needs_review: "تحتاج قراءة المستند الحالي",
  amount_mismatch: "اختلاف المبلغ",
  customer_mismatch: "اختلاف العميل",
  branch_mismatch: "اختلاف الفرع",
};
const value = (v: unknown) =>
  typeof v === "string" || typeof v === "number" ? String(v) : "غير متحقق في الدليل المحفوظ";
/** Old findings contain flags, not a financial comparison: do not fabricate missing values. */
export function WafeqFindingEvidence({ finding: f }: { finding: DocumentRow }) {
  const d = documentRow(f["difference"]);
  return (
    <div className="min-w-0 space-y-2">
      <h4 className="text-sm font-semibold">{KINDS[String(f["kind"])] ?? "فرق يحتاج مراجعة"}</h4>
      <dl className="grid gap-1 text-xs sm:grid-cols-2">
        <div>
          <dt>قيمة ركاز</dt>
          <dd>{value(d["rikaz_amount"] ?? d["expected"])}</dd>
        </div>
        <div>
          <dt>قيمة وافق</dt>
          <dd>{value(d["wafeq_amount"] ?? d["actual"])}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        {d["requires_current_document_read"] === true
          ? "السجل المحفوظ لا يتضمن مقارنة مالية تفصيلية. افتح المستند من «المستندات والمطابقة العكسية» ثم راجع الهوية والمبالغ والتخصيصات."
          : "راجع دليل المستند والقيمة المتعارضة قبل تسجيل المعالجة."}{" "}
        لا تعاد عملية مالية ولا يُعدّل الرصيد تلقائيًا.
      </p>
      <WafeqDetailPanel title="مراجع الفرق" className="text-xs">
        <p className="break-all">
          <bdi>{value(f["source_id"])}</bdi> · <bdi>{value(f["wafeq_id"])}</bdi>
        </p>
      </WafeqDetailPanel>
    </div>
  );
}
