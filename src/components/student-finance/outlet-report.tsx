import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { SF_KEY } from "@/lib/student-finance/labels";

/** «تقرير منافذ القبض» (?v=outlet_report): sf_outlet_report, gated server-side by _sf_ok(view). Reversed collections excluded from totals unless filtered. */
const METHOD: Record<string, string> = {
  cash: "نقدي",
  mada: "مدى",
  credit_card: "بطاقة ائتمانية",
  visa: "فيزا",
  mastercard: "ماستركارد",
  bank: "حوالة بنكية",
  bank_transfer: "حوالة بنكية",
  electronic: "دفع إلكتروني",
  online: "دفع إلكتروني",
  other: "أخرى",
};
const KIND: Record<string, string> = {
  cash_box: "صندوق نقدي",
  pos: "جهاز نقاط بيع",
  bank_account: "حساب بنكي",
  e_payment: "دفع إلكتروني",
  other: "أخرى",
};
const BOX: Record<string, string> = {
  open: "مفتوح",
  closed: "مغلق بانتظار الاعتماد",
  approved: "معتمد",
  rejected: "مرفوض",
};
const HIST = "عمليات تاريخية غير مرتبطة بمنفذ";
const money = (n: unknown) =>
  `${Number(n ?? 0).toLocaleString("ar-SA-u-nu-latn", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ر.س`;
type Data = { collections: Row[]; boxes: Row[]; pos: Row[] };

export function OutletReport({ schoolId }: { schoolId: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [f, setF] = useState({
    q: "",
    collector: "",
    method: "",
    outlet: "",
    kind: "",
    status: "active",
    matched: "",
    posted: "",
  });
  const [sort, setSort] = useState<"date" | "amount">("date");
  const q = useQuery({
    queryKey: [...SF_KEY, "outlet-report", schoolId, from, to],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "sf_outlet_report" as never,
        { _school: schoolId, _from: from, _to: to } as never,
      );
      if (error) throw error;
      return data as unknown as Data;
    },
  });
  const all = q.data?.collections ?? [];
  const opts = (k: string) =>
    [...new Set(all.map((c) => c[k] as string | null).filter(Boolean))] as string[];
  const rows = useMemo(
    () =>
      all
        .filter(
          (c) =>
            (f.status === "all" ||
              (f.status === "reversed"
                ? c["status"] === "reversed"
                : c["status"] !== "reversed")) &&
            (!f.collector || c["collector"] === f.collector) &&
            (!f.method || c["method"] === f.method) &&
            (!f.outlet || (f.outlet === HIST ? !c["outlet_id"] : c["outlet"] === f.outlet)) &&
            (!f.kind || c["outlet_kind"] === f.kind) &&
            (!f.matched || String(c["matched"]) === f.matched) &&
            (!f.posted || String(c["posted"]) === f.posted) &&
            (!f.q ||
              `${c["student"] ?? ""} ${c["collector"] ?? ""} ${c["outlet"] ?? ""}`.includes(f.q)),
        )
        .sort((a, b) =>
          sort === "amount"
            ? Number(b["amount"]) - Number(a["amount"])
            : String(b["paid_at"]).localeCompare(String(a["paid_at"])),
        ),
    [all, f, sort],
  );
  const live = rows.filter((c) => c["status"] !== "reversed");
  const sum = (xs: Row[], k = "amount") => xs.reduce((s, x) => s + Number(x[k] ?? 0), 0);
  const pos = q.data?.pos ?? [];
  const boxes = q.data?.boxes ?? [];
  const cards: [string, string][] = [
    ["إجمالي التحصيل", money(sum(live))],
    ["عدد عمليات التحصيل", String(live.length)],
    ["التحصيل النقدي", money(sum(live.filter((c) => c["method"] === "cash")))],
    ["تحصيل أجهزة نقاط البيع", money(sum(live.filter((c) => c["outlet_kind"] === "pos")))],
    ["الحوالات البنكية", money(sum(live.filter((c) => String(c["method"]).startsWith("bank"))))],
    ["إجمالي العمولات", money(sum(pos, "fee"))],
    ["ضريبة العمولات", money(sum(pos, "fee_vat"))],
    ["صافي التسويات", money(sum(pos, "net"))],
    ["المبالغ غير المسواة (بطاقات بلا تسوية)", money(sum(live.filter((c) => c["unsettled"])))],
    ["المبالغ غير المطابقة", money(sum(live.filter((c) => !c["matched"])))],
    ["العجز والزيادة", money(sum(boxes, "difference"))],
    ["العمليات غير المرحلة", String(live.filter((c) => !c["posted"]).length)],
  ];
  const head = [
    "التاريخ",
    "الطالب",
    "مدرسة الطالب",
    "فرع التحصيل",
    "المنفذ",
    "نوع المنفذ",
    "الوسيلة",
    "الموظف",
    "المبلغ",
    "الحالة",
    "المطابقة البنكية",
    "الترحيل إلى وافق",
  ];
  const cells = rows.map((c) => [
    String(c["paid_at"]).slice(0, 10),
    c["student"] ?? "—",
    c["school"] ?? "—",
    c["collect_school"] ?? "—",
    c["outlet"] ?? HIST,
    c["outlet_kind"] ? (KIND[c["outlet_kind"]] ?? "أخرى") : "—",
    c["method_name"] ?? METHOD[c["method"]] ?? "أخرى",
    c["collector"] ?? "—",
    money(c["amount"]),
    c["status"] === "reversed" ? "ملغاة" : "مسجلة",
    c["matched"] ? "مطابقة" : "غير مطابقة",
    c["posted"] ? "مرحّلة" : "غير مرحّلة",
  ]);
  const meta = {
    title: "تقرير منافذ القبض",
    filters: [`من ${from} إلى ${to}`],
    totals: true,
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const sel = (id: string, label: string, k: keyof typeof f, options: [string, string][]) => (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className={selectCls("w-full")} value={f[k]} onChange={set(k)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <div className="space-y-4">
      <section className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="or-from">من</Label>
          <Input id="or-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="or-to">إلى</Label>
          <Input id="or-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {sel("or-col", "الموظف", "collector", [
          ["", "الكل"],
          ...opts("collector").map((x) => [x, x] as [string, string]),
        ])}
        {sel("or-met", "وسيلة القبض", "method", [
          ["", "الكل"],
          ...opts("method").map((x) => [x, METHOD[x] ?? "أخرى"] as [string, string]),
        ])}
        {sel("or-out", "منفذ القبض", "outlet", [
          ["", "الكل"],
          ...opts("outlet").map((x) => [x, x] as [string, string]),
          [HIST, HIST],
        ])}
        {sel("or-kind", "نوع المنفذ", "kind", [["", "الكل"], ...Object.entries(KIND)])}
        {sel("or-st", "حالة العملية", "status", [
          ["active", "المسجلة (دون الملغاة)"],
          ["reversed", "الملغاة فقط"],
          ["all", "الكل"],
        ])}
        {sel("or-m", "المطابقة البنكية", "matched", [
          ["", "الكل"],
          ["true", "مطابقة"],
          ["false", "غير مطابقة"],
        ])}
        {sel("or-p", "الترحيل إلى وافق", "posted", [
          ["", "الكل"],
          ["true", "مرحّلة"],
          ["false", "غير مرحّلة"],
        ])}
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="or-q">بحث</Label>
          <Input
            id="or-q"
            placeholder="الطالب أو الموظف أو المنفذ"
            value={f.q}
            onChange={set("q")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="or-sort">الترتيب</Label>
          <select
            id="or-sort"
            className={selectCls("w-full")}
            value={sort}
            onChange={(e) => setSort(e.target.value as "date" | "amount")}
          >
            <option value="date">الأحدث أولًا</option>
            <option value="amount">الأعلى مبلغًا</option>
          </select>
        </div>
      </section>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <>
          <section className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {cards.map(([l, v]) => (
              <div key={l} className="rounded-xl border bg-card p-3">
                <p className="text-xs text-muted-foreground">{l}</p>
                <p className="font-bold">{v}</p>
              </div>
            ))}
          </section>
          <section className="space-y-2 rounded-2xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">التحصيلات</h3>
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
            <Table head={head} rows={cells} />
          </section>
          <section className="space-y-2 rounded-2xl border bg-card p-4">
            <h3 className="font-bold">جلسات الصناديق والإيداعات</h3>
            <Table
              head={["الصندوق", "الفتح", "الحالة", "المتوقع", "المعدود", "الفرق", "المودع بالبنك"]}
              rows={boxes.map((b) => [
                b["outlet"],
                String(b["opened_at"]).slice(0, 16).replace("T", " "),
                BOX[b["status"]] ?? b["status"],
                money(b["expected"]),
                b["counted"] == null ? "—" : money(b["counted"]),
                b["difference"] == null ? "—" : money(b["difference"]),
                money(b["deposited"]),
              ])}
            />
          </section>
          <section className="space-y-2 rounded-2xl border bg-card p-4">
            <h3 className="font-bold">تسويات أجهزة نقاط البيع</h3>
            <Table
              head={[
                "الجهاز",
                "اليوم",
                "الإجمالي",
                "العمولة",
                "ضريبة العمولة",
                "الصافي",
                "المطابقة البنكية",
              ]}
              rows={pos.map((r) => [
                r["outlet"],
                r["day"],
                money(r["gross"]),
                money(r["fee"]),
                money(r["fee_vat"]),
                money(r["net"]),
                r["matched"] ? "مطابقة" : "غير مطابقة",
              ])}
            />
          </section>
        </>
      )}
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  if (!rows.length)
    return <p className="text-sm text-muted-foreground">لا توجد بيانات في الفترة.</p>;
  return (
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
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((c, j) => (
                <td key={j} className="p-2 text-xs">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
