import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SELECT } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import {
  simulateWafeqMultiInvoice,
  readWafeqMultiInvoiceSimulation,
  downloadWafeqStudentDocument,
  getWafeqScopedStudentReference,
  readWafeqStudentDocumentDetail,
  getWafeqStudentConnections,
  readWafeqStudentInvoiceDetail,
  previewWafeqMultiInvoice,
  readWafeqStudentDocuments,
  readWafeqStudentStatement,
  downloadWafeqStudentInvoice,
  simulateWafeqStudentCredit,
  lookupWafeqScopedStudent,
  saveWafeqScopedStudentReference,
} from "@/lib/wafeq-phase2.functions";
import { askText, ask } from "@/components/confirm";
import { p2Row, p2Rows, type P2Row } from "@/lib/wafeq-phase2";
import { prepareOfficialDocumentPrint } from "@/lib/official-document-print";
import { printPage, exportPagePdf, exportXlsx } from "@/lib/export";
import { supabase } from "@/integrations/supabase/client";
const db = supabase as unknown as {
  from: (t: string) => {
    select: (c: string) => {
      eq: (
        k: string,
        v: string,
      ) => { maybeSingle: () => Promise<{ data: unknown; error: unknown }> };
    };
  };
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
};
import {
  officialReceipt,
  receiptPayerName,
  receiptRemaining,
  statementExportRows,
  type OfficialStatementLine,
} from "@/lib/wafeq/official-documents";
import { officialReceiptHtml, officialStatementHtml } from "./wafeq-official-docs";
import { documentAmounts, DOCUMENT_STATUS } from "@/lib/wafeq-documents";
import { useSession } from "@/lib/session";
import { receiptNumberFromPdf } from "@/lib/wafeq/receipt-number";
import { wafeqStatementDateView, wafeqVisibleReference } from "@/lib/wafeq/statement";
type Discount = { kind: "fixed" | "percent"; value: string };
type Edit = {
  obligationId: string;
  quantity: string;
  unitAmount: string;
  eligible: boolean;
  discount?: Discount;
};
export function wafeqTaxRateText(value: unknown) {
  const rate = Number(value);
  if (!Number.isFinite(rate)) return "غير متحققة";
  return `${String(rate > 0 && rate <= 1 ? rate * 100 : rate)}%`;
}
function obligationLabel(obligation: { kind: string; price_snapshot?: P2Row }) {
  if (obligation.kind === "tuition") return "رسوم دراسية";
  if (obligation.kind === "transport") return "نقل";
  return String(p2Row(obligation.price_snapshot)["name"] ?? "رسم إضافي");
}
export function WafeqStudentInvoices({
  studentId,
  obligations,
}: {
  studentId: string;
  obligations: {
    id: string;
    kind: string;
    term: number;
    price_snapshot?: P2Row;
  }[];
}) {
  const client = useQueryClient(),
    { user, active } = useSession();
  const simulateDraft = useServerFn(simulateWafeqMultiInvoice),
    readDraft = useServerFn(readWafeqMultiInvoiceSimulation),
    downloadOther = useServerFn(downloadWafeqStudentDocument);
  const otherDetail = useServerFn(readWafeqStudentDocumentDetail),
    getReference = useServerFn(getWafeqScopedStudentReference),
    readStatement = useServerFn(readWafeqStudentStatement);
  const [otherView, setOtherView] = useState<P2Row>();
  const detail = useServerFn(readWafeqStudentInvoiceDetail),
    get = useServerFn(getWafeqStudentConnections),
    preview = useServerFn(previewWafeqMultiInvoice),
    read = useServerFn(readWafeqStudentDocuments),
    download = useServerFn(downloadWafeqStudentInvoice),
    credit = useServerFn(simulateWafeqStudentCredit),
    lookup = useServerFn(lookupWafeqScopedStudent),
    refSave = useServerFn(saveWafeqScopedStudentReference);
  const connections = useQuery({
    queryKey: ["wafeq", "student-connections", user.id, active?.key, studentId],
    queryFn: () => get({ data: { studentId } }),
    retry: false,
  });
  const [open, setOpen] = useState(false),
    [connection, setConnection] = useState(""),
    [selectedIds, setSelectedIds] = useState<string[]>([]),
    [edits, setEdits] = useState<Edit[]>([]),
    [invoiceKind, setInvoiceKind] = useState<"none" | "fixed" | "percent">("none"),
    [invoiceValue, setInvoiceValue] = useState("0");
  const [result, setResult] = useState<P2Row>(),
    [documents, setDocuments] = useState<P2Row>(),
    [statement, setStatement] = useState<P2Row>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [view, setView] = useState<P2Row>(),
    [file, setFile] = useState<{ base64: string; filename: string }>();
  const [reference, setReference] = useState(false),
    [number, setNumber] = useState(""),
    [address, setAddress] = useState("");
  const [statementFrom, setStatementFrom] = useState(""),
    [statementTo, setStatementTo] = useState("");
  const [rikazReceipt, setRikazReceipt] = useState<{
    html: string;
    title: string;
    confirmed: boolean;
    printReady: boolean;
  }>();
  const who = useQuery({
    queryKey: ["wafeq", "student-doc-identity", user.id, active?.key, studentId],
    enabled: open,
    queryFn: async () => {
      const r = await db
        .from("students")
        .select("full_name,student_no,csmart_no,schools(name)")
        .eq("id", studentId)
        .maybeSingle();
      if (r.error) throw r.error;
      const d = r.data as Record<string, unknown> | null;
      return {
        student: String(d?.["full_name"] ?? ""),
        studentNumber: (d?.["csmart_no"] ?? d?.["student_no"] ?? null) as string | null,
        school: String((d?.["schools"] as Record<string, unknown> | null)?.["name"] ?? ""),
      };
    },
    retry: false,
  });
  const [printDocument, setPrintDocument] = useState<{
    file: typeof file;
    html: string;
  }>();
  useEffect(() => {
    let stopped = false;
    setPrintDocument(undefined);
    if (file)
      void prepareOfficialDocumentPrint(file.base64)
        .then((html) => {
          if (!stopped) setPrintDocument({ file, html });
        })
        .catch(() => {
          if (!stopped)
            setError("تعذر تجهيز الطباعة الكاملة؛ يمكنك تحميل المستند الرسمي دون تغيير بياناته.");
        });
    return () => {
      stopped = true;
    };
  }, [file]);
  const action = useMutation({
    mutationFn: (work: () => Promise<void>) => work(),
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر قراءة وافق"),
  });
  const connectionRows = Array.isArray(connections.data) ? connections.data : [];
  const selected = connectionRows.find((c) => c.id === connection),
    base = selected ? { orgId: selected.orgId, connectionId: selected.id, studentId } : undefined;
  const clear = () => {
    setOtherView(undefined);
    setNumber("");
    setAddress("");
    setResult(undefined);
    setDocuments(undefined);
    setStatement(undefined);
    setFile(undefined);
    setRikazReceipt(undefined);
    setView(undefined);
    setEdits([]);
    setSelectedIds([]);
    setInvoiceKind("none");
    setError("");
    setNotice("");
    setReference(false);
  };
  if (!connectionRows.length) return null;
  const canPreview = selected?.canPreview === true,
    canDiscount = selected?.canDiscount === true,
    canReference = selected?.canReference === true;
  const run = (work: () => Promise<void>) => {
    setError("");
    setNotice("");
    setFile(undefined);
    action.mutate(work);
  };
  const payload = p2Row(result?.["payload"]),
    lines = p2Rows(result?.["lines"]),
    totals = p2Row(result?.["totals"]);
  const statementPeriodInvalid = !!statementFrom && !!statementTo && statementFrom > statementTo;
  const statementView =
    statement && statement["status"] !== "incomplete" && !statementPeriodInvalid
      ? wafeqStatementDateView(
          String(statement["opening"]),
          p2Rows(statement["lines"]).map((line) => ({
            id: String(line["id"]),
            date: String(line["date"]),
            kind: String(line["kind"] ?? "adjustment"),
            reference: line["reference"] == null ? null : String(line["reference"]),
            description: String(line["description"] ?? ""),
            debit: String(line["debit"]),
            credit: String(line["credit"]),
            balance: String(line["balance"]),
          })),
          statementFrom,
          statementTo,
        )
      : null;
  const statementReasons: Record<string, string> = {
    statement_documents_unavailable: "تعذر قراءة مستندات الرصيد",
    statement_payments_unavailable: "تعذر قراءة المدفوعات",
    statement_credits_unavailable: "تعذر قراءة الإشعارات الدائنة",
    statement_payment_scope_incomplete: "بعض المدفوعات خارج النطاق المثبت",
    statement_branch_scope_incomplete: "بعض القيود خارج الفروع المصرح بها",
    statement_contact_scope_incomplete: "بعض القيود لا تخص الطالب",
    statement_invoice_balance_unverified: "رصيد فاتورة غير مكتمل",
    provider_journal_total_differs: "رصيد القيود يختلف عن رصيد مستندات وافق",
  };
  const movementLabels: Record<string, string> = {
    invoice: "فاتورة",
    payment: "سند قبض",
    credit: "إشعار دائن",
    adjustment: "قيد أو تسوية",
  };
  const editLine = (line: P2Row, value: Partial<Edit>) => {
    const id = String(line["sourceId"]);
    const old = edits.find((e) => e.obligationId === id) ?? {
      obligationId: id,
      quantity: String(line["quantity"]),
      unitAmount: String(line["unit_amount"]),
      eligible: line["eligible"] !== false,
    };
    setEdits([...edits.filter((e) => e.obligationId !== id), { ...old, ...value }]);
    setNotice("تغيّرت الخيارات؛ حدّث المعاينة قبل الاعتماد على الإجماليات");
  };
  const fileUrl = () => {
    if (!file) return "";
    const bytes = Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return url;
  };
  const printFile = () => {
    if (!file || printDocument?.file !== file) return;
    try {
      printPage(file.filename, printDocument.html);
    } catch {
      setError("تعذر فتح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة ثم أعد المحاولة.");
    }
  };
  const officialLines = (): OfficialStatementLine[] =>
    (statementView?.lines ?? []).map((line) => ({
      date: line.date,
      kind: movementLabels[line.kind ?? "adjustment"] ?? "قيد أو تسوية",
      reference: wafeqVisibleReference(line.reference),
      description: line.description || "",
      debit: line.debit,
      credit: line.credit,
      balance: line.balance,
    }));
  const statementIdentity = p2Row(statement?.["identity"]);
  const statementTitle = `كشف حساب وافق — ${who.data?.student ?? ""}`;
  const statementDoc = () =>
    officialStatementHtml({
      school: who.data?.school ?? "",
      student: who.data?.student ?? "",
      studentNumber:
        statementIdentity["studentNumber"] == null
          ? (who.data?.studentNumber ?? null)
          : String(statementIdentity["studentNumber"]),
      guardianName:
        statementIdentity["guardianName"] == null
          ? null
          : String(statementIdentity["guardianName"]),
      guardianNotice:
        statementIdentity["guardianNotice"] == null
          ? null
          : String(statementIdentity["guardianNotice"]),
      period: `${statementFrom || "من البداية"} — ${statementTo || "حتى آخر حركة"}`,
      opening: statementView?.opening ?? "",
      closing: statementView?.closing ?? "",
      providerClosing: String(statement?.["providerClosing"] ?? ""),
      matched: statement?.["status"] === "matched",
      lines: officialLines(),
    });
  const openRikazReceipt = async (paymentId: string) => {
    if (!base) return;
    const detail = p2Row(
      JSON.parse(
        await otherDetail({
          data: { ...base, kind: "payment", documentId: paymentId },
        }),
      ),
    );
    let model = {
      ...officialReceipt(detail, p2Rows(documents?.["invoices"]), null),
      remaining: receiptRemaining(documents),
    };
    if (model.confirmed && !model.number) {
      const number = await client.fetchQuery({
        queryKey: [
          "wafeq",
          "receipt-number",
          user.id,
          active?.key,
          studentId,
          base.connectionId,
          paymentId,
        ],
        staleTime: 30 * 60_000,
        gcTime: 60 * 60_000,
        retry: false,
        queryFn: async () =>
          receiptNumberFromPdf(
            (
              await downloadOther({
                data: { ...base, kind: "payment", documentId: paymentId },
              })
            ).base64,
          ),
      });
      if (number)
        model = {
          ...model,
          number,
          missing: model.missing.filter((key) => key !== "number"),
        };
    }
    setRikazReceipt({
      html: officialReceiptHtml(model, {
        school: who.data?.school ?? "",
        student: who.data?.student ?? "",
        studentNumber: who.data?.studentNumber ?? null,
      }),
      title: `سند قبض ${model.number ?? ""}`,
      confirmed: model.confirmed,
      printReady: model.confirmed && !model.missing.length,
    });
  };
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          clear();
          setConnection(connectionRows[0]?.id ?? "");
          setOpen(true);
        }}
      >
        {connectionRows.some((c) => c.canPreview) ? "إرسال الفاتورة إلى وافق" : "عرض مستندات وافق"}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) clear();
        }}
      >
        <DialogContent dir="rtl" className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>معاينة الفاتورة وقراءة مستندات وافق</DialogTitle>
          </DialogHeader>
          <p className="rounded-lg bg-muted p-3 text-sm">
            المرحلة الثانية — قراءة ومعاينة فقط، دون إنشاء أو اعتماد أو سداد. ولي الأمر والطالب لا
            يريان المسودات.
          </p>
          <label className="grid gap-1">
            الاتصال
            <select
              className={SELECT}
              disabled={action.isPending}
              value={connection}
              onChange={(e) => {
                clear();
                setConnection(e.target.value);
              }}
            >
              {connectionRows.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {canReference && (
            <section className="space-y-2 rounded border p-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={!base || action.isPending}
                  onClick={() =>
                    run(async () => {
                      if (!base) return;
                      if (reference) {
                        setReference(false);
                        return;
                      }
                      const ref = await getReference({ data: base });
                      setNumber(String(ref.number));
                      setAddress(String(ref.address));
                      setNotice(`${ref.numberSource}؛ ${ref.addressSource}`);
                      setReference(true);
                    })
                  }
                >
                  مرجع الطالب والمطابقة
                </Button>
                <Button
                  variant="outline"
                  disabled={!base || action.isPending}
                  onClick={() =>
                    run(async () => {
                      if (!base) return;
                      const r = await lookup({
                        data: { ...base, save: false },
                      });
                      setNotice(r.reason);
                    })
                  }
                >
                  معاينة مطابقة هذا الطالب
                </Button>
                <Button
                  variant="outline"
                  disabled={!base || action.isPending}
                  onClick={() =>
                    run(async () => {
                      if (!base || !(await ask("حفظ الربط المتحقق لهذا الطالب دون تعديل وافق؟")))
                        return;
                      const r = await lookup({ data: { ...base, save: true } });
                      setNotice(r.reason);
                    })
                  }
                >
                  حفظ الربط المتحقق للطالب
                </Button>
              </div>
              {reference && (
                <form
                  className="grid gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(async () => {
                      if (
                        !base ||
                        !(await ask("حفظ مرجع ثابت وفريد لهذا الطالب؟ لا يمكن إعادة ترقيمه."))
                      )
                        return;
                      await refSave({ data: { ...base, number, address } });
                      setReference(false);
                      setNotice("حُفظ المرجع محليًا دون إنشاء عميل في وافق");
                    });
                  }}
                >
                  <label>
                    رقم الطالب النصي
                    <Input
                      required
                      dir="ltr"
                      pattern="[A-Za-z0-9-]{1,40}"
                      disabled
                      value={number}
                      onChange={(e) => setNumber(e.target.value)}
                    />
                  </label>
                  <label>
                    عنوان الطالب
                    <Input
                      maxLength={1000}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </label>
                  <Button disabled={action.isPending}>حفظ مرجع الطالب</Button>
                </form>
              )}
            </section>
          )}
          {canPreview && (
            <section className="space-y-3 rounded border p-3">
              <h3 className="font-bold">بنود الفاتورة من استحقاقات ركاز</h3>
              <p className="text-xs text-muted-foreground">
                اختر استحقاقات الطالب من الفرع والعام والفصل نفسيهما. الكمية والسعر يجب أن يحافظا
                على مبلغ المصدر المعتمد؛ الخصم معاينة فقط بحسب صلاحيتك، وليس دفعة أو رصيدًا دائنًا.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {obligations.map((o) => (
                  <label key={o.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={
                        action.isPending ||
                        (!selectedIds.includes(o.id) && selectedIds.length >= 10)
                      }
                      checked={selectedIds.includes(o.id)}
                      onChange={(e) => {
                        setSelectedIds(
                          e.target.checked
                            ? [...selectedIds, o.id]
                            : selectedIds.filter((id) => id !== o.id),
                        );
                        setResult(undefined);
                        setEdits([]);
                      }}
                    />
                    {obligationLabel(o)} — الفصل {o.term}
                  </label>
                ))}
              </div>
              {canDiscount && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label>
                    نوع خصم الفاتورة
                    <select
                      className={SELECT}
                      value={invoiceKind}
                      disabled={action.isPending}
                      onChange={(e) => {
                        setInvoiceKind(e.target.value as typeof invoiceKind);
                        setNotice("حدّث المعاينة لإظهار أثر الخصم");
                      }}
                    >
                      <option value="none">دون خصم إضافي</option>
                      <option value="fixed">خصم ثابت</option>
                      <option value="percent">خصم نسبي</option>
                    </select>
                  </label>
                  {invoiceKind !== "none" && (
                    <label>
                      قيمة خصم الفاتورة
                      <Input
                        inputMode="decimal"
                        value={invoiceValue}
                        disabled={action.isPending}
                        onChange={(e) => {
                          setInvoiceValue(e.target.value);
                          setNotice("حدّث المعاينة لإظهار أثر الخصم");
                        }}
                      />
                    </label>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!base || !selectedIds.length || action.isPending}
                  onClick={() =>
                    run(async () => {
                      if (base) {
                        const r = p2Row(
                          JSON.parse(
                            await preview({
                              data: {
                                ...base,
                                obligationIds: selectedIds,
                                edits,
                                ...(invoiceKind !== "none"
                                  ? {
                                      invoiceDiscount: {
                                        kind: invoiceKind,
                                        value: invoiceValue,
                                      },
                                    }
                                  : {}),
                              },
                            }),
                          ),
                        );
                        setResult(r);
                      }
                    })
                  }
                >
                  معاينة مسودة الفاتورة
                </Button>
                <Button
                  variant="outline"
                  disabled={!base || !selectedIds.length || action.isPending}
                  onClick={() =>
                    run(async () => {
                      if (
                        !base ||
                        !(await ask(
                          "محاكاة إنشاء مسودة وحفظ نتيجتها المعزولة، دون إنشاء فاتورة في وافق؟",
                        ))
                      )
                        return;
                      const r = p2Row(
                        JSON.parse(
                          await simulateDraft({
                            data: {
                              ...base,
                              obligationIds: selectedIds,
                              edits,
                              ...(invoiceKind !== "none"
                                ? {
                                    invoiceDiscount: {
                                      kind: invoiceKind,
                                      value: invoiceValue,
                                    },
                                  }
                                : {}),
                            },
                          }),
                        ),
                      );
                      setNotice(
                        r["replayed"]
                          ? "استُرجعت مسودة المحاكاة نفسها؛ لم تُنشأ فاتورة في وافق"
                          : "حُفظت مسودة محاكاة معزولة؛ لم تُنشأ فاتورة في وافق",
                      );
                    })
                  }
                >
                  محاكاة حفظ المسودة
                </Button>
                <Button
                  variant="outline"
                  disabled={!base || !selectedIds.length || action.isPending}
                  onClick={() =>
                    run(async () => {
                      if (!base) return;
                      const r = JSON.parse(
                        await readDraft({
                          data: { ...base, obligationIds: selectedIds },
                        }),
                      );
                      setNotice(
                        r
                          ? "استُرجعت مسودة المحاكاة المحفوظة دون إعادة إنشاء"
                          : "لا توجد مسودة محاكاة محفوظة لهذه البنود",
                      );
                    })
                  }
                >
                  استرجاع مسودة المحاكاة
                </Button>
                <Button disabled>إرسال المسودة — غير مصرح في هذه المرحلة</Button>
              </div>
              {result && (
                <section className="space-y-3">
                  {Array.isArray(result["deferredFields"]) &&
                    result["deferredFields"].length > 0 && (
                      <p className="text-sm text-muted-foreground">
                        حقول وافق المؤجلة: {result["deferredFields"].map(String).join("، ")}. لا
                        تمنع المعاينة؛ ضوابط المصدر والإرسال تبقى ملزمة.
                      </p>
                    )}
                  <p>
                    الطالب: {String(result["studentName"])} · رقم الطالب:{" "}
                    <bdi>{String(result["studentNumber"])}</bdi>
                  </p>
                  <p>
                    الفرع: {String(result["branchName"])} · العام: {String(result["yearName"])} ·
                    الفصل: {String(result["term"])} · العملة: {String(payload["currency"])}
                  </p>
                  <p>
                    الإصدار: {String(payload["invoice_date"])} · الاستحقاق:{" "}
                    {String(payload["invoice_due_date"])} · الحالة: مسودة معاينة
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1050px] text-sm">
                      <thead>
                        <tr>
                          {[
                            "البند",
                            "الكمية",
                            "سعر ركاز",
                            "الأصل",
                            "الخصم",
                            "الصافي",
                            "الضريبة",
                            "الإجمالي",
                          ].map((l) => (
                            <th className="p-2 text-start" key={l}>
                              {l}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((l, index) => {
                          const edit = edits.find((e) => e.obligationId === l["sourceId"]);
                          return (
                            <tr className="border-t align-top" key={String(l["sourceId"])}>
                              <td className="whitespace-pre-line p-2">
                                {String(l["description"])}
                                {canDiscount && (
                                  <label className="mt-2 flex gap-1">
                                    <input
                                      type="checkbox"
                                      checked={edit?.eligible ?? l["eligible"] !== false}
                                      disabled={action.isPending}
                                      onChange={(e) =>
                                        editLine(l, {
                                          eligible: e.target.checked,
                                        })
                                      }
                                    />
                                    مستحق لخصم الفاتورة
                                  </label>
                                )}
                              </td>
                              <td className="p-2">
                                <Input
                                  className="w-20"
                                  aria-label={`كمية البند ${index + 1}`}
                                  value={edit?.quantity ?? String(l["quantity"])}
                                  disabled={action.isPending}
                                  onChange={(e) => editLine(l, { quantity: e.target.value })}
                                />
                              </td>
                              <td className="p-2">
                                <Input
                                  className="w-24"
                                  aria-label={`سعر البند ${index + 1}`}
                                  value={edit?.unitAmount ?? String(l["unit_amount"])}
                                  disabled={action.isPending}
                                  onChange={(e) => editLine(l, { unitAmount: e.target.value })}
                                />
                              </td>
                              <td className="p-2">{String(l["gross"])}</td>
                              <td className="p-2">
                                {String(l["discount_amount"])}
                                {canDiscount && (
                                  <>
                                    <select
                                      aria-label={`نوع خصم البند ${index + 1}`}
                                      className={SELECT}
                                      disabled={action.isPending}
                                      value={edit?.discount?.kind ?? "none"}
                                      onChange={(e) => {
                                        const next = {
                                          ...(edit ?? {
                                            obligationId: String(l["sourceId"]),
                                            quantity: String(l["quantity"]),
                                            unitAmount: String(l["unit_amount"]),
                                            eligible: l["eligible"] !== false,
                                          }),
                                        };
                                        if (e.target.value === "none") delete next.discount;
                                        else
                                          next.discount = {
                                            kind: e.target.value as "fixed" | "percent",
                                            value: "0",
                                          };
                                        setEdits([
                                          ...edits.filter((x) => x.obligationId !== l["sourceId"]),
                                          next,
                                        ]);
                                        setNotice("حدّث المعاينة لإظهار أثر الخصم");
                                      }}
                                    >
                                      <option value="none">دون خصم بند إضافي</option>
                                      <option value="fixed">ثابت</option>
                                      <option value="percent">نسبي</option>
                                    </select>
                                    {edit?.discount && (
                                      <Input
                                        aria-label={`قيمة خصم البند ${index + 1}`}
                                        disabled={action.isPending}
                                        value={edit.discount.value}
                                        onChange={(e) =>
                                          editLine(l, {
                                            discount: {
                                              ...edit.discount!,
                                              value: e.target.value,
                                            },
                                          })
                                        }
                                      />
                                    )}
                                  </>
                                )}
                              </td>
                              <td className="p-2">{String(l["net"])}</td>
                              <td className="p-2">
                                {String(l["tax"])} ·{" "}
                                {l["rate"] == null ? "غير متحققة" : wafeqTaxRateText(l["rate"])}
                                {l["tax_exemption_reason"] ? (
                                  <p>{String(l["tax_exemption_reason"])}</p>
                                ) : null}
                              </td>
                              <td className="p-2">{String(l["total"])}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[
                      ["gross", "الأصل"],
                      ["savedDiscount", "خصم ركاز المسجل"],
                      ["extraDiscount", "الخصم الإضافي بالمعاينة"],
                      ["subtotal", "الصافي دون الضريبة"],
                      ["tax", "الضريبة"],
                      ["total", "الإجمالي"],
                    ].map(([k, label]) => (
                      <div className="rounded border p-2" key={k}>
                        <dt>{label}</dt>
                        <dd>{String(totals[k!])}</dd>
                      </div>
                    ))}
                  </dl>
                  {Array.isArray(result["blockers"]) &&
                    result["blockers"].map((b, i) => (
                      <p role="alert" className="text-destructive" key={i}>
                        {String(b)}
                      </p>
                    ))}
                </section>
              )}
            </section>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!base || action.isPending}
              onClick={() =>
                run(async () => {
                  if (base) setDocuments(p2Row(JSON.parse(await read({ data: base }))));
                })
              }
            >
              تحديث الحالة والمستندات
            </Button>
            <Button
              variant="outline"
              disabled={!base || action.isPending}
              onClick={() =>
                run(async () => {
                  if (base) setStatement(p2Row(JSON.parse(await readStatement({ data: base }))));
                })
              }
            >
              كشف حساب وافق
            </Button>
          </div>
          {action.isPending && <LoadingState />}
          {error && <ErrorState message={error} />}
          {notice && <p role="status">{notice}</p>}
          {statement && (
            <section className="space-y-3 rounded border p-3" aria-label="كشف حساب الطالب في وافق">
              <h3 className="font-bold">كشف حساب وافق من القيود والمستندات الرسمية</h3>
              {statement["status"] === "incomplete" ? (
                <p role="alert">
                  غير مكتمل:{" "}
                  {Array.isArray(statement["reasons"])
                    ? statement["reasons"]
                        .map((reason) => statementReasons[String(reason)] ?? String(reason))
                        .join("، ")
                    : "تعذر إثبات اكتمال الحركات"}
                  ؛ لا يُعرض رصيد صفري بديلًا.
                </p>
              ) : (
                <>
                  <dl
                    aria-label="بيانات طالب كشف الحساب"
                    className="grid gap-2 rounded border p-3 sm:grid-cols-3"
                  >
                    {[
                      ["اسم الطالب", statementIdentity["student"] ?? who.data?.student],
                      ["رقم الطالب", statementIdentity["studentNumber"] ?? who.data?.studentNumber],
                      ["اسم ولي الأمر", statementIdentity["guardianName"]],
                    ].map(([label, value]) => (
                      <div key={String(label)}>
                        <dt className="text-xs text-muted-foreground">{String(label)}</dt>
                        <dd className="font-bold">
                          <bdi>{String(value ?? "غير متاح من السجل المصرح به")}</bdi>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {!!statementIdentity["guardianNotice"] && (
                    <p className="text-sm text-muted-foreground">
                      {String(statementIdentity["guardianNotice"])}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    حالة المطابقة محاسبية ومستقلة عن حالة المزامنة. آخر قراءة ناجحة للرصيد:{" "}
                    {statement["lastBalanceReadAt"]
                      ? new Date(String(statement["lastBalanceReadAt"])).toLocaleString(
                          "ar-SA-u-nu-latn",
                          {
                            timeZone: "Asia/Riyadh",
                          },
                        )
                      : "غير متاح"}
                    .
                  </p>
                  <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {[
                      ["الرصيد الافتتاحي", statement["opening"]],
                      ["الرصيد الختامي للقيود", statement["closing"]],
                      ["رصيد مستندات وافق", statement["providerClosing"]],
                      ["إجمالي المستحق", statement["totalDue"]],
                      ["الدفعات غير المخصصة", statement["unallocated"]],
                    ].map(([label, value]) => (
                      <div className="rounded border p-2" key={String(label)}>
                        <dt className="text-xs text-muted-foreground">{String(label)}</dt>
                        <dd className="font-bold tabular-nums">{String(value ?? "غير متاح")}</dd>
                      </div>
                    ))}
                  </dl>
                  <p
                    role={statement["status"] === "matched" ? "status" : "alert"}
                    className={
                      statement["status"] === "matched" ? "text-primary" : "text-destructive"
                    }
                  >
                    {statement["status"] === "matched"
                      ? "الرصيد الختامي مطابق لرصيد مستندات وافق."
                      : "غير مطابق: رصيد القيود يختلف عن رصيد مستندات وافق؛ راجع الفرق ولا تعتمد الكشف."}
                  </p>
                  <div className="flex flex-wrap items-end gap-2 rounded border bg-muted/30 p-2">
                    <label className="grid gap-1 text-xs">
                      من تاريخ
                      <Input
                        type="date"
                        aria-label="كشف وافق من تاريخ"
                        value={statementFrom}
                        onChange={(event) => setStatementFrom(event.target.value)}
                      />
                    </label>
                    <label className="grid gap-1 text-xs">
                      إلى تاريخ
                      <Input
                        type="date"
                        aria-label="كشف وافق إلى تاريخ"
                        value={statementTo}
                        onChange={(event) => setStatementTo(event.target.value)}
                      />
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={!statementFrom && !statementTo}
                      onClick={() => {
                        setStatementFrom("");
                        setStatementTo("");
                      }}
                    >
                      كل الفترة
                    </Button>
                  </div>
                  {statementPeriodInvalid ? (
                    <p role="alert">بداية الفترة يجب ألا تكون بعد نهايتها.</p>
                  ) : (
                    statementView && (
                      <>
                        <p className="text-xs">
                          الفترة: {statementFrom || "من البداية"} — {statementTo || "حتى آخر حركة"}{" "}
                          · افتتاحي الفترة {statementView.opening} · ختامي الفترة{" "}
                          {statementView.closing}. لا تُرشّح حقول العام أو الفصل دون مرجع رسمي مثبت
                          في القيد.
                        </p>
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[850px] text-sm">
                            <thead>
                              <tr>
                                {[
                                  "التاريخ",
                                  "نوع الحركة",
                                  "رقم المستند",
                                  "البيان",
                                  "مدين",
                                  "دائن",
                                  "الرصيد المتحرك",
                                ].map((label) => (
                                  <th className="p-2 text-start" key={label}>
                                    {label}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {statementView.lines.map((line) => (
                                <tr className="border-t" key={line.id}>
                                  <td className="p-2" dir="ltr">
                                    {line.date}
                                  </td>
                                  <td className="p-2">
                                    {movementLabels[line.kind ?? "adjustment"] ?? "قيد أو تسوية"}
                                  </td>
                                  <td className="max-w-52 break-all p-2">
                                    <bdi>
                                      {wafeqVisibleReference(line.reference) || "غير متاح من وافق"}
                                    </bdi>
                                  </td>
                                  <td className="whitespace-pre-line p-2">
                                    {line.description || "لم يُرجع وافق بيانًا لهذه الحركة"}
                                  </td>
                                  <td className="p-2">{line.debit}</td>
                                  <td className="p-2">{line.credit}</td>
                                  <td className="p-2 font-semibold">{line.balance}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {!statementView.lines.length && (
                            <p className="p-3 text-center text-sm text-muted-foreground">
                              لا توجد حركات داخل هذه الفترة؛ الرصيد الختامي هو الرصيد الافتتاحي
                              نفسه.
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            onClick={() =>
                              void exportPagePdf(statementTitle, statementDoc()).catch(() =>
                                setError("تعذر تجهيز ملف PDF للكشف"),
                              )
                            }
                          >
                            PDF بتصميم ركاز
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              exportXlsx(
                                {
                                  title: statementTitle,
                                  school: who.data?.school,
                                  filters: [
                                    `${statementFrom || "من البداية"} — ${statementTo || "حتى آخر حركة"}`,
                                  ],
                                  note: `رقم الطالب: ${statementIdentity["studentNumber"] ?? who.data?.studentNumber ?? "—"} · اسم ولي الأمر: ${statementIdentity["guardianName"] ?? "غير متاح"} · الافتتاحي ${statementView.opening} · الختامي ${statementView.closing} · العملة SAR · المصدر: وافق`,
                                },
                                [
                                  "التاريخ",
                                  "نوع الحركة",
                                  "المرجع",
                                  "البيان",
                                  "مدين",
                                  "دائن",
                                  "الرصيد",
                                ],
                                statementExportRows(officialLines()),
                              )
                            }
                          >
                            Excel
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              try {
                                printPage(statementTitle, statementDoc());
                              } catch {
                                setError(
                                  "تعذر فتح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة ثم أعد المحاولة.",
                                );
                              }
                            }}
                          >
                            طباعة بتصميم ركاز
                          </Button>
                        </div>
                      </>
                    )
                  )}
                </>
              )}
            </section>
          )}
          {documents && (
            <section className="space-y-3">
              <h3 className="font-bold">المستندات المقروءة من وافق</h3>
              {!!documents["paymentError"] && (
                <p role="alert">{String(documents["paymentError"])}</p>
              )}
              {!!documents["paymentScopeNotice"] && (
                <p role="status">{String(documents["paymentScopeNotice"])}</p>
              )}
              {!!documents["creditError"] && <p role="alert">{String(documents["creditError"])}</p>}
              {!!documents["branchScopeNotice"] && (
                <p role="status">{String(documents["branchScopeNotice"])}</p>
              )}
              {!p2Rows(documents["invoices"]).length && (
                <p>لا توجد فواتير مسموح بعرضها لهذا الطالب</p>
              )}
              {p2Rows(documents["invoices"]).map((i) => (
                <div className="space-y-2 rounded border p-3 text-sm" key={String(i["id"])}>
                  <p>
                    الفاتورة {String(i["invoice_number"] ?? "بلا رقم")} ·{" "}
                    {DOCUMENT_STATUS[String(i["status"])] ?? "غير متحقق"} · الإجمالي{" "}
                    {String(i["amount"])} · المدفوع {String(documentAmounts(i).paid ?? "غير متحقق")}{" "}
                    · المتبقي {String(i["balance"] ?? "غير متاح")}
                  </p>
                  <p>
                    الإصدار {String(i["invoice_date"] ?? "غير متاح")} · الاستحقاق{" "}
                    {String(i["invoice_due_date"] ?? "غير متاح")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={action.isPending || !base}
                      onClick={() =>
                        run(async () => {
                          if (base)
                            setView(
                              p2Row(
                                JSON.parse(
                                  await detail({
                                    data: {
                                      ...base,
                                      invoiceId: String(i["id"]),
                                    },
                                  }),
                                ),
                              ),
                            );
                        })
                      }
                    >
                      عرض الفاتورة
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={action.isPending || !base}
                      onClick={() =>
                        run(async () => {
                          if (base)
                            setFile(
                              await download({
                                data: { ...base, invoiceId: String(i["id"]) },
                              }),
                            );
                        })
                      }
                    >
                      تجهيز النسخة الرسمية
                    </Button>
                    {canDiscount && ["SENT", "FINALIZED"].includes(String(i["status"])) && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={action.isPending || !base}
                        onClick={() =>
                          run(async () => {
                            if (!base) return;
                            const lineIndexText = await askText(
                              "رقم البند الأصلي للإشعار الدائن (يبدأ من 1)",
                              { required: true },
                            );
                            if (!lineIndexText || !/^[1-9][0-9]*$/.test(lineIndexText)) return;
                            const amount = await askText(
                              "مبلغ الإشعار الدائن على أساس ضريبة الأصل للمحاكاة فقط",
                              { required: true },
                            );
                            if (!amount) return;
                            const reason = await askText("سبب الخصم اللاحق", {
                              required: true,
                            });
                            if (
                              !reason ||
                              !(await ask(
                                "محاكاة إشعار دائن مرتبط بالأصل دون تعديل أو إرسال إلى وافق؟",
                              ))
                            )
                              return;
                            const date = new Intl.DateTimeFormat("en-CA", {
                              timeZone: "Asia/Riyadh",
                              year: "numeric",
                              month: "2-digit",
                              day: "2-digit",
                            }).format(new Date());
                            const r = await credit({
                              data: {
                                ...base,
                                invoiceId: String(i["id"]),
                                lineIndex: Number(lineIndexText) - 1,
                                amount,
                                reason,
                                date,
                              },
                            });
                            setNotice(
                              r.outcome === "succeeded"
                                ? "نجحت المحاكاة فقط؛ لم يُنشأ إشعار في وافق ولم تُعدّل الفاتورة الأصلية"
                                : "تعذر إكمال المحاكاة",
                            );
                          })
                        }
                      >
                        محاكاة إشعار دائن مرتبط
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              {view && (
                <section className="rounded border p-3">
                  <h4 className="font-bold">بنود الفاتورة {String(view["invoice_number"])}</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr>
                          {["الوصف", "الكمية", "السعر", "الخصم", "الضريبة", "الإجمالي"].map((t) => (
                            <th className="p-2 text-start" key={t}>
                              {t}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {p2Rows(view["line_items"]).map((l, n) => (
                          <tr className="border-t" key={n}>
                            {[
                              l["description"],
                              l["quantity"],
                              l["unit_amount"],
                              l["discount_amount"] ??
                                (l["discount"] == null ? undefined : `${String(l["discount"])}%`),
                              l["tax_amount"],
                              l["line_amount"] ?? l["amount"],
                            ].map((v, j) => (
                              <td className="p-2 whitespace-pre-line" key={j}>
                                {String(v ?? "غير متاح")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p>
                    المستندات المرتبطة:{" "}
                    {p2Rows(documents["credits"])
                      .filter(
                        (c) =>
                          c["invoice"] === view["id"] ||
                          p2Rows(c["invoices"]).some((x) => x["id"] === view["id"]),
                      )
                      .map((c) => String(c["credit_note_number"]))
                      .join("، ") || "لم تُرجع القراءة روابط مؤكدة"}
                  </p>
                </section>
              )}
              {p2Rows(documents["credits"]).map((c) => (
                <div className="rounded border p-3" key={String(c["id"])}>
                  <p>
                    إشعار دائن {String(c["credit_note_number"] ?? "")} ·{" "}
                    {DOCUMENT_STATUS[String(c["status"])] ?? "غير متحقق"} · {String(c["amount"])}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={action.isPending || !base}
                    onClick={() =>
                      run(async () => {
                        if (base)
                          setOtherView({
                            ...p2Row(
                              JSON.parse(
                                await otherDetail({
                                  data: {
                                    ...base,
                                    kind: "credit",
                                    documentId: String(c["id"]),
                                  },
                                }),
                              ),
                            ),
                            displayKind: "credit",
                          });
                      })
                    }
                  >
                    عرض الإشعار الدائن
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={action.isPending || !base}
                    onClick={() =>
                      run(async () => {
                        if (base)
                          setFile(
                            await downloadOther({
                              data: {
                                ...base,
                                kind: "credit",
                                documentId: String(c["id"]),
                              },
                            }),
                          );
                      })
                    }
                  >
                    تجهيز نسخة الإشعار الرسمية
                  </Button>
                </div>
              ))}
              <h4 className="font-bold">سندات وافق المرتبطة بفواتير الطالب</h4>
              {!p2Rows(documents["payments"]).length && !documents["paymentError"] && (
                <p>لا توجد سندات يمكن إثبات نطاقها في هذه القراءة</p>
              )}
              {p2Rows(documents["payments"]).map((p) => (
                <div className="rounded border p-3" key={String(p["id"])}>
                  <p>
                    السند{" "}
                    {wafeqVisibleReference(p["payment_number"]) || "رقم السند غير متاح من وافق"} ·
                    التاريخ {String(p["date"])} · المبلغ <bdi>{String(p["amount"])}</bdi>
                    <span className="block text-xs">
                      {p["currency"] === "SAR" ? "ريال سعودي" : String(p["currency"] ?? "")}
                    </span>{" "}
                    · {p["journal"] ? "له قيد في وافق" : "لم يُرجع وافق قيدًا"}
                  </p>
                  <p className="my-2 text-base">
                    اسم المسدد: <strong>{receiptPayerName(p) ?? "غير مسجل"}</strong>
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={action.isPending || !base}
                    onClick={() =>
                      run(async () => {
                        if (base)
                          setOtherView({
                            ...p2Row(
                              JSON.parse(
                                await otherDetail({
                                  data: {
                                    ...base,
                                    kind: "payment",
                                    documentId: String(p["id"]),
                                  },
                                }),
                              ),
                            ),
                            displayKind: "payment",
                          });
                      })
                    }
                  >
                    عرض سند وافق
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={action.isPending || !base}
                    onClick={() => run(() => openRikazReceipt(String(p["id"])))}
                  >
                    سند القبض بتصميم ركاز
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={action.isPending || !base}
                    onClick={() =>
                      run(async () => {
                        if (base)
                          setFile(
                            await downloadOther({
                              data: {
                                ...base,
                                kind: "payment",
                                documentId: String(p["id"]),
                              },
                            }),
                          );
                      })
                    }
                  >
                    تجهيز نسخة السند الرسمية
                  </Button>
                </div>
              ))}
              {rikazReceipt && (
                <section
                  className="space-y-2 rounded border p-3"
                  aria-label="سند القبض بتصميم ركاز"
                >
                  {!rikazReceipt.confirmed && (
                    <p role="alert">بانتظار تأكيد وافق؛ رقم سند وافق فارغ إلى أن يتأكد.</p>
                  )}
                  <div
                    data-testid="official-receipt-preview"
                    className="overflow-x-auto rounded-lg border bg-background p-3"
                  >
                    <div
                      className="min-w-[640px]"
                      dangerouslySetInnerHTML={{ __html: rikazReceipt.html }}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={!rikazReceipt.printReady}
                      onClick={() =>
                        void exportPagePdf(rikazReceipt.title, rikazReceipt.html).catch(() =>
                          setError("تعذر تجهيز ملف PDF للسند"),
                        )
                      }
                    >
                      PDF
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!rikazReceipt.printReady}
                      onClick={() => {
                        try {
                          printPage(rikazReceipt.title, rikazReceipt.html);
                        } catch {
                          setError(
                            "تعذر فتح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة ثم أعد المحاولة.",
                          );
                        }
                      }}
                    >
                      طباعة
                    </Button>
                  </div>
                </section>
              )}
              {otherView && (
                <section className="rounded border p-3">
                  <h4 className="font-bold">
                    تفاصيل {otherView["displayKind"] === "credit" ? "الإشعار الدائن" : "سند وافق"}
                  </h4>
                  {otherView["displayKind"] === "payment" && (
                    <p className="my-2 text-base">
                      اسم المسدد: <strong>{receiptPayerName(otherView) ?? "غير مسجل"}</strong>
                    </p>
                  )}
                  <p>
                    المرجع{" "}
                    {wafeqVisibleReference(
                      otherView["credit_note_number"] ?? otherView["payment_number"],
                    ) || "غير متاح من وافق"}{" "}
                    · التاريخ {String(otherView["credit_note_date"] ?? otherView["date"])} ·
                    الإجمالي {String(otherView["amount"])} · الحالة{" "}
                    {String(
                      otherView["status"] ??
                        (otherView["journal"] ? "له قيد في وافق" : "لم يُرجع وافق قيدًا"),
                    )}
                  </p>
                  {p2Rows(otherView["line_items"]).map((line, n) => (
                    <p key={n}>
                      {String(line["description"])} · الكمية {String(line["quantity"])} · السعر{" "}
                      {String(line["unit_amount"])} · الضريبة{" "}
                      {String(line["tax_amount"] ?? "غير متاحة")}
                    </p>
                  ))}
                  {p2Rows(otherView["invoice_payments"]).map((allocation, n) => (
                    <p key={n}>
                      الفاتورة{" "}
                      <bdi>
                        {wafeqVisibleReference(
                          p2Row(allocation["invoice"])["invoice_number"] ??
                            p2Rows(documents["invoices"]).find(
                              (i) =>
                                i["id"] ===
                                (p2Row(allocation["invoice"])["id"] ?? allocation["invoice"]),
                            )?.["invoice_number"],
                        ) || "غير متاح من وافق"}
                      </bdi>{" "}
                      · المبلغ {String(allocation["amount"])}
                    </p>
                  ))}
                  <p className="mt-2 text-xs text-muted-foreground">
                    يُجلب الملف الرسمي من وافق فقط عند توفره، ولا تُنشأ نسخة محلية بديلة.
                  </p>
                </section>
              )}
              {file && (
                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      const url = fileUrl();
                      if (!url) return;
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = file.filename;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                    }}
                  >
                    تحميل المستند الرسمي
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      const url = fileUrl();
                      if (url) window.open(url, "_blank", "noopener");
                    }}
                  >
                    عرض النسخة الرسمية
                  </Button>
                  <Button
                    variant="outline"
                    disabled={printDocument?.file !== file}
                    onClick={printFile}
                  >
                    طباعة النسخة الرسمية
                  </Button>
                </div>
              )}
            </section>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
