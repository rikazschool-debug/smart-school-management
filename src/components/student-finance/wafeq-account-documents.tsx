import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { LoadingState, ErrorState } from "@/components/states";
import {
  getWafeqStudentConnections,
  readWafeqStudentStatement,
  readWafeqStudentDocuments,
  readWafeqStudentDocumentDetail,
} from "@/lib/wafeq-phase2.functions";
import { p2Row, p2Rows } from "@/lib/wafeq-phase2";
import { wafeqStatementDateView, wafeqVisibleReference } from "@/lib/wafeq/statement";
import {
  officialReceipt,
  receiptPayerName,
  receiptMoney,
  receiptRemaining,
  statementExportRows,
  type OfficialStatementLine,
} from "@/lib/wafeq/official-documents";
import { exportPagePdf, exportXlsx, printPage } from "@/lib/export";
import { useSession } from "@/lib/session";
import { useWafeqReceiptNumber } from "./wafeq-receipt-number";
import { officialReceiptHtml, officialStatementHtml } from "./wafeq-official-docs";

export type AccountingStudent = {
  id: string;
  name: string;
  number?: string | null;
};
const kinds: Record<string, string> = {
  invoice: "فاتورة",
  payment: "سند قبض",
  credit: "إشعار دائن",
  adjustment: "قيد أو تسوية",
};
/** Same authorized GET-only source for every entry. Identity choices never supply financial values. */
export function WafeqAccountDocuments({
  students,
  mode = "statement",
  paymentId,
  label,
  preferredConnectionId,
}: {
  students: AccountingStudent[];
  mode?: "statement" | "receipts";
  paymentId?: string;
  label?: string;
  preferredConnectionId?: string;
}) {
  const { user, active } = useSession();
  const [open, setOpen] = useState(false),
    [studentId, setStudentId] = useState(students[0]?.id ?? ""),
    [connectionId, setConnectionId] = useState("");
  const [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [receiptId, setReceiptId] = useState(""),
    [fileError, setFileError] = useState("");
  const getConnections = useServerFn(getWafeqStudentConnections),
    readStatement = useServerFn(readWafeqStudentStatement),
    readDocuments = useServerFn(readWafeqStudentDocuments),
    readReceipt = useServerFn(readWafeqStudentDocumentDetail);
  const student = students.find((s) => s.id === studentId);
  const connections = useQuery({
    queryKey: ["wafeq", "account-doc-connections", user.id, active?.key, studentId],
    enabled: open && !!student,
    queryFn: () => getConnections({ data: { studentId } }),
    retry: false,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnWindowFocus: false,
  });
  const allowed = connections.data ?? [];
  const connection =
    allowed.find((c) => c.id === connectionId) ??
    (!connectionId && allowed.length === 1 ? allowed[0] : undefined);
  const base =
    connection && student
      ? { orgId: connection.orgId, connectionId: connection.id, studentId }
      : undefined;
  const source = useQuery({
    queryKey: [
      "wafeq",
      "account-doc-source-v4",
      user.id,
      active?.key,
      mode,
      studentId,
      connection?.id,
    ],
    enabled: open && !!base,
    queryFn: async () =>
      p2Row(
        JSON.parse(
          await (mode === "statement" ? readStatement : readDocuments)({
            data: base!,
          }),
        ),
      ),
    retry: false,
    staleTime: mode === "statement" ? 0 : 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnMount: mode === "statement" ? "always" : false,
    refetchOnWindowFocus: false,
  });
  const selectedReceipt = receiptId || paymentId || "";
  const receipts = p2Rows(source.data?.["payments"]);
  const receipt = useQuery({
    queryKey: [
      "wafeq",
      "account-doc-receipt-v3",
      user.id,
      active?.key,
      studentId,
      connection?.id,
      selectedReceipt,
    ],
    enabled: open && mode === "receipts" && !!base && !!selectedReceipt,
    queryFn: async () =>
      p2Row(
        JSON.parse(
          await readReceipt({
            data: { ...base!, kind: "payment", documentId: selectedReceipt },
          }),
        ),
      ),
    retry: false,
    staleTime: mode === "statement" ? 0 : 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnMount: mode === "statement" ? "always" : false,
    refetchOnWindowFocus: false,
  });
  const statement = source.data;
  const invalidPeriod = !!from && !!to && from > to;
  const view =
    mode === "statement" && statement && statement["status"] !== "incomplete" && !invalidPeriod
      ? wafeqStatementDateView(
          String(statement["opening"]),
          p2Rows(statement["lines"]).map((l) => ({
            id: String(l["id"]),
            date: String(l["date"]),
            kind: String(l["kind"]),
            reference: String(l["reference"] ?? ""),
            description: String(l["description"] ?? ""),
            debit: String(l["debit"]),
            credit: String(l["credit"]),
            balance: String(l["balance"]),
          })),
          from,
          to,
        )
      : null;
  const lines: OfficialStatementLine[] = (view?.lines ?? []).map((l) => ({
    date: l.date,
    kind: kinds[l.kind ?? "adjustment"] ?? kinds["adjustment"]!,
    reference: wafeqVisibleReference(l.reference),
    description: l.description || "لم يُرجع وافق بيانًا لهذه الحركة",
    debit: l.debit,
    credit: l.credit,
    balance: l.balance,
  }));
  const rawModel = receipt.data
    ? {
        ...officialReceipt(receipt.data, p2Rows(source.data?.["invoices"])),
        remaining: receiptRemaining(source.data),
      }
    : null;
  const sourceIdentity = p2Row(source.data?.["identity"]);
  const identity = {
    student: String(sourceIdentity["student"] ?? student?.name ?? ""),
    school: String(sourceIdentity["school"] ?? ""),
    studentNumber:
      sourceIdentity["studentNumber"] == null
        ? (student?.number ?? null)
        : String(sourceIdentity["studentNumber"]),
    guardianName:
      sourceIdentity["guardianName"] == null ? null : String(sourceIdentity["guardianName"]),
    guardianNotice:
      sourceIdentity["guardianNotice"] == null ? null : String(sourceIdentity["guardianNotice"]),
  };
  const title = `${mode === "statement" ? "كشف حساب وافق" : "سند قبض وافق"} — ${student?.name ?? ""}`;
  const statementHtml = () =>
    officialStatementHtml({
      ...identity,
      period: `${from || "من البداية"} — ${to || "حتى آخر حركة"}`,
      opening: view?.opening ?? "",
      closing: view?.closing ?? "",
      providerClosing: String(statement?.["providerClosing"] ?? ""),
      matched: statement?.["status"] === "matched",
      lines,
    });
  const officialNumber = useWafeqReceiptNumber(
    base ? { ...base, documentId: selectedReceipt } : undefined,
    open && mode === "receipts" && !!rawModel?.confirmed && !rawModel.number,
  );
  const model =
    rawModel && officialNumber.data
      ? {
          ...rawModel,
          number: officialNumber.data,
          missing: rawModel.missing.filter((key) => key !== "number"),
        }
      : rawModel;
  const receiptHtml = () =>
    officialReceiptHtml(
      officialNumber.isFetching && model
        ? { ...model, missing: model.missing.filter((key) => key !== "number") }
        : model!,
      identity,
    );
  const reset = () => {
    setFrom("");
    setTo("");
    setReceiptId("");
    setFileError("");
  };
  const files = (html: () => string, excel: () => void) => (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        onClick={() =>
          void exportPagePdf(title, html()).catch(() =>
            setFileError("تعذر تجهيز PDF من بيانات وافق"),
          )
        }
      >
        PDF
      </Button>
      <Button size="sm" variant="outline" onClick={excel}>
        Excel
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          try {
            printPage(title, html());
          } catch {
            setFileError("تعذر فتح الطباعة؛ اسمح بالنوافذ المنبثقة ثم أعد المحاولة.");
          }
        }}
      >
        طباعة
      </Button>
    </div>
  );
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={!students.length}
        onClick={() => {
          reset();
          setStudentId(students[0]?.id ?? "");
          setConnectionId(preferredConnectionId ?? "");
          setOpen(true);
        }}
      >
        {label ?? (mode === "statement" ? "كشف الحساب" : "سندات القبض من وافق")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-h-[92dvh] w-[96vw] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <p className="text-sm text-muted-foreground">
              المصدر الوحيد: وافق. تُقرأ البيانات عند فتح الكشف؛ لا تُستبدل بأرصدة أو سندات ركاز.
            </p>
          </DialogHeader>
          {students.length > 1 && (
            <label className="grid gap-2 text-sm">
              الطالب
              <select
                aria-label="طالب كشف وافق"
                className={selectCls("w-full")}
                value={studentId}
                onChange={(e) => {
                  setStudentId(e.target.value);
                  setConnectionId("");
                  reset();
                }}
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {connections.isPending ? (
            <LoadingState />
          ) : connections.error ? (
            <ErrorState
              message="تعذر قراءة الاتصالات المصرح بها؛ لا يوجد كشف محلي بديل."
              onRetry={() => void connections.refetch()}
            />
          ) : !allowed.length ? (
            <p role="alert">
              لا يوجد اتصال وافق متاح لهذا الطالب ضمن صلاحياتك؛ كشف الحساب والسندات غير متاحين.
            </p>
          ) : (
            <>
              <label className="grid gap-2 text-sm">
                اتصال وافق
                <select
                  aria-label="اتصال كشف وافق"
                  className={selectCls("w-full")}
                  value={connection?.id ?? ""}
                  onChange={(e) => {
                    setConnectionId(e.target.value);
                    reset();
                  }}
                >
                  <option value="">اختر الاتصال</option>
                  {allowed.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              {base && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={source.isFetching}
                  onClick={() => {
                    void source.refetch();
                    if (mode === "receipts" && selectedReceipt) {
                      void receipt.refetch();
                      if (!rawModel?.number) void officialNumber.refetch();
                    }
                  }}
                >
                  تحديث من وافق
                </Button>
              )}
              {base && source.isPending ? (
                <LoadingState />
              ) : source.error ? (
                <ErrorState
                  message="تعذرت قراءة وافق؛ لا يُعرض رصيد أو سند محلي بديل."
                  onRetry={() => void source.refetch()}
                />
              ) : source.data && mode === "statement" ? (
                <>
                  {statement?.["status"] === "incomplete" ? (
                    <p role="alert">
                      كشف وافق غير مكتمل؛ تعذر إثبات جميع الحركات أو نطاقها. لا يُعرض رصيد صفري
                      بديلًا.
                    </p>
                  ) : (
                    <>
                      <dl
                        aria-label="بيانات طالب كشف الحساب"
                        className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-3"
                      >
                        {[
                          ["اسم الطالب", identity.student],
                          ["رقم الطالب", identity.studentNumber],
                          ["اسم ولي الأمر", identity.guardianName],
                        ].map(([name, value]) => (
                          <div key={name}>
                            <dt className="text-xs text-muted-foreground">{name}</dt>
                            <dd className="mt-1 font-bold">
                              <bdi>{value ?? "غير متاح من السجل المصرح به"}</bdi>
                            </dd>
                          </div>
                        ))}
                      </dl>
                      {identity.guardianNotice && (
                        <p className="text-sm text-muted-foreground">{identity.guardianNotice}</p>
                      )}
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {[
                          ["افتتاحي الفترة", view?.opening],
                          ["ختامي الفترة", view?.closing],
                          ["رصيد مستندات وافق", statement?.["providerClosing"]],
                          ["دفعات غير مخصصة", statement?.["unallocated"]],
                        ].map(([name, value]) => (
                          <div key={String(name)} className="rounded-xl border bg-card p-3">
                            <p className="text-xs text-muted-foreground">{String(name)}</p>
                            <p className="mt-2 font-bold">
                              <bdi>{value == null ? "غير متاح" : String(value)}</bdi>
                            </p>
                          </div>
                        ))}
                      </div>
                      <p role={statement?.["status"] === "matched" ? "status" : "alert"}>
                        {statement?.["status"] === "matched"
                          ? "رصيد القيود مطابق لمستندات وافق."
                          : "يوجد فرق بين القيود ومستندات وافق؛ راجع الفرق قبل اعتماد الكشف."}
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <label className="grid gap-1 text-sm">
                          من تاريخ
                          <Input
                            aria-label="كشف وافق من تاريخ"
                            type="date"
                            value={from}
                            onChange={(e) => setFrom(e.target.value)}
                          />
                        </label>
                        <label className="grid gap-1 text-sm">
                          إلى تاريخ
                          <Input
                            aria-label="كشف وافق إلى تاريخ"
                            type="date"
                            value={to}
                            onChange={(e) => setTo(e.target.value)}
                          />
                        </label>
                      </div>
                      {invalidPeriod ? (
                        <p role="alert">بداية الفترة يجب ألا تكون بعد نهايتها.</p>
                      ) : (
                        view && (
                          <>
                            <div className="overflow-x-auto rounded-xl border">
                              <table className="w-full min-w-[800px] text-sm">
                                <thead className="bg-muted">
                                  <tr>
                                    {[
                                      "التاريخ",
                                      "الحركة",
                                      "رقم المستند",
                                      "البيان من وافق",
                                      "مدين",
                                      "دائن",
                                      "الرصيد",
                                    ].map((h) => (
                                      <th className="p-3 text-start" key={h}>
                                        {h}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {lines.map((l, index) => (
                                    <tr className="border-t" key={index}>
                                      <td className="p-3">
                                        <bdi>{l.date}</bdi>
                                      </td>
                                      <td className="p-3">{l.kind}</td>
                                      <td className="max-w-52 break-all p-3">
                                        <bdi>{l.reference || "غير متاح من وافق"}</bdi>
                                      </td>
                                      <td className="whitespace-pre-line p-3">{l.description}</td>
                                      {[l.debit, l.credit, l.balance].map((n, i) => (
                                        <td className="p-3 tabular-nums" key={i}>
                                          <bdi>{n}</bdi>
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            {!lines.length && <p>لا توجد حركات من وافق داخل الفترة المختارة.</p>}
                            {files(statementHtml, () =>
                              exportXlsx(
                                {
                                  title,
                                  note: `المصدر: وافق · رقم الطالب: ${identity.studentNumber ?? "غير متاح"} · اسم ولي الأمر: ${identity.guardianName ?? "غير متاح"}`,
                                  filters: [from, to].filter(Boolean),
                                },
                                [
                                  "التاريخ",
                                  "الحركة",
                                  "المستند",
                                  "البيان",
                                  "مدين",
                                  "دائن",
                                  "الرصيد",
                                ],
                                statementExportRows(lines),
                              ),
                            )}
                          </>
                        )
                      )}
                    </>
                  )}
                </>
              ) : source.data && mode === "receipts" ? (
                <>
                  {!!source.data["paymentError"] && (
                    <p role="alert">تعذر استكمال قراءة سندات وافق؛ ليست نتيجة فارغة مؤكدة.</p>
                  )}
                  {!!source.data["paymentScopeNotice"] && (
                    <p role="alert">توجد سندات لا يمكن إثبات نطاقها؛ لم تُعرض.</p>
                  )}
                  {!receipts.length && !source.data["paymentError"] && (
                    <p>
                      لم يُرجع وافق سندات يمكن إثبات ارتباطها بهذا الطالب؛ لا توجد سندات محلية
                      بديلة.
                    </p>
                  )}
                  {!!paymentId && !receipts.some((p) => p["id"] === paymentId) && (
                    <p role="alert">
                      سند وافق المطلوب غير متاح في القراءة المصرح بها؛ لا تُستخدم أرقام سندات ركاز
                      بدلًا منه.
                    </p>
                  )}
                  <div className="space-y-2">
                    {receipts.map((p) => (
                      <div
                        key={String(p["id"])}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                      >
                        <div>
                          <p>
                            سند وافق:{" "}
                            <bdi>
                              {wafeqVisibleReference(p["payment_number"]) ||
                                (p["id"] === selectedReceipt ? officialNumber.data : "") ||
                                "رقم السند غير متاح من وافق"}
                            </bdi>
                          </p>
                          <p className="text-sm">اسم المسدد: {receiptPayerName(p) ?? "غير مسجل"}</p>
                          <p className="text-sm text-muted-foreground">
                            <bdi>
                              {String(p["date"] ?? "غير متاح")} ·{" "}
                              {receiptMoney(p["amount"]) ?? "غير متاح"}
                            </bdi>
                            <span className="block text-xs">
                              {p["currency"] === "SAR" ? "ريال سعودي" : String(p["currency"] ?? "")}
                            </span>
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReceiptId(String(p["id"]))}
                        >
                          عرض سند وافق
                        </Button>
                      </div>
                    ))}
                  </div>
                  {receipt.isPending && !!selectedReceipt ? (
                    <LoadingState />
                  ) : receipt.error ? (
                    <ErrorState
                      message="تعذرت قراءة سند وافق؛ لا يوجد سند محلي بديل."
                      onRetry={() => void receipt.refetch()}
                    />
                  ) : (
                    model && (
                      <>
                        {!model.confirmed ? (
                          <p role="alert">بانتظار تأكيد وافق؛ لا يُتاح طبع سند مؤكد.</p>
                        ) : (
                          <>
                            {officialNumber.isFetching && (
                              <p role="status">جارٍ قراءة الرقم الرسمي للسند من وافق…</p>
                            )}
                            <div
                              data-testid="wafeq-receipt-preview"
                              className="overflow-x-auto rounded-xl border bg-card p-4"
                            >
                              <div
                                dangerouslySetInnerHTML={{
                                  __html: receiptHtml(),
                                }}
                              />
                            </div>
                            {!officialNumber.isFetching &&
                              !model.missing.length &&
                              files(receiptHtml, () =>
                                exportXlsx(
                                  { title, note: "المصدر: وافق", filters: [] },
                                  [
                                    "رقم السند",
                                    "التاريخ",
                                    "العميل",
                                    "طريقة السداد",
                                    "المبلغ",
                                    "العملة",
                                  ],
                                  [
                                    [
                                      model.number ?? "",
                                      model.date ?? "",
                                      model.customer ?? "",
                                      model.method ?? "",
                                      receiptMoney(model.amount) ?? "",
                                      model.currency === "SAR"
                                        ? "ريال سعودي"
                                        : (model.currency ?? ""),
                                    ],
                                  ],
                                ),
                              )}
                          </>
                        )}
                      </>
                    )
                  )}
                </>
              ) : null}
            </>
          )}
          {fileError && <p role="alert">{fileError}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
