import { useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getWafeqStudentConnections } from "@/lib/wafeq-phase2.functions";
import { readSchoolWafeqInvoices } from "@/lib/wafeq-school-invoices.functions";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { LoadingState, ErrorState } from "@/components/states";
import { documentAmounts, DOCUMENT_STATUS } from "@/lib/wafeq-documents";
import { WafeqStudentInvoices } from "./wafeq-invoices";
export function InvoiceRegister({ schoolId, yearId }: { schoolId: string; yearId: string }) {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const navigate = useNavigate({ from: "/app/finance" });
  const read = useServerFn(readSchoolWafeqInvoices),
    getConnections = useServerFn(getWafeqStudentConnections);
  const [connection, setConnection] = useState("");
  const links = useQuery({
    queryKey: ["wafeq", "register-links", schoolId, yearId],
    queryFn: async () => {
      const r = await db.rpc("sf_report", { _school: schoolId, _year: yearId });
      if (r.error) throw r.error;
      const first = (r.data as unknown as { students: Row[] }).students[0];
      return first ? getConnections({ data: { studentId: String(first["id"]) } }) : [];
    },
    retry: false,
  });
  const selected = connection || (links.data?.length === 1 ? links.data[0]!.id : "");
  const filters = {
    q: String(search["inv_q"] ?? ""),
    from: String(search["inv_from"] ?? ""),
    to: String(search["inv_to"] ?? ""),
    status: String(search["inv_status"] ?? ""),
    page: Math.max(0, Number(search["inv_page"] ?? 0) || 0),
  };
  const q = useQuery({
    queryKey: ["wafeq", "school-invoices", schoolId, yearId, selected, filters],
    enabled: !!selected,
    queryFn: () => read({ data: { schoolId, yearId, connectionId: selected, ...filters } }),
    retry: false,
  });
  const change = (key: string, value: string) =>
    void navigate({
      search: (p) => ({ ...p, [key]: value, inv_page: 0 }),
      replace: true,
    });
  return (
    <section className="space-y-3" dir="rtl">
      <h2 className="text-lg font-bold">الفواتير — من وافق</h2>
      <p className="text-sm text-muted-foreground">
        الأرقام والحالة والمبالغ من المصدر الرسمي. يُجلب عشرة طلاب في كل دفعة. البحث باسم الطالب أو
        رقمه يحدد الطلاب أولًا.
      </p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <label>
          الاتصال
          <select
            className={selectCls("w-full")}
            value={selected}
            onChange={(e) => setConnection(e.target.value)}
          >
            <option value="">اختر الاتصال</option>
            {links.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          بحث الطالب أو رقم الفاتورة
          <Input value={filters.q} onChange={(e) => change("inv_q", e.target.value)} />
        </label>
        <label>
          من تاريخ
          <Input
            type="date"
            value={filters.from}
            onChange={(e) => change("inv_from", e.target.value)}
          />
        </label>
        <label>
          إلى تاريخ
          <Input
            type="date"
            value={filters.to}
            onChange={(e) => change("inv_to", e.target.value)}
          />
        </label>
        <label>
          حالة الفاتورة
          <select
            className={selectCls("w-full")}
            value={filters.status}
            onChange={(e) => change("inv_status", e.target.value)}
          >
            <option value="">كل الحالات</option>
            {Object.entries(DOCUMENT_STATUS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {links.isPending || q.isFetching ? (
        <LoadingState />
      ) : links.error || q.error ? (
        <ErrorState
          message="تعذر جلب فواتير وافق؛ لا تُعرض مبالغ بديلة"
          onRetry={() => void q.refetch()}
        />
      ) : null}
      {q.data?.errors.map((error, i) => (
        <p role="alert" key={i} className="text-destructive">
          {error}
        </p>
      ))}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="bg-muted">
            <tr>
              {[
                "الطالب",
                "رقم الطالب",
                "رقم الفاتورة",
                "التاريخ",
                "الحالة الرسمية",
                "الإجمالي",
                "الضريبة",
                "المسدد",
                "المتبقي",
                "المستند",
              ].map((h) => (
                <th className="p-3 text-start" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {q.data?.rows.map((row) => (
              <tr className="border-t" key={String(row["id"])}>
                {[
                  row["studentName"],
                  row["studentNumber"],
                  row["invoice_number"],
                  row["invoice_date"],
                  DOCUMENT_STATUS[String(row["status"])] ?? "غير مؤكدة — راجع وافق",
                  row["amount"],
                  row["tax_amount"],
                  documentAmounts(row).paid,
                  row["balance"],
                ].map((v, i) => (
                  <td className="p-3" key={i}>
                    <bdi>{String(v ?? "غير متاح")}</bdi>
                  </td>
                ))}
                <td className="p-3">
                  <WafeqStudentInvoices studentId={String(row["studentId"])} obligations={[]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {q.data && (
        <p className="text-xs text-muted-foreground">
          طلاب مطابقون {q.data.matchedStudents} من {q.data.totalStudents} · جُلب في هذه الدفعة{" "}
          {q.data.scannedStudents}
        </p>
      )}
      {q.data?.invoiceNumberScan && (
        <p role="status" className="text-sm">
          البحث برقم الفاتورة يمر على الطلاب دفعة دفعة؛ انتقل للدفعة التالية إن لم تظهر.
        </p>
      )}
      {q.data && !q.data.rows.length && <p>لا فواتير مطابقة في هذه الدفعة.</p>}
      <div className="flex gap-2">
        <Button
          variant="outline"
          disabled={!filters.page}
          onClick={() =>
            void navigate({
              search: (p) => ({ ...p, inv_page: filters.page - 1 }),
              replace: true,
            })
          }
        >
          الدفعة السابقة
        </Button>
        <Button
          variant="outline"
          disabled={!q.data?.hasNext}
          onClick={() =>
            void navigate({
              search: (p) => ({ ...p, inv_page: filters.page + 1 }),
              replace: true,
            })
          }
        >
          الدفعة التالية
        </Button>
        <Button
          variant="outline"
          disabled={!selected || q.isFetching}
          onClick={() => void q.refetch()}
        >
          تحديث الفواتير
        </Button>
      </div>
    </section>
  );
}
