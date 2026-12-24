import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";
import { Input } from "@/components/ui/input";
import {
  getWafeqReceiptConnections,
  readWafeqStudentDocuments,
} from "@/lib/wafeq-phase2.functions";
import { p2Row, p2Rows, type P2Row } from "@/lib/wafeq-phase2";
import { normalizeStudentSearch, type StudentSearchIdentity } from "@/lib/student-finance/search";
import { wafeqVisibleReference, wafeqStatementMovementDetail } from "@/lib/wafeq/statement";
import { WafeqAccountDocuments } from "./wafeq-account-documents";
import { downloadWafeqStudentDocument } from "@/lib/wafeq-phase2.functions";
import { receiptNumberFromPdf } from "@/lib/wafeq/receipt-number";
import { receiptPayerName } from "@/lib/wafeq/official-documents";

type ReceiptRow = {
  student: StudentSearchIdentity;
  connectionId: string;
  payment: P2Row;
  description: string;
};

/** Bounded, fresh authorized reads; never substitute a local collection for a missing payment. */
export function WafeqReceiptRegister({
  schoolId,
  students,
  matches,
}: {
  schoolId: string;
  students: StudentSearchIdentity[];
  matches: (query: string, id: unknown, ...fallback: unknown[]) => boolean;
}) {
  const { user, active } = useSession();
  const [search, setSearch] = useState("");
  const connections = useServerFn(getWafeqReceiptConnections),
    documents = useServerFn(readWafeqStudentDocuments);
  const client = useQueryClient(),
    download = useServerFn(downloadWafeqStudentDocument);
  const source = useQuery({
    queryKey: [
      "wafeq",
      "receipt-register",
      "complete-v6",
      user.id,
      active?.key,
      schoolId,
      students.map((s) => s.id).sort(),
    ],
    enabled: students.length > 0,
    retry: false,
    staleTime: 60_000,
    gcTime: 60 * 60_000,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const rows: ReceiptRow[] = [],
        unavailable: string[] = [];
      for (let cursor = 0; cursor < students.length; cursor += 1000) {
        const page = students.slice(cursor, cursor + 1000);
        const allowed = await connections({
          data: { schoolId, studentIds: page.map((student) => student.id) },
        });
        for (let offset = 0; offset < allowed.length; offset += 2) {
          signal.throwIfAborted();
          await Promise.all(
            allowed.slice(offset, offset + 2).map(async (connection) => {
              const student = page.find((student) => student.id === connection.studentId);
              if (!student) throw new Error("الطالب خارج نطاق القائمة");
              try {
                signal.throwIfAborted();
                const doc = await client.fetchQuery({
                  queryKey: [
                    "wafeq",
                    "account-doc-source-v3",
                    user.id,
                    active?.key,
                    "receipts",
                    student.id,
                    connection.id,
                  ],
                  staleTime: 0,
                  gcTime: 60 * 60_000,
                  queryFn: async () =>
                    p2Row(
                      JSON.parse(
                        await documents({
                          data: {
                            studentId: student.id,
                            connectionId: connection.id,
                            orgId: connection.orgId,
                          },
                        }),
                      ),
                    ),
                });
                if (doc["paymentError"] || doc["paymentScopeNotice"]) unavailable.push(student.id);
                const invoices = p2Rows(doc["invoices"]),
                  payments = p2Rows(doc["payments"]);
                for (const payment of payments) {
                  if (
                    typeof payment["contact"] === "object" &&
                    typeof payment["paid_through_account"] === "object"
                  )
                    client.setQueryData(
                      [
                        "wafeq",
                        "account-doc-receipt-v3",
                        user.id,
                        active?.key,
                        student.id,
                        connection.id,
                        String(payment["id"]),
                      ],
                      payment,
                    );
                  if (!payment["payment_number"]) {
                    try {
                      const number = await client.fetchQuery({
                        queryKey: [
                          "wafeq",
                          "receipt-number",
                          user.id,
                          active?.key,
                          student.id,
                          connection.id,
                          String(payment["id"]),
                        ],
                        staleTime: 30 * 60_000,
                        gcTime: 60 * 60_000,
                        retry: false,
                        queryFn: async () =>
                          receiptNumberFromPdf(
                            (
                              await download({
                                data: {
                                  studentId: student.id,
                                  connectionId: connection.id,
                                  orgId: connection.orgId,
                                  documentId: String(payment["id"]),
                                  kind: "payment",
                                },
                              })
                            ).base64,
                          ),
                      });
                      if (number) payment["payment_number"] = number;
                    } catch {
                      /* Keep source failure explicit; never substitute the reference. */
                    }
                  }
                  const detail = wafeqStatementMovementDetail([String(payment["id"])], "", {
                    invoices,
                    payments,
                    credits: [],
                  });
                  rows.push({
                    student,
                    connectionId: connection.id,
                    payment,
                    description: detail.description,
                  });
                }
              } catch {
                signal.throwIfAborted();
                unavailable.push(student.id);
              }
            }),
          );
        }
      }
      return { rows, unavailable: [...new Set(unavailable)] };
    },
  });
  const rows = [
    ...new Map(
      (source.data?.rows ?? []).map((r) => [`${r.connectionId}:${String(r.payment["id"])}`, r]),
    ).values(),
  ];
  const query = normalizeStudentSearch(search);
  const filtered = rows.filter(
    (r) =>
      !query ||
      matches(search, r.student.id) ||
      normalizeStudentSearch(
        String(r.payment["payment_number"] ?? "") +
          " " +
          String(r.payment["reference"] ?? "") +
          " " +
          (receiptPayerName(r.payment) ?? ""),
      ).includes(query),
  );
  filtered.sort((a, b) =>
    String(b.payment["date"] ?? "").localeCompare(String(a.payment["date"] ?? "")),
  );
  const unavailable = source.data?.unavailable.length ?? 0;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-1 gap-1 text-sm">
          بحث في سندات وافق
          <Input
            aria-label="بحث في سندات وافق"
            placeholder="اسم الطالب أو المسدد أو ولي الأمر أو رقم السند أو رقم الطالب"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={source.isFetching}
          onClick={() => void client.invalidateQueries({ queryKey: ["wafeq"] })}
        >
          تحديث من وافق
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {!source.data && source.isFetching
          ? "جارٍ قراءة قائمة السندات كاملة من وافق…"
          : `${filtered.length} سند من وافق${source.isFetching ? " — جارٍ تحديث القائمة؛ النتائج السابقة معروضة" : ""}`}
      </p>
      {!!unavailable && (
        <p role="alert" className="text-sm">
          تعذر استكمال قراءة سندات {unavailable} طالب ضمن الاتصال أو الربط المصرح به؛ القائمة غير
          مكتملة، ولا تُستبدل بسندات محلية.
        </p>
      )}
      {source.isError && (
        <p role="alert">
          تعذر استكمال قراءة وافق.{" "}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void client.invalidateQueries({ queryKey: ["wafeq"] })}
          >
            إعادة المحاولة
          </Button>
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted">
            <tr>
              {[
                "رقم السند من وافق",
                "التاريخ",
                "الطالب",
                "رقم الطالب",
                "اسم المسدد",
                "بيان السداد من وافق",
                "المبلغ",
                "",
              ].map((h) => (
                <th key={h} className="p-3 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr className="border-t" key={`${r.connectionId}:${String(r.payment["id"])}`}>
                <td className="max-w-52 break-all p-3">
                  <bdi>
                    {wafeqVisibleReference(r.payment["payment_number"]) ||
                      "رقم السند غير متاح من وافق"}
                  </bdi>
                </td>
                <td className="p-3">
                  <bdi>{String(r.payment["date"] ?? "غير متاح")}</bdi>
                </td>
                <td className="p-3">{r.student.full_name}</td>
                <td className="p-3">
                  <bdi>{r.student.csmart_no ?? r.student.student_no ?? "غير متاح"}</bdi>
                </td>
                <td className="p-3">{receiptPayerName(r.payment) ?? "غير مسجل"}</td>
                <td className="max-w-80 whitespace-pre-line p-3">
                  {r.description || "لم يُرجع وافق بيانًا لهذا السند"}
                </td>
                <td className="p-3 tabular-nums">
                  <bdi>{String(r.payment["amount"] ?? "غير متاح")}</bdi>
                  <span className="block text-xs text-muted-foreground">
                    {r.payment["currency"] === "SAR"
                      ? "ريال سعودي"
                      : String(r.payment["currency"] ?? "")}
                  </span>
                </td>
                <td className="p-3">
                  <WafeqAccountDocuments
                    mode="receipts"
                    students={[
                      {
                        id: r.student.id,
                        name: r.student.full_name,
                        number: r.student.csmart_no ?? r.student.student_no,
                      },
                    ]}
                    paymentId={String(r.payment["id"])}
                    preferredConnectionId={r.connectionId}
                    label="عرض السند"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && !source.isFetching && !source.isError && (
        <p>
          {unavailable
            ? "لم تصل سندات مطابقة في القراءة المكتملة؛ توجد قراءات متعذرة أعلاه."
            : search
              ? "لا توجد سندات مطابقة للبحث."
              : "لم يُرجع وافق سندات للطلاب المصرح بهم."}
        </p>
      )}
    </div>
  );
}
