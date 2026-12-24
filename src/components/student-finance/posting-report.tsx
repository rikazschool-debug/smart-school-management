import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { SF_KEY } from "@/lib/student-finance/labels";
import { getPostingReport } from "./posting.functions";
import { money } from "./sf-i18n";

const SOURCE: Record<string, string> = {
  sf_collections: "تحصيل طالب",
  sf_pos_settlements: "تسوية عمولة نقاط البيع",
  sf_box_adjustments: "تصحيح صندوق",
  sf_obligations: "مستحق طالب",
  sf_carries: "رصيد افتتاحي",
  sf_credit_moves: "حركة رصيد",
};
const STATE: Record<string, string> = {
  blocked: "معاينة محجوبة",
  pending: "بانتظار الترحيل",
  processing: "قيد التنفيذ",
  succeeded: "ناجح",
  failed: "فاشل",
  unknown: "نتيجة غير مؤكدة",
  needs_review: "يحتاج مراجعة",
};
const OPERATION: Record<string, string> = {
  "invoice.create": "إنشاء فاتورة",
  "payment.create": "إنشاء سداد",
  "journal.create": "إنشاء قيد",
  "credit.create": "إشعار دائن",
  "opening.review": "مراجعة افتتاحية",
};

export function PostingReport({ schoolId }: { schoolId: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [filter, setFilter] = useState({
    state: "",
    source: "",
    sent: "",
    q: "",
  });
  const fetchReport = useServerFn(getPostingReport);
  const q = useQuery({
    queryKey: [...SF_KEY, "posting-report", schoolId, from, to],
    queryFn: () => fetchReport({ data: { school: schoolId, from, to } }),
  });
  const all = (q.data?.["rows"] as Row[] | undefined) ?? [];
  const rows = useMemo(
    () =>
      all.filter(
        (r) =>
          (!filter.state || r["state"] === filter.state) &&
          (!filter.source || r["source_type"] === filter.source) &&
          (!filter.sent || String(r["external_send"] === true) === filter.sent) &&
          (!filter.q ||
            `${r["source_id"]} ${r["external_id"] ?? ""} ${r["wafeq_id"] ?? ""} ${r["last_error"] ?? ""}`.includes(
              filter.q,
            )),
      ),
    [all, filter],
  );
  const sources = [...new Set(all.map((r) => String(r["source_type"])))];
  const cards: [string, string][] = [
    ["إجمالي العمليات", String(rows.length)],
    ["معاينات محجوبة", String(rows.filter((r) => r["state"] === "blocked").length)],
    ["بانتظار الترحيل", String(rows.filter((r) => r["state"] === "pending").length)],
    ["عمليات ناجحة", String(rows.filter((r) => r["state"] === "succeeded").length)],
    [
      "تحتاج مراجعة أو نتيجة غير مؤكدة",
      String(rows.filter((r) => r["state"] === "needs_review" || r["state"] === "unknown").length),
    ],
    ["أُرسلت فعليًا", String(rows.filter((r) => r["external_send"] === true).length)],
    ["قيمة العمليات ذات المبلغ", money(rows.reduce((sum, r) => sum + Number(r["amount"] ?? 0), 0))],
  ];
  const head = [
    "التاريخ",
    "المصدر",
    "العملية",
    "مرجع المصدر",
    "المبلغ",
    "الحالة",
    "المحاولات",
    "الإرسال الخارجي",
    "مرجع وافق",
    "الملاحظات",
  ];
  const cells = rows.map((r) => [
    String(r["created_at"]).slice(0, 16).replace("T", " "),
    SOURCE[String(r["source_type"])] ?? r["source_type"],
    OPERATION[String(r["operation"])] ?? r["operation"],
    r["source_id"],
    r["amount"] == null ? "—" : money(r["amount"]),
    STATE[String(r["state"])] ?? r["state"],
    Number(r["attempts"] ?? 0),
    r["external_send"] === true ? "نعم" : "لا — معاينة فقط",
    r["wafeq_id"] ?? "—",
    r["last_error"] ?? (((r["issues"] as unknown[] | undefined) ?? []).join("، ") || "—"),
  ]);
  const meta = {
    title: "تقرير الترحيل المحاسبي",
    filters: [`من ${from} إلى ${to}`],
    note: "المعاينة المحجوبة لم تُرسل إلى وافق",
  };
  return (
    <div className="space-y-4">
      <section className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="pr-from">من</Label>
          <Input id="pr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pr-to">إلى</Label>
          <Input id="pr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pr-state">الحالة</Label>
          <select
            id="pr-state"
            className={selectCls("w-full")}
            value={filter.state}
            onChange={(e) => setFilter({ ...filter, state: e.target.value })}
          >
            <option value="">الكل</option>
            {Object.entries(STATE).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pr-source">المصدر</Label>
          <select
            id="pr-source"
            className={selectCls("w-full")}
            value={filter.source}
            onChange={(e) => setFilter({ ...filter, source: e.target.value })}
          >
            <option value="">الكل</option>
            {sources.map((v) => (
              <option key={v} value={v}>
                {SOURCE[v] ?? v}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pr-sent">الإرسال</Label>
          <select
            id="pr-sent"
            className={selectCls("w-full")}
            value={filter.sent}
            onChange={(e) => setFilter({ ...filter, sent: e.target.value })}
          >
            <option value="">الكل</option>
            <option value="false">معاينة فقط</option>
            <option value="true">أُرسل فعليًا</option>
          </select>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="pr-q">بحث بالمرجع أو الخطأ</Label>
          <Input
            id="pr-q"
            value={filter.q}
            onChange={(e) => setFilter({ ...filter, q: e.target.value })}
          />
        </div>
      </section>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <section className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {cards.map(([label, value]) => (
              <div key={label} className="rounded-xl border bg-card p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="font-bold">{value}</p>
              </div>
            ))}
          </section>
          <section className="space-y-3 rounded-2xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold">عمليات الترحيل</h3>
                <p className="text-xs text-muted-foreground">
                  كل الصفوف من سجل محرك الترحيل نفسه؛ التصدير يطابق النتائج المفلترة.
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => exportXlsx(meta, head, cells)}>
                  Excel
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void exportPdf(meta, head, cells)}
                >
                  PDF
                </Button>
                <Button size="sm" variant="outline" onClick={() => printReport(meta, head, cells)}>
                  طباعة
                </Button>
              </div>
            </div>
            {cells.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground">
                      {head.map((h) => (
                        <th key={h} className="p-2 text-start text-xs">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cells.map((r, i) => (
                      <tr key={i} className="border-t align-top">
                        {r.map((c, j) => (
                          <td key={j} className="max-w-64 p-2 text-xs">
                            {c}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                لا توجد عمليات مطابقة في هذه الفترة.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
