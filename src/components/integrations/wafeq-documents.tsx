import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Eye, MoreHorizontal, Printer } from "lucide-react";
import { toast } from "sonner";
import {
  getWafeqDocuments,
  inspectWafeqDocumentBranch,
  proposeWafeqDocumentScope,
  decideWafeqDocumentScope,
} from "@/lib/wafeq-documents.functions";
import { WafeqOfficialDocument, type OfficialAction } from "./wafeq-official-document";
import {
  documentRow,
  documentRows,
  documentAmounts,
  documentId,
  DOCUMENT_STATUS,
  type DocumentRow,
} from "@/lib/wafeq-documents";
import {
  DOCUMENT_TYPES as TYPES,
  documentNumber as number,
  documentDate as date,
  filterDocuments,
  documentExportRows,
  reconciliationLabel,
  paidPercent,
  relatedDocuments,
  type RegisterFilters,
} from "@/lib/wafeq-document-register";
import { WAFEQ_LOGO, type WafeqFilters } from "@/lib/wafeq-model";
import { wafeqNames } from "@/lib/wafeq-display";
import { WafeqDetailPanel, WafeqSection } from "./wafeq-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErrorState, LoadingState } from "@/components/states";
import { askText, ask } from "@/components/confirm";
import { exportXlsx } from "@/lib/export";
const str = (v: unknown) => (v == null || v === "" ? "غير متاح" : String(v));
const status = (d: DocumentRow) =>
  DOCUMENT_STATUS[String(d["status"])] ??
  (d["resource"] === "payments" ? "دفعة مسجلة" : "غير متحققة");
const statusClass = (d: DocumentRow) =>
  d["status"] === "PAID"
    ? "bg-success/10 text-success"
    : ["VOID", "VOIDED", "CANCELLED"].includes(String(d["status"]))
      ? "bg-destructive/10 text-destructive"
      : "bg-primary/10 text-primary";
export function WafeqDocumentDetails({ document: d }: { document: DocumentRow }) {
  const a = documentAmounts(d),
    recon = documentRow(d["reconciliation"]),
    evidence = documentRow(d["_branch_evidence"]);
  const payment = d["resource"] === "payments",
    invoice = d["resource"] === "invoices",
    percentage = paidPercent(d);
  const fields = (items: [string, unknown][]) => (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 break-words font-medium">
            <bdi>{str(value)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
  const metrics = payment
    ? [
        ["مبلغ السداد", a.total],
        ["المخصص للفواتير", recon["allocated"]],
        ["غير المخصص", recon["unallocated"]],
      ]
    : invoice
      ? [
          ["قبل الضريبة", a.net],
          ["الخصم", d["discount_amount"]],
          ["الضريبة", a.tax],
          ["الإجمالي", a.total],
          ["المسدد", a.paid],
          ["المتبقي", a.balance],
        ]
      : [["قيمة الإشعار", a.total], ...(a.tax !== null ? [["الضريبة", a.tax]] : [])];
  return (
    <div className="min-w-0 space-y-3" dir="rtl">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">
            {TYPES[String(d["resource"])] ?? "مستند"} · {date(d) || "تاريخ غير متاح"}
          </p>
          <h3 className="mt-1 break-words text-base font-semibold">
            <bdi>{number(d)}</bdi>
          </h3>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusClass(d)}`}>
          {status(d)}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {metrics.map(([label, value]) => (
          <div
            key={String(label)}
            className={`min-w-0 rounded-lg border p-3 ${label === "المتبقي" ? "border-primary/30 bg-primary/5" : "bg-muted/20"}`}
          >
            <dt className="text-xs text-muted-foreground">{String(label)}</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums">
              <bdi>{str(value)}</bdi>
              <span className="ms-1 text-xs font-normal text-muted-foreground">ريال</span>
            </dd>
          </div>
        ))}
      </dl>
      {percentage !== null && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span>نسبة السداد</span>
            <bdi>{percentage}%</bdi>
          </div>
          <div
            role="progressbar"
            aria-label="نسبة سداد الفاتورة"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percentage}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full bg-primary" style={{ width: `${percentage}%` }} />
          </div>
        </div>
      )}
      {a.issues.map((issue) => (
        <p role="alert" key={issue} className="text-sm text-destructive">
          {issue}
        </p>
      ))}
      <div className="rounded-lg border bg-muted/20 p-3">
        {fields([
          ["الطالب", d["studentName"]],
          ["رقم الطالب", d["studentNumber"]],
          ...(d["studentSchool"] && d["studentSchool"] === d["displaySchool"]
            ? [["المدرسة ونطاق العرض المعتمد", d["displaySchool"]] as [string, unknown]]
            : ([["مدرسة الطالب", d["studentSchool"]]] as [string, unknown][])),
        ])}
      </div>
      <WafeqDetailPanel
        title={
          payment
            ? "تفاصيل السداد والتخصيص"
            : invoice
              ? "البنود والضريبة"
              : "الإشعار والمستند المرتبط"
        }
      >
        <div className="space-y-3">
          {fields(
            payment
              ? [
                  [
                    "حساب السداد",
                    documentRow(d["account"])["account_code"]
                      ? `${documentRow(d["account"])["account_code"]} — ${wafeqNames(documentRow(d["account"])).primary || "غير متاح"}`
                      : wafeqNames(documentRow(d["account"])).primary,
                  ],
                  ["مرجع السداد", d["reference"]],
                ]
              : invoice
                ? [["المرجع اليدوي", d["reference"]]]
                : [
                    ["سبب الإشعار", d["reason"] ?? d["notes"]],
                    ["المستند المرتبط", documentId(d["invoice"] ?? d["original_invoice"]) || null],
                  ],
          )}
          {documentRows(d["line_items"]).length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <caption className="sr-only">بنود المستند</caption>
                <thead>
                  <tr>
                    {[
                      "الخدمة / البيان",
                      "رمز الخدمة",
                      "حساب الإيرادات",
                      "الكمية",
                      "سعر الوحدة",
                      "الخصم",
                      "الضريبة",
                      "إجمالي البند",
                    ].map((l) => (
                      <th className="bg-muted/30 p-2 text-start" key={l}>
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {documentRows(d["line_items"]).map((l, n) => (
                    <tr key={n} className="border-t">
                      {[
                        l["description"],
                        l["serviceCode"],
                        [l["accountCode"], l["accountLabel"]].filter(Boolean).join(" — ") || null,
                        l["quantity"],
                        l["unit_amount"],
                        l["discount"],
                        l["tax_amount"],
                        l["line_amount"] ?? l["amount"],
                      ].map((v, k) => (
                        <td key={k} className="p-2">
                          <bdi>{str(v)}</bdi>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-muted/30 font-semibold">
                    <td colSpan={6} className="p-2">
                      إجمالي المستند
                    </td>
                    <td className="p-2">{str(a.tax)}</td>
                    <td className="p-2">{str(a.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {documentRows(d["invoice_payments"]).length > 0 && (
            <table className="w-full text-sm">
              <caption className="sr-only">تخصيصات السداد</caption>
              <thead>
                <tr>
                  <th className="p-2 text-start">الفاتورة</th>
                  <th className="p-2 text-start">المبلغ المخصص</th>
                </tr>
              </thead>
              <tbody>
                {documentRows(d["invoice_payments"]).map((p, n) => (
                  <tr key={n} className="border-t">
                    <td className="break-words p-2">
                      <bdi>
                        {str(
                          documentRows(d["allocationInvoices"]).find(
                            (i) => i["id"] === documentId(p["invoice"]),
                          )?.["number"] ?? "فاتورة مرتبطة",
                        )}
                      </bdi>
                    </td>
                    <td className="p-2">{str(p["amount"])} ريال</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </WafeqDetailPanel>
      <WafeqDetailPanel title="المطابقة ومصدر المستند">
        <div className="space-y-3">
          <p
            className={
              recon["state"] === "matched" ? "text-sm text-success" : "text-sm text-destructive"
            }
          >
            {recon["state"] === "matched"
              ? "المبالغ وتخصيصات الدفعات متسقة"
              : "تحتاج مراجعة المطابقة"}
          </p>
          {fields(
            invoice
              ? [
                  ["إجمالي الفاتورة في وافق", a.total],
                  ["إجمالي التخصيصات", recon["allocated"]],
                  ["المسدد", a.paid],
                  ["المتبقي", a.balance],
                ]
              : payment
                ? [
                    ["إجمالي الدفعة", a.total],
                    ["مجموع التخصيصات", recon["allocated"]],
                    ["غير المخصص", recon["unallocated"]],
                  ]
                : [["قيمة المستند", a.total]],
          )}
          {fields([
            ["المصدر", d["origin"] ?? "غير محدد"],
            ["الفرع المحاسبي الأصلي", d["accountingBranchName"] ?? "غير مثبت"],
            ["نطاق العرض المعتمد", d["displaySchool"]],
            [
              "مصدر تحديد الفرع",
              evidence["source"] === "document"
                ? "المستند"
                : evidence["source"] === "journal"
                  ? "القيد المرتبط"
                  : d["_display_source"] === "approved_display_scope"
                    ? "اعتماد نطاق عرض فقط — لا يحدد الفرع الأصلي"
                    : "تحتاج مراجعة الفرع",
            ],
          ])}
          <p className="text-xs text-muted-foreground">
            اعتماد نطاق العرض لا يثبت الفرع المحاسبي أو منشأ المستند في وافق، ولا يعدّل أرصدة
            الطلاب.
          </p>
          {Array.isArray(recon["issues"]) &&
            recon["issues"].map((v, n) => (
              <p key={n} className="text-sm text-destructive">
                {String(v)}
              </p>
            ))}
          {recon["state"] === "needs_review" && (
            <p className="text-xs text-muted-foreground">
              راجع تخصيصات السداد وهوية الطالب والمستند الأصلي قبل اتخاذ أي إجراء؛ لا تُرسل عملية
              مالية لمعالجة فرق غير مثبت.
            </p>
          )}
        </div>
      </WafeqDetailPanel>
      <WafeqDetailPanel title="معرفات المستند والأدلة">
        <div>
          {fields([
            ["معرف المستند", d["id"]],
            ["معرف القيد", documentId(d["journal"])],
            ["آخر قراءة", d["syncedAt"]],
          ])}
        </div>
      </WafeqDetailPanel>
    </div>
  );
}
const FILTER_KEYS = {
  query: "wf_doc_q",
  type: "wf_doc_type",
  school: "wf_doc_school",
  student: "wf_doc_student",
  status: "wf_doc_status",
  from: "wf_doc_from",
  to: "wf_doc_to",
  reconciliation: "wf_doc_reconciliation",
  scope: "wf_doc_scope",
  sort: "wf_doc_sort",
} as const;
export function WafeqDocuments({
  orgId,
  connectionId,
  filters,
  onFilters,
  onDirty,
}: {
  orgId: string;
  connectionId: string;
  onDirty?: ((dirty: boolean) => void) | undefined;
  filters?: WafeqFilters | undefined;
  onFilters?: ((value: Record<string, string>) => void) | undefined;
}) {
  const proposeScope = useServerFn(proposeWafeqDocumentScope),
    decideScope = useServerFn(decideWafeqDocumentScope);
  const get = useServerFn(getWafeqDocuments),
    inspect = useServerFn(inspectWafeqDocumentBranch),
    cache = useQueryClient();
  const key = ["wafeq", orgId, connectionId, "documents"],
    base = { orgId, connectionId };
  const q = useQuery({
    queryKey: key,
    queryFn: async () => documentRow(JSON.parse(await get({ data: base }))),
    retry: false,
  });
  const [localFilters, setLocalFilters] = useState<RegisterFilters>({}),
    [selected, setSelected] = useState<DocumentRow>(),
    [initialAction, setInitialAction] = useState<OfficialAction>();
  const f: RegisterFilters = filters
    ? Object.fromEntries(Object.entries(FILTER_KEYS).map(([k, v]) => [k, filters[v] ?? ""]))
    : localFilters;
  const set = (name: keyof RegisterFilters, value: string) =>
    onFilters
      ? onFilters({ [FILTER_KEYS[name]]: value })
      : setLocalFilters((p) => ({ ...p, [name]: value }));
  const docs = documentRows(q.data?.["documents"]),
    shown = filterDocuments(docs, f);
  useEffect(() => {
    setSelected(undefined);
    setInitialAction(undefined);
  }, [orgId, connectionId]);
  useEffect(() => {
    if (q.isError) setSelected(undefined);
    else if (q.data && selected)
      setSelected(
        documentRows(q.data["documents"]).find(
          (d) => d["id"] === selected["id"] && d["resource"] === selected["resource"],
        ),
      );
  }, [q.data, q.isError]);
  const select = (d: DocumentRow, action?: OfficialAction) => {
    setSelected(d);
    setInitialAction(action);
  };
  const m = useMutation({
    mutationFn: async (work: () => Promise<void>) => work(),
    onSuccess: () => void cache.invalidateQueries({ queryKey: ["wafeq", orgId] }),
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "تعذر الإجراء", {
        duration: 5000,
        closeButton: true,
      }),
  });
  const exporting = useMutation({
    mutationFn: async () => {
      const fresh = await q.refetch({ throwOnError: true }),
        rows = filterDocuments(documentRows(fresh.data?.["documents"]), f);
      if (!rows.length) throw new Error("لا توجد مستندات متاحة للتصدير ضمن صلاحيتك الحالية");
      await exportXlsx(
        {
          title: "المستندات المقروءة من وافق",
          filters: Object.entries(f)
            .filter(([, v]) => !!v)
            .map(
              ([k, v]) =>
                `${({ query: "البحث", type: "النوع", school: "المدرسة", student: "الطالب", status: "الحالة", from: "من", to: "إلى", reconciliation: "المطابقة", scope: "النطاق", sort: "الفرز" } as Record<string, string>)[k]}: ${v}`,
            ),
        },
        [
          "الطالب",
          "رقم الطالب",
          "المستند",
          "المرجع",
          "التاريخ",
          "الإجمالي",
          "الضريبة",
          "المسدد",
          "المتبقي",
          "النوع",
          "المدرسة",
          "الحالة",
          "المطابقة",
        ],
        documentExportRows(rows),
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "تعذر التصدير"),
  });
  const [proposal, setProposal] = useState<DocumentRow>(),
    [school, setSchool] = useState(""),
    [reason, setReason] = useState("");
  // Opening a dialog is not an edit; closing or saving discards its transient draft.
  useEffect(() => {
    if (!proposal) onDirty?.(false);
  }, [proposal, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  useEffect(() => {
    const open = (event: Event) => {
      const detail = documentRow((event as CustomEvent).detail);
      if (detail["connectionId"] !== connectionId) return;
      const d = docs.find((d) => d["id"] === detail["id"] && d["resource"] === detail["resource"]);
      if (!d) {
        toast.warning("المستند غير متاح ضمن النطاق الحالي؛ حدّث قائمة المستندات");
        return;
      }
      select(d);
    };
    window.addEventListener("wafeq-document-open", open);
    return () => window.removeEventListener("wafeq-document-open", open);
  }, [connectionId, q.data]);
  const propose = async (d: DocumentRow) => {
    await proposeScope({
      data: {
        ...base,
        resource: d["resource"] as "invoices" | "payments" | "credit_notes" | "debit_notes",
        documentId: String(d["id"]),
        schoolId: school,
        reason,
      },
    });
    setProposal(undefined);
    toast.success("حُفظ الاقتراح دون اعتماد أو تعديل الأصل");
  };
  const decide = async (d: DocumentRow, approve: boolean) => {
    if (
      !(await ask(
        approve
          ? "اعتماد نطاق العرض في ركاز فقط؟ لا يحدد ذلك الفرع الأصلي في وافق."
          : "رفض اقتراح نطاق العرض؟",
      ))
    )
      return;
    const reason = await askText("سبب قرار مراجعة نطاق العرض", {
      required: true,
    });
    if (!reason) return;
    await decideScope({
      data: {
        ...base,
        resource: d["resource"] as "invoices" | "payments" | "credit_notes" | "debit_notes",
        documentId: String(d["id"]),
        approve,
        reason,
      },
    });
    toast.success("سُجل القرار في التدقيق دون تغيير الأرصدة أو وافق");
  };
  const actions = (d: DocumentRow) => (
    <div className="flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={() => select(d)}>
        عرض تفاصيل المستند
      </Button>
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" aria-label={`إجراءات المستند ${number(d)}`}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {d["resource"] !== "debit_notes" && !!d["studentId"] && !!d["_display_branch"] && (
            <>
              <DropdownMenuItem onSelect={() => select(d, "view")}>
                <Eye className="size-4" />
                عرض الأصل
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => select(d, "download")}>
                <Download className="size-4" />
                تحميل PDF
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => select(d, "print")}>
                <Printer className="size-4" />
                طباعة الأصل
              </DropdownMenuItem>
            </>
          )}
          {q.data?.["owner"] === true &&
            d["resource"] !== "debit_notes" &&
            !d["_accounting_branch"] && (
              <DropdownMenuItem
                disabled={m.isPending}
                onSelect={() =>
                  m.mutate(async () => {
                    const r = await inspect({
                      data: {
                        ...base,
                        resource: d["resource"] as "invoices" | "payments" | "credit_notes",
                        documentId: String(d["id"]),
                      },
                    });
                    toast[r.evidence.branchId ? "success" : "warning"](r.evidence.reason);
                    select({
                      ...d,
                      _branch_evidence: r.evidence,
                      _accounting_branch: r.evidence.branchId,
                    });
                  })
                }
              >
                فحص دليل الفرع من وافق
              </DropdownMenuItem>
            )}
          {!d["_display_branch"] && q.data?.["canPropose"] === true && (
            <DropdownMenuItem
              disabled={m.isPending}
              onSelect={() => {
                setProposal(d);
                setSchool("");
                setReason("");
              }}
            >
              اقتراح نطاق العرض
            </DropdownMenuItem>
          )}
          {documentRow(d["review"])["state"] === "proposed" && q.data?.["canApprove"] === true && (
            <>
              <DropdownMenuItem
                disabled={m.isPending}
                onSelect={() => m.mutate(() => decide(d, true))}
              >
                اعتماد نطاق العرض
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={m.isPending}
                onSelect={() => m.mutate(() => decide(d, false))}
              >
                رفض الاقتراح
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
  const options = (key: string, label: string) => [
    ...new Map(docs.filter((d) => !!d[key]).map((d) => [String(d[key]), str(d[label])])).entries(),
  ];
  const pick = (name: keyof RegisterFilters, label: string, values: [string, string][]) => (
    <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
      {label}
      <select
        className={`${SELECT} w-full`}
        value={f[name] ?? ""}
        onChange={(e) => set(name, e.target.value)}
      >
        <option value="">الكل</option>
        {values.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div id="wafeq-document-register" dir="rtl">
      <WafeqSection
        defaultOpen
        title="المستندات والمطابقة العكسية"
        description="مستندات وافق الأصلية، دون إنشاء استحقاق أو تحصيل محلي"
      >
        {!!q.data?.["journalNotice"] && (
          <p role="alert" className="text-sm text-warning-foreground">
            {String(q.data["journalNotice"])}
          </p>
        )}
        {q.isPending ? (
          <LoadingState />
        ) : q.isError ? (
          <ErrorState
            message="تعذر قراءة المستندات؛ تحقق من صلاحية الاتصال والمراجعة"
            onRetry={() => void q.refetch()}
          />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {[
                ["المستندات", shown.length],
                ["الفواتير", shown.filter((d) => d["resource"] === "invoices").length],
                ["الدفعات", shown.filter((d) => d["resource"] === "payments").length],
                ["مراجعة الفرع", shown.filter((d) => !d["_display_branch"]).length],
                [
                  "فروقات المطابقة",
                  shown.filter((d) => documentRow(d["reconciliation"])["state"] === "needs_review")
                    .length,
                ],
              ].map(([label, n]) => (
                <div key={label} className="rounded-lg border bg-muted/20 p-2">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 text-lg font-bold">{n}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <Input
                aria-label="بحث المستندات"
                placeholder="الطالب أو الرقم أو المرجع"
                value={f.query ?? ""}
                onChange={(e) => set("query", e.target.value)}
              />
              <select
                className={SELECT}
                aria-label="تصفية المستندات"
                value={f.type ?? ""}
                onChange={(e) => set("type", e.target.value)}
              >
                <option value="">جميع المستندات</option>
                <option value="review">مستندات تحتاج مراجعة الفرع</option>
                {Object.entries(TYPES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <Button variant="outline" disabled={q.isFetching} onClick={() => void q.refetch()}>
                تحديث العرض
              </Button>
            </div>
            <WafeqDetailPanel title="الفلاتر والفرز" className="mt-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {pick("school", "المدرسة", options("_display_school", "displaySchool"))}
                {pick("student", "الطالب", options("studentId", "studentName"))}
                {pick("status", "حالة المستند", [
                  ...new Map(
                    docs.map((d) => [String(d["status"] ?? "recorded"), status(d)]),
                  ).entries(),
                ])}
                <label className="grid gap-1 text-xs text-muted-foreground">
                  من تاريخ
                  <Input
                    type="date"
                    value={f.from ?? ""}
                    onChange={(e) => set("from", e.target.value)}
                  />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  إلى تاريخ
                  <Input
                    type="date"
                    value={f.to ?? ""}
                    onChange={(e) => set("to", e.target.value)}
                  />
                </label>
                {pick("reconciliation", "حالة المطابقة", [
                  ["matched", "مطابقة"],
                  ["needs_review", "تحتاج مراجعة"],
                  ["unknown", "لم تتحقق"],
                ])}
                {pick("scope", "نطاق العرض", [
                  ["approved", "اعتماد عرض محفوظ"],
                  ["accounting", "فرع محاسبي مثبت"],
                  ["unresolved", "تحتاج مراجعة الفرع"],
                ])}
                {pick("sort", "ترتيب المستندات", [
                  ["newest", "الأحدث"],
                  ["oldest", "الأقدم"],
                  ["number", "رقم المستند"],
                  ["amount", "الإجمالي الأعلى"],
                ])}
              </div>
              <Button
                className="mt-3"
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (onFilters)
                    onFilters(Object.fromEntries(Object.values(FILTER_KEYS).map((k) => [k, ""])));
                  else setLocalFilters({});
                }}
              >
                مسح الفلاتر
              </Button>
            </WafeqDetailPanel>
            <div className="my-3 flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                disabled={!shown.length || exporting.isPending}
                onClick={() => exporting.mutate()}
              >
                تصدير المستندات المعروضة
              </Button>
              {q.data?.["canPropose"] === true && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setProposal({ resource: "invoices", id: "" });
                    setSchool("");
                    setReason("");
                  }}
                >
                  اقتراح نطاق لمستند معلوم
                </Button>
              )}
              <span className="text-xs text-muted-foreground">
                {shown.length} مستندًا ضمن الفلاتر والصلاحية الحالية
              </span>
            </div>
            <p className="mb-3 text-xs text-muted-foreground">
              اعتماد نطاق العرض لا يثبت الفرع المحاسبي أو المنشأ. حقول السداد والمتبقي غير المنطبقة
              على الدفعات تظهر بشرطة.
            </p>
            <div className="hidden overflow-x-auto rounded-lg border md:block">
              <table className="w-full text-xs">
                <caption className="sr-only">المستندات المقروءة من وافق</caption>
                <thead className="bg-muted/30">
                  <tr>
                    {[
                      "المستند والطالب",
                      "المدرسة والتاريخ",
                      "الإجمالي",
                      "المسدد",
                      "المتبقي",
                      "الحالة والمطابقة",
                      "الإجراءات",
                    ].map((l) => (
                      <th key={l} className="p-3 text-start">
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((d) => {
                    const a = documentAmounts(d);
                    return (
                      <tr key={`${d["resource"]}:${d["id"]}`} className="border-t">
                        <td className="max-w-64 break-words p-3">
                          <p className="font-semibold">
                            <bdi>{number(d)}</bdi>
                          </p>
                          <p className="mt-1">
                            {TYPES[String(d["resource"])]} · {str(d["studentName"])}
                          </p>
                          <bdi className="text-muted-foreground">{str(d["studentNumber"])}</bdi>
                        </td>
                        <td className="max-w-48 p-3">
                          {str(d["displaySchool"])}
                          <p className="mt-1 text-muted-foreground">
                            <bdi>{date(d)}</bdi>
                          </p>
                        </td>
                        <td className="p-3 tabular-nums">{str(a.total)}</td>
                        <td className="p-3 tabular-nums">
                          {d["resource"] === "invoices" ? str(a.paid) : "—"}
                        </td>
                        <td className="p-3 font-semibold tabular-nums">
                          {d["resource"] === "invoices" ? str(a.balance) : "—"}
                        </td>
                        <td className="p-3">
                          <span className={`rounded-full px-2 py-1 ${statusClass(d)}`}>
                            {status(d)}
                          </span>
                          <p className="mt-2">{reconciliationLabel(d)}</p>
                          {!d["_display_branch"] && (
                            <p className="text-destructive">تحتاج مراجعة الفرع</p>
                          )}
                        </td>
                        <td className="p-3">{actions(d)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="space-y-3 md:hidden">
              {shown.map((d) => {
                const a = documentAmounts(d);
                return (
                  <article
                    key={`${d["resource"]}:${d["id"]}`}
                    className="min-w-0 space-y-3 rounded-lg border p-3"
                  >
                    <h4 className="break-words text-sm font-semibold">
                      <bdi>{number(d)}</bdi>
                    </h4>
                    <p className="text-xs">
                      {TYPES[String(d["resource"])]} · {str(d["studentName"])} ·{" "}
                      <bdi>{str(d["studentNumber"])}</bdi>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {str(d["displaySchool"])} · <bdi>{date(d)}</bdi>
                    </p>
                    <dl className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <dt>الإجمالي</dt>
                        <dd className="mt-1 font-bold">{str(a.total)}</dd>
                      </div>
                      {d["resource"] === "invoices" && (
                        <>
                          <div>
                            <dt>المسدد</dt>
                            <dd className="mt-1 font-bold">{str(a.paid)}</dd>
                          </div>
                          <div>
                            <dt>المتبقي</dt>
                            <dd className="mt-1 font-bold text-primary">{str(a.balance)}</dd>
                          </div>
                        </>
                      )}
                    </dl>
                    <p className="text-xs">
                      {status(d)} · {reconciliationLabel(d)}
                      {!d["_display_branch"] ? " · تحتاج مراجعة الفرع" : ""}
                    </p>
                    {actions(d)}
                  </article>
                );
              })}
            </div>
            {!shown.length && (
              <p className="p-4 text-sm text-muted-foreground">
                لا توجد مستندات ضمن النطاق والفلاتر المحددة.
              </p>
            )}
          </>
        )}
        <Dialog
          open={!!proposal}
          onOpenChange={(open) => {
            if (!open) setProposal(undefined);
          }}
        >
          <DialogContent dir="rtl">
            <DialogHeader>
              <DialogTitle>اقتراح نطاق عرض المستند</DialogTitle>
            </DialogHeader>
            <p className="text-sm">
              اختيار المدرسة هنا اقتراح لعرض المستند في ركاز، وليس إثباتًا لفرعه المحاسبي.
            </p>
            <form
              data-wafeq-managed-draft
              onChangeCapture={() => onDirty?.(true)}
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (proposal) m.mutate(() => propose(proposal));
              }}
            >
              <label className="grid gap-1">
                نوع المستند
                <select
                  className={SELECT}
                  value={String(proposal?.["resource"] ?? "invoices")}
                  onChange={(e) => setProposal({ ...proposal, resource: e.target.value })}
                >
                  {Object.entries(TYPES).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                معرف المستند في وافق
                <Input
                  required
                  value={String(proposal?.["id"] ?? "")}
                  onChange={(e) => setProposal({ ...proposal, id: e.target.value })}
                />
              </label>
              <label className="grid gap-1">
                المدرسة المقترحة
                <select
                  required
                  className={SELECT}
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                >
                  <option value="">اختر المدرسة</option>
                  {documentRows(q.data?.["schools"]).map((s) => (
                    <option key={String(s["id"])} value={String(s["id"])}>
                      {String(s["name"])}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                سبب المراجعة ودليل نطاق العرض
                <Input
                  required
                  minLength={3}
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <Button disabled={!school || reason.trim().length < 3 || m.isPending}>
                حفظ الاقتراح دون اعتماد
              </Button>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog
          open={!!selected}
          onOpenChange={(open) => {
            if (!open) {
              setSelected(undefined);
              setInitialAction(undefined);
            }
          }}
        >
          <DialogContent
            dir="rtl"
            className="flex max-h-[92dvh] w-[calc(100%_-_1rem)] max-w-4xl flex-col gap-3 overflow-hidden p-3 sm:p-5"
          >
            <DialogHeader className="shrink-0 pe-8">
              <div className="flex items-center gap-3">
                <img src={WAFEQ_LOGO} alt="وافق" className="h-6 w-auto" />
                <DialogTitle className="text-base">تفاصيل المستند المقروء من وافق</DialogTitle>
              </div>
            </DialogHeader>
            <div className="min-h-0 overflow-y-auto">
              {selected && (
                <WafeqOfficialDocument
                  key={`${orgId}:${connectionId}:${selected["resource"]}:${selected["id"]}:${documentRow(selected["review"])["updated_at"] ?? ""}:${selected["_display_branch"] ?? ""}`}
                  orgId={orgId}
                  connectionId={connectionId}
                  document={selected}
                  initialAction={initialAction}
                >
                  <WafeqDocumentDetails document={selected} />
                  {relatedDocuments(selected, docs).length > 0 && (
                    <WafeqDetailPanel
                      title={
                        selected["resource"] === "invoices"
                          ? "الدفعات المرتبطة"
                          : "الفواتير المرتبطة"
                      }
                    >
                      <div className="space-y-2">
                        {relatedDocuments(selected, docs).map((d) => (
                          <div
                            key={String(d["id"])}
                            className="grid min-w-0 gap-2 rounded-lg bg-muted/20 p-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                          >
                            <div className="min-w-0 break-words text-xs">
                              <p>
                                <bdi>{number(d)}</bdi>
                              </p>
                              <p className="mt-1">
                                {date(d)} · {str(documentAmounts(d).total)} ريال · {status(d)}
                              </p>
                            </div>
                            <Button size="sm" variant="outline" onClick={() => select(d)}>
                              عرض المستند المرتبط
                            </Button>
                          </div>
                        ))}
                      </div>
                    </WafeqDetailPanel>
                  )}
                </WafeqOfficialDocument>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </WafeqSection>
    </div>
  );
}
