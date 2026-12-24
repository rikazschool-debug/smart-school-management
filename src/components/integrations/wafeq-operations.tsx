import type { Database } from "@/integrations/supabase/types";
import { allOperationResults, operationExportRows } from "@/lib/wafeq-operations-export";
import { channelTarget } from "@/components/student-finance/channel-workspace-state";
import { WafeqSection as Card, WafeqActions } from "./wafeq-ui";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  operationNextStep,
  operationReference,
  operationTimeline,
  operationTypeLabels,
} from "./wafeq-operation-presentation";
import { useState, type ReactNode } from "react";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { rpc, fmt } from "./shared";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ask, askText } from "@/components/confirm";
import {
  inspectWafeqTestPayment,
  finalizeWafeqTestInvoice,
  correctWafeqInvoiceFields,
  executeApprovedWafeqTestOperation,
  prepareWafeqPreview,
  requalifyWafeqRejectedInvoice,
  simulateWafeqOperation,
} from "@/lib/wafeq-financial.functions";
import { isConnectionTestClient } from "@/lib/connection-test-policy";
import { exportXlsx } from "@/lib/export";
import { POLICY_LABELS, OPERATION_LABELS, type PolicyCode } from "@/lib/wafeq-model";
const simulationLabels: Record<string, string> = {
  ready: "جاهزة للمحاكاة",
  processing: "محاكاة جارية",
  succeeded: "مكتملة اصطناعيًا فقط",
  retry: "بانتظار إعادة محاكاة آمنة",
  unknown: "نتيجة غير مؤكدة — لا إعادة إرسال",
  needs_review: "تحتاج مراجعة الإعدادات",
  dead_letter: "متوقفة بعد إخفاقات متكررة",
};
const missing = (code: string) =>
  code.startsWith("mapping:policy.")
    ? `اعتماد السياسة: ${POLICY_LABELS[code.slice(15) as PolicyCode] ?? code.slice(15)}`
    : code.startsWith("mapping:")
      ? "خريطة ربط محاسبية ناقصة"
      : ((
          {
            school_link_approval: "اعتماد ربط المدرسة",
            currency_required: "العملة المحاسبية",
            financial_period_unapproved_or_closed: "اعتماد الفترة المالية المفتوحة",
            invoice_type_required: "نوع الفاتورة",
            customer_identity_policy: "تحديد العميل المحاسبي",
            customer_mapping_required: "ربط العميل في وافق",
            tax_policy_required: "طريقة احتساب الضريبة",
            numbering_policy_required: "ترقيم المستند",
            invoice_dependency_unresolved: "ربط الفاتورة الأصلية",
            accountant_approval_required: "اعتماد المحاسب للحوالة",
            disbursement_not_commissioned_and_paid: "إثبات تعميد الصرف وسداده",
            carry_is_existing_debt_not_new_revenue: "الرصيد السابق دين قائم وليس إيرادًا جديدًا",
            service_item_binding_required: "ربط صنف الخدمة المعتمد لصف الطالب أو خيار نقله",
            service_item_removed: "صنف الخدمة محذوف من وافق؛ حدّث ربط الخدمة",
            service_item_unverified: "تعذر التحقق من صنف الخدمة",
          } as Record<string, string>
        )[code] ?? "متطلب محاسبي يحتاج مراجعة");
import { safeWafeqOperationCode, wafeqOperationError } from "@/lib/wafeq-operation-errors";
import { wafeqSyncPresentation } from "@/lib/wafeq-sync-stats";
import { wafeqSearch } from "@/lib/wafeq-model";
type Row = Record<string, unknown>;
type Operation = Omit<Database["public"]["Tables"]["wf_operations"]["Row"], "mapping_snapshot"> & {
  mapping_snapshot: { mappings?: unknown[] } | null;
  organization_name?: string | null;
  organization_id?: string | null;
  school_name?: string | null;
  document_amount?: string | number | null;
  document_currency?: string | null;
  provider_status?: string | null;
  outlet_id?: string | null;
};
const sources = [
  ["sf_obligations", "المستحقات الدراسية والنقل"],
  ["sf_collections", "التحصيلات"],
  ["sf_carries", "الأرصدة السابقة"],
  ["sf_credit_moves", "الأرصدة الدائنة والاستردادات"],
  ["students", "الطالب — عميل محاسبي"],
] as const;
export function WafeqOperations({
  orgId,
  connectionId,
  schools,
  delegated,
  preparation,
  compact = false,
}: {
  orgId: string;
  connectionId: string;
  schools: Row[];
  delegated: boolean;
  preparation?: ReactNode;
  compact?: boolean;
}) {
  const search = wafeqSearch(useSearch({ strict: false }) as Record<string, unknown>);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const statusFilter = search.wf_filter?.startsWith("state:") ? search.wf_filter.slice(6) : "";
  const [sourceType, setType] = useState<(typeof sources)[number][0]>("sf_obligations");
  const [sourceId, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const setNotice = (message: string) =>
    toast[message.includes("الإعدادات المطلوبة") ? "warning" : "success"](message, {
      duration: 5000,
      closeButton: true,
    });
  const setError = (message: string) =>
    toast.error(message, {
      description: "راجع سبب التعذر ومتطلبات العملية قبل إعادة المحاولة.",
      duration: 5000,
      closeButton: true,
    });
  const inspectPayment = useServerFn(inspectWafeqTestPayment),
    finalize = useServerFn(finalizeWafeqTestInvoice),
    correctFields = useServerFn(correctWafeqInvoiceFields),
    prepare = useServerFn(prepareWafeqPreview),
    simulate = useServerFn(simulateWafeqOperation),
    execute = useServerFn(executeApprovedWafeqTestOperation),
    requalify = useServerFn(requalifyWafeqRejectedInvoice);
  const [exporting, setExporting] = useState(false);
  const offset = Math.max(0, Math.floor((Number(search.wf_offset ?? 0) || 0) / 50) * 50);
  const args = {
    _org: orgId,
    _connection: connectionId,
    _school: search.wf_school || null,
    _from: search.wf_from || null,
    _to: search.wf_to || null,
    _operation: search.wf_operation || null,
    _offset: offset,
    _q: search.wf_q?.trim() || null,
    _state: statusFilter || null,
  };
  const q = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "operations", args],
    queryFn: () => rpc<{ items: Operation[]; total: number }>("wf_operations_search", args),
  });
  const update = (
    key:
      | "wf_school"
      | "wf_from"
      | "wf_to"
      | "wf_operation"
      | "wf_offset"
      | "wf_filter"
      | "wf_q"
      | "wf_detail"
      | "wf_tab",
    value: string,
  ) =>
    void navigate({
      to: "/app/finance",
      search: ((prev: Record<string, unknown>) => {
        const next = { ...prev };
        if (value) next[key] = value;
        else delete next[key];
        if (!["wf_offset", "wf_detail", "wf_tab"].includes(key)) delete next["wf_offset"];
        return next;
      }) as never,
    });
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      await cache.invalidateQueries({ queryKey: ["wafeq", orgId] });
    } catch (cause) {
      setError(wafeqOperationError(cause instanceof Error ? cause.message : ""));
    } finally {
      setBusy(false);
    }
  };
  const items = q.data?.items ?? [];
  const exportAll = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const rows = await allOperationResults((next, until) =>
        rpc("wf_operations_search", { ...args, _offset: next, _until: until }),
      );
      exportXlsx(
        {
          title: "عمليات وافق",
          filters: [
            search.wf_school ?? "",
            search.wf_from ?? "",
            search.wf_to ?? "",
            search.wf_operation ?? "",
            statusFilter,
            search.wf_q ?? "",
          ],
          note: "جميع النتائج المطابقة ضمن الصلاحيات؛ المحاكاة لا تثبت الإرسال",
        },
        ["المرجع", "النوع", "المبلغ", "التاريخ", "حالة ركاز", "حالة وافق", "المحاكاة"],
        operationExportRows(rows),
      );
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "تعذر تصدير جميع العمليات");
    } finally {
      setExporting(false);
    }
  };
  const selectedRow = (q.data?.items ?? []).find((o) => o["id"] === search.wf_detail);
  const open = (o: Operation) =>
    void navigate({
      to: "/app/finance",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        wf_tab: "operations",
        wf_connection: connectionId,
        wf_detail: o["id"],
      })) as never,
    });
  return (
    <div className="space-y-4">
      {!compact && (
        <Card title="تحضير الطابور ومعاينة المصدر — خيارات متقدمة" collapsible>
          {preparation}
          <p className="mb-3 text-sm text-muted-foreground">
            تُقرأ المبالغ والتخصيصات من المصدر المحفوظ. لا إرسال مالي أو ضريبي، ولا تعديل لرصيد
            الطالب.
          </p>
          {!delegated && (
            <form
              className="grid gap-3 sm:grid-cols-3"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const r = await prepare({
                    data: { orgId, connectionId, sourceType, sourceId },
                  });
                  setNotice(
                    `حُفظت معاينة اختبارية ${r.id} — ${r.blockers.length ? `الإعدادات المطلوبة: ${r.blockers.map(missing).join("، ")}` : "جاهزة للمحاكاة فقط"}`,
                  );
                });
              }}
            >
              <label className="grid gap-1 text-sm">
                المصدر المالي
                <select
                  className={SELECT}
                  value={sourceType}
                  onChange={(e) => setType(e.target.value as typeof sourceType)}
                >
                  {sources.map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                معرف السجل في ركاز
                <Input
                  required
                  value={sourceId}
                  onChange={(e) => setId(e.target.value)}
                  dir="ltr"
                />
              </label>
              <Button type="submit" disabled={busy}>
                معاينة المصدر المحفوظ
              </Button>
            </form>
          )}
        </Card>
      )}
      <Card
        title={compact ? "آخر الفواتير والسدادات" : "العمليات والمستندات المرتبطة"}
        defaultOpen
        {...(!q.isPending && !q.isError ? { count: q.data?.total ?? 0 } : {})}
      >
        <form
          data-wafeq-filters
          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            update("wf_tab", "operations");
          }}
        >
          <label className="grid gap-1 text-sm">
            البحث في جميع المراجع
            <Input
              type="search"
              value={search.wf_q ?? ""}
              onChange={(e) => update("wf_q", e.target.value)}
              placeholder="مرجع الفاتورة أو السداد"
            />
          </label>
          <Button
            className="self-end"
            variant="outline"
            type="button"
            onClick={() => {
              void navigate({
                to: "/app/finance",
                search: ((prev: Record<string, unknown>) => ({
                  ...prev,
                  wf_tab: "operations",
                  wf_operation: "invoice.create",
                  wf_connection: connectionId,
                  wf_offset: "",
                })) as never,
              });
            }}
          >
            البحث عن فاتورة
          </Button>
          <Button
            className="self-end"
            variant="outline"
            type="button"
            onClick={() => {
              void navigate({
                to: "/app/finance",
                search: ((prev: Record<string, unknown>) => ({
                  ...prev,
                  wf_tab: "operations",
                  wf_operation: "payment.create",
                  wf_connection: connectionId,
                  wf_offset: "",
                })) as never,
              });
            }}
          >
            البحث عن سداد
          </Button>
        </form>
        {!compact && (
          <>
            <div className="my-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <label className="grid gap-1 text-sm">
                من تاريخ
                <Input
                  type="date"
                  value={search.wf_from ?? ""}
                  onChange={(e) => update("wf_from", e.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm">
                إلى تاريخ
                <Input
                  type="date"
                  value={search.wf_to ?? ""}
                  onChange={(e) => update("wf_to", e.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm">
                نوع العملية
                <select
                  className={SELECT}
                  value={search.wf_operation ?? ""}
                  onChange={(e) => update("wf_operation", e.target.value)}
                >
                  <option value="">كل الأنواع</option>
                  {Object.entries(operationTypeLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                حالة ركاز
                <select
                  className={SELECT}
                  value={statusFilter}
                  onChange={(e) =>
                    update("wf_filter", e.target.value ? `state:${e.target.value}` : "")
                  }
                >
                  <option value="">كل الحالات</option>
                  {[
                    "blocked",
                    "pending",
                    "sending",
                    "succeeded",
                    "failed",
                    "unknown",
                    "needs_review",
                  ].map((state) => (
                    <option key={state} value={state}>
                      {OPERATION_LABELS[state] ?? state}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                disabled={exporting || q.isFetching || !q.data?.total}
                onClick={() => void exportAll()}
              >
                {exporting ? "جارٍ تصدير جميع النتائج" : "تصدير جميع النتائج Excel"}
              </Button>
              <p className="text-xs text-muted-foreground">
                يشمل التصدير جميع النتائج المطابقة للفلاتر ضمن صلاحياتك.
              </p>
            </div>
          </>
        )}
        {q.isPending ? (
          <LoadingState />
        ) : q.isError ? (
          <ErrorState message="تعذر تحميل العمليات" onRetry={() => void q.refetch()} />
        ) : !items.length ? (
          <EmptyState
            title="لا توجد عمليات لهذه الفلاتر"
            hint="غيّر البحث أو الفترة؛ لا يعني غياب النتائج أن الاتصال غير متاح."
          />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted/40">
                <tr>
                  {["المرجع / المدرسة", "النوع", "المبلغ", "التاريخ", "حالة ركاز", "التفاصيل"].map(
                    (label) => (
                      <th key={label} className="p-3 text-start font-medium text-muted-foreground">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {(compact
                  ? items
                      .filter((o) =>
                        ["invoice.create", "payment.create"].includes(String(o["operation"])),
                      )
                      .slice(0, 5)
                  : items
                ).map((o) => (
                  <tr key={String(o["id"])} className="border-t">
                    <td className="max-w-64 p-3">
                      <Button
                        className="h-auto max-w-full justify-start whitespace-normal break-all px-0 text-start"
                        variant="link"
                        onClick={() => open(o)}
                      >
                        {operationReference(o)}
                      </Button>
                      <p className="text-xs text-muted-foreground">
                        {String(o["school_name"] ?? "—")}
                      </p>
                    </td>
                    <td className="p-3">
                      {operationTypeLabels[String(o["operation"])] ?? String(o["operation"])}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {String(o["document_amount"] ?? "غير متاح")}{" "}
                      {String(o["document_currency"] ?? "")}
                    </td>
                    <td className="p-3 text-xs">{fmt(String(o["created_at"] ?? ""))}</td>
                    <td className="p-3">
                      {wafeqSyncPresentation(o["state"], o["wafeq_id"]).label}
                    </td>
                    <td className="p-3">
                      <Button variant="ghost" onClick={() => open(o)}>
                        تفاصيل العملية
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!compact && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              disabled={offset === 0}
              onClick={() => update("wf_offset", String(Math.max(0, offset - 50)))}
            >
              الصفحة السابقة
            </Button>
            <span className="text-xs text-muted-foreground">عدد النتائج: {q.data?.total ?? 0}</span>
            <Button
              variant="outline"
              disabled={offset + 50 >= (q.data?.total ?? 0)}
              onClick={() => update("wf_offset", String(offset + 50))}
            >
              الصفحة التالية
            </Button>
          </div>
        )}
        {compact && (
          <p className="mt-3 text-xs text-muted-foreground">
            آخر خمسة فواتير وسدادات ضمن صفحة النتائج والنطاق المختار؛ افتح العمليات لبقية النتائج.
          </p>
        )}
      </Card>
      <Dialog
        open={!!search.wf_detail && !compact}
        onOpenChange={(value) => {
          if (!value) update("wf_detail", "");
        }}
      >
        <DialogContent
          dir="rtl"
          className="data-[state=open]:animate-none data-[state=closed]:animate-none bg-background inset-0 top-0 left-0 h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 overflow-y-auto content-start rounded-none p-5 sm:inset-y-0 sm:left-0 sm:right-auto sm:h-dvh sm:w-[min(620px,90vw)] sm:max-w-none"
        >
          <span className="sr-only">لوحة تفاصيل وافق</span>
          <DialogHeader>
            <DialogTitle>تفاصيل العملية</DialogTitle>
            <DialogDescription>
              المصدر والنتيجة والخطوة التالية؛ المحاكاة لا تثبت الإرسال.
            </DialogDescription>
          </DialogHeader>
          {q.isPending ? (
            <LoadingState />
          ) : !selectedRow ? (
            <p role="alert">
              تعذر العثور على العملية ضمن صفحة النتائج والنطاق الحالي. ارجع إلى القائمة دون تغيير
              الفلاتر.
            </p>
          ) : (
            renderDetail(selectedRow)
          )}
          <Button variant="outline" onClick={() => update("wf_detail", "")}>
            العودة إلى العمليات
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
  function renderDetail(o: Operation) {
    return (
      <article className="min-w-0 space-y-5 break-words">
        <div className="rounded-xl border bg-muted/25 p-4">
          <p className="text-xs text-muted-foreground">
            {String(o["school_name"] ?? "—")} /{" "}
            {operationTypeLabels[String(o["operation"])] ?? String(o["operation"])}
          </p>
          <p className="mt-2 text-2xl font-bold">
            {String(o["document_amount"] ?? "المبلغ غير متاح")}{" "}
            <span className="text-sm">{String(o["document_currency"] ?? "")}</span>
          </p>
          <bdi className="mt-2 block break-all text-xs">{operationReference(o)}</bdi>
        </div>
        <dl className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">حالة ركاز</dt>
            <dd className="mt-1 font-medium">
              {wafeqSyncPresentation(o["state"], o["wafeq_id"]).label}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">حالة وافق المؤكدة</dt>
            <dd className="mt-1 font-medium">
              {o["provider_status"] === "DRAFT"
                ? "مسودة"
                : String(o["provider_status"] ?? "بانتظار التحقق من وافق")}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">نتيجة المحاكاة</dt>
            <dd className="mt-1">{simulationLabels[o["simulation_state"]] ?? "غير متحقق"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">المستند في وافق</dt>
            <dd className="mt-1 min-w-0 break-all">
              <bdi>{String(o["wafeq_id"] ?? "غير مرتبط")}</bdi>
            </dd>
          </div>
        </dl>
        <section className="space-y-3">
          <h3 className="font-bold">تسلسل الأحداث المسجلة</h3>
          <ol className="space-y-3 border-s-2 border-primary/20 ps-4">
            {operationTimeline(o).map((event, index) => (
              <li key={`${event.label}:${index}`}>
                <p className="text-sm font-medium">{event.label}</p>
                <time dateTime={event.at} className="text-xs text-muted-foreground">
                  {fmt(event.at)}
                </time>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            لا نعرض وقت الإرسال أو تسجيل المصدر دون حدث محفوظ يؤكده.
          </p>
        </section>
        <section className="min-w-0 space-y-2 rounded-xl border p-4">
          <h3 className="font-bold">الخطوة التالية</h3>
          <p className="text-sm">{operationNextStep(o)}</p>
          {o["last_error"] && (
            <p className="text-sm text-destructive">
              {wafeqOperationError(safeWafeqOperationCode(String(o["last_error"])))}
            </p>
          )}
          {delegated && ["blocked", "needs_review", "failed"].includes(o["state"]) ? (
            <p className="text-xs text-muted-foreground">تعديل التعيينات يتطلب مدير النظام.</p>
          ) : (
            ["blocked", "needs_review", "failed"].includes(o["state"]) && (
              <Button
                variant="outline"
                onClick={() =>
                  void navigate({
                    to: "/app/finance",
                    search: ((prev: Record<string, unknown>) =>
                      o["outlet_id"] &&
                      /outlet|payment_account|commission|settlement|shortage|surplus/.test(
                        String(o["last_error"] ?? ""),
                      )
                        ? channelTarget(
                            { ...prev, wf_detail: "" },
                            String(o["school_id"] || search.wf_school || ""),
                            search.wf_payment,
                            String(o["outlet_id"]),
                          )
                        : {
                            ...prev,
                            wf_tab: String(o["last_error"] ?? "").includes("payment")
                              ? "payments"
                              : String(o["last_error"] ?? "").includes("policy")
                                ? "policies"
                                : "accounts",
                            wf_school: o["school_id"] || search.wf_school,
                            wf_detail: "",
                          }) as never,
                  })
                }
              >
                فتح الإعداد المرتبط
              </Button>
            )
          )}
        </section>
        <Card title="تفاصيل المصدر والمعرّفات" collapsible>
          <dl className="space-y-2 text-xs">
            <div>
              المصدر:{" "}
              <bdi>
                {o["source_type"]} / {o["source_id"]}
              </bdi>
            </div>
            <div>
              معرف العملية: <bdi>{o["id"]}</bdi>
            </div>
            <div>المنشأة: {o["organization_name"] ?? o["organization_id"] ?? "—"}</div>
            <div>
              المنفذ: <bdi>{o["outlet_id"] ?? "غير مسجل"}</bdi>
            </div>
            <div>
              نسخ الخرائط محفوظة:{" "}
              {Array.isArray(o["mapping_snapshot"]?.mappings)
                ? o["mapping_snapshot"].mappings.length
                : 0}
            </div>
          </dl>
        </Card>
        {!delegated && (
          <WafeqActions>
            {isConnectionTestClient() &&
              connectionId === "b95a27b8-6adc-4f04-b752-1b8e1d7850f5" &&
              o["id"] === "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e" &&
              o["wafeq_id"] === "inv_YCQjau2YC8SJG9u8bz7Fs3" &&
              o["state"] === "succeeded" &&
              o["provider_status"] === "DRAFT" && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      if (
                        !(await ask(
                          "سيتم اعتماد الفاتورة الموجودة بقيمة 250 ريالًا في منشأة «الراء» فقط والتحقق من قيدها. لن تُنشأ فاتورة جديدة ولن يُرسل السداد من هذا الزر. بيانات ولي الأمر تبقى محفوظة، ومتطلب الطباعة غير مغلق نهائيًا.",
                          { ok: "اعتماد الفاتورة الموجودة فقط" },
                        ))
                      )
                        return;
                      const r = await finalize({
                        data: { orgId, connectionId, operationId: o["id"] },
                      });
                      setNotice(
                        `تم اعتماد الفاتورة ${r.documentId} والتحقق من توازن قيدها ${r.journalId}. الرصيد ${r.balance} ريالًا؛ نفّذ السداد الموجود 250 فقط من بطاقته. لم يُرسل السداد بعد.`,
                      );
                    })
                  }
                >
                  اعتماد الفاتورة التجريبية الموجودة
                </Button>
              )}
            {isConnectionTestClient() &&
              o["id"] === "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e" &&
              o["wafeq_id"] &&
              o["state"] === "needs_review" && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      if (
                        !(await ask(
                          "سيتم تعريف حقلي اسم ولي الأمر ورقم هويته عند غيابهما في منشأة «الراء»، وتحديث الحقول فقط في الفاتورة المرتبطة. لن تُنشأ فاتورة ثانية ولن تُعتمد الفاتورة أو يُرسل السداد.",
                          { ok: "تصحيح الحقول فقط" },
                        ))
                      )
                        return;
                      const r = await correctFields({
                        data: { orgId, connectionId, operationId: o["id"] },
                      });
                      setNotice(
                        `تم التحقق من حقول ولي الأمر في الفاتورة ${r.documentId}. بقيت مسودة ولم يُرسل السداد.`,
                      );
                    })
                  }
                >
                  تصحيح حقول ولي الأمر
                </Button>
              )}
            <Button
              variant="outline"
              disabled={busy || !["ready", "retry"].includes(o["simulation_state"])}
              onClick={() =>
                void run(async () => {
                  const r = await simulate({
                    data: { orgId, connectionId, operationId: o["id"] },
                  });
                  setNotice(
                    `نتيجة اصطناعية فقط: ${simulationLabels[r.outcome] ?? r.outcome} — لم يحدث اتصال خارجي`,
                  );
                })
              }
            >
              تشغيل محاكاة آمنة
            </Button>
            {isConnectionTestClient() && o["operation"] === "payment.create" && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const r = await inspectPayment({
                      data: { orgId, connectionId, operationId: o["id"] },
                    });
                    setNotice(
                      `معاينة السداد فقط — ${r.amount} ${r.currency}؛ التاريخ ${r.date}؛ الوسيلة ${r.method}؛ حساب القبض ${r.accountId}؛ العميل ${r.contactId}؛ التخصيصات ${JSON.stringify(r.allocations)}؛ الدفعة المقدمة ${JSON.stringify(r.advance)}. ${r.noExistingReceipt ? "تم التحقق من عدم وجود سند سابق. " : ""}${r.blockers.length ? r.blockers.map(wafeqOperationError).join(" ") : "جاهزة لطلب اعتمادك المنفصل، وليست إذنًا بالإرسال."} لم يُرسل مستند ولم تُغيّر العملية.`,
                    );
                  })
                }
              >
                معاينة السداد قبل الاعتماد
              </Button>
            )}
            {isConnectionTestClient() &&
              connectionId === "b95a27b8-6adc-4f04-b752-1b8e1d7850f5" &&
              o["id"] === "1a9aaaca-e6e3-4183-8a28-481ad5804b15" &&
              o["state"] === "failed" &&
              !o["wafeq_id"] && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      if (
                        !(await ask(
                          "رفض وافق هذه الفاتورة (1000 ريال) لأن صنف «الرسوم الدراسية» العام حُذف من وافق. سيُستبدل بصنف صف الطالبة المعتمد بعد التأكد من عدم وجود فاتورة سابقة لها في وافق، ثم تُتاح إعادة إرسال واحدة فقط. لن تُنشأ عملية جديدة، ولن يُفتح الإرسال العام، ولن يُرسل شيء من هذا الزر.",
                          { ok: "اعتماد إعادة إرسال واحدة" },
                        ))
                      )
                        return;
                      await requalify({
                        data: { orgId, connectionId, operationId: o["id"] },
                      });
                      setNotice(
                        "جُهّزت الفاتورة بصنف الصف المعتمد لإعادة إرسال واحدة. اضغط الآن «تنفيذ الاختبار المصرح». لم يُرسل شيء بعد.",
                      );
                    })
                  }
                >
                  اعتماد إعادة إرسال واحدة
                </Button>
              )}
            {isConnectionTestClient() &&
              ["invoice.create", "payment.create"].includes(o["operation"]) &&
              ["blocked", "pending", "failed", "unknown"].includes(o["state"]) && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const confirmed = await ask(
                        `سيتم تنفيذ عملية بمبلغ ${o["document_amount"] ?? "غير محدد"} ${o["document_currency"] ?? ""} وحدها في منشأة «الراء» التجريبية. معرفها ${o["id"]}. لن يُفعّل الترحيل العام ولن تُنفذ أي عملية أخرى.`,
                        { ok: "تنفيذ العملية المحددة" },
                      );
                      if (!confirmed) return;
                      const r = await execute({
                        data: { orgId, connectionId, operationId: o["id"] },
                      });
                      setNotice(
                        r.outcome === "succeeded"
                          ? `قبلت وافق المستند وتحقق ركاز من قراءته. معرف وافق: ${r.documentId}`
                          : wafeqOperationError("code" in r ? String(r.code) : ""),
                      );
                    })
                  }
                >
                  {o["state"] === "unknown" ? "التحقق من نتيجة الاختبار" : "تنفيذ الاختبار المصرح"}
                </Button>
              )}
            {(o["simulation_state"] === "unknown" || o["state"] === "unknown") && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const reason = await askText("سبب مراجعة النتيجة غير المؤكدة دون إعادة إرسال", {
                      required: true,
                    });
                    if (reason !== null)
                      await rpc("wf_operation_review", {
                        _org: orgId,
                        _connection: connectionId,
                        _id: o["id"],
                        _reason: reason,
                      });
                  })
                }
              >
                مراجعة دون إعادة إرسال
              </Button>
            )}
          </WafeqActions>
        )}
      </article>
    );
  }
}
