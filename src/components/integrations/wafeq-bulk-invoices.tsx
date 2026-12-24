import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { WafeqSection as Card, WafeqDetailPanel } from "./wafeq-ui";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { SELECT } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { ask, askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { formatAcademicYear } from "@/lib/academic-year";
import { getWafeqInvoiceBacklog, sendWafeqInvoiceBatch } from "@/lib/wafeq-financial.functions";
import { wafeqOperationError } from "@/lib/wafeq-operation-errors";

type YearOption = { id: string; name: string; school: string };
type BatchItem = {
  sourceId: string;
  state: string;
  code: string | null;
  reused: boolean;
};
type BatchResult = {
  items: BatchItem[];
  scanned: number;
  sent: number;
  review: number;
  done: boolean;
  nextCursor: string | null;
  auditRecorded: boolean;
};
type Progress = {
  scanned: number;
  sent: number;
  review: number;
  done: boolean;
};
const money = new Intl.NumberFormat("ar-SA-u-nu-latn", {
  maximumFractionDigits: 2,
});

/** Owner-confirmed DRAFT invoice backlog, one cursor-bound batch at a time; successful sources are never resent. */
export function WafeqBulkInvoices({
  orgId,
  connectionId,
}: {
  orgId: string;
  connectionId: string;
}) {
  const cache = useQueryClient(),
    send = useServerFn(sendWafeqInvoiceBatch),
    stop = useRef(false);
  const scopes = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "scopes"],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "wf_scope_status" as never,
        { _org: orgId, _conn: connectionId } as never,
      );
      if (error) throw error;
      return data as unknown as Row;
    },
  });
  const years = (scopes.data?.["posting_years"] as YearOption[] | undefined) ?? [];
  const [yearId, setYearId] = useState(""),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState<Progress>(),
    [reviews, setReviews] = useState<string[]>([]);
  useEffect(() => {
    if (!years.some((year) => year.id === yearId)) setYearId(years[0]?.id ?? "");
  }, [years, yearId]);
  const backlog = useQuery({
    queryKey: ["wafeq-invoice-backlog", orgId, connectionId, yearId],
    enabled:
      scopes.data?.["is_owner"] === true && scopes.data?.["posting_enabled"] === true && !!yearId,
    queryFn: () => getWafeqInvoiceBacklog({ data: { orgId, connectionId, yearId } }),
    retry: false,
  });
  if (scopes.isPending) return <LoadingState />;
  if (scopes.isError)
    return <ErrorState message="تعذر تحميل نطاق الإرسال" onRetry={() => void scopes.refetch()} />;
  if (scopes.data?.["is_owner"] !== true) return null;
  const start = async () => {
    const summary = backlog.data;
    if (!summary || !summary.pending || busy) return;
    const year = years.find((item) => item.id === yearId);
    if (
      !(await ask(
        `سيتم إرسال ${summary.pending} مستحقًا بإجمالي ${money.format(summary.amount)} ريالًا إلى وافق كمسودات فواتير، للعام ${year ? `${year.school} — ${formatAcademicYear(year.name)}` : yearId}. لن تُعتمد الفواتير أو تُرسل سدادات، ولن تتكرر أي فاتورة ناجحة.`,
        { ok: "بدء إرسال المسودات", destructive: true },
      ))
    )
      return;
    const reason = await askText("سبب إرسال دفعة فواتير الطلاب الحالية", {
      required: true,
    });
    if (!reason) return;
    setBusy(true);
    stop.current = false;
    setReviews([]);
    let cursor: string | null = null,
      total: Progress = { scanned: 0, sent: 0, review: 0, done: false },
      auditFailed = false;
    setProgress(total);
    try {
      const maxBatches = Math.ceil(summary.pending / 10) + 2;
      for (let batch = 0; batch < maxBatches; batch++) {
        const result: BatchResult = await send({
          data: { orgId, connectionId, yearId, cursor, reason, limit: 10 },
        });
        total = {
          scanned: total.scanned + result.scanned,
          sent: total.sent + result.sent,
          review: total.review + result.review,
          done: result.done,
        };
        auditFailed ||= !result.auditRecorded;
        setProgress({ ...total });
        setReviews((current) =>
          [
            ...current,
            ...result.items
              .filter((item) => item.state !== "succeeded")
              .map((item) => `${item.sourceId}: ${wafeqOperationError(item.code ?? "")}`),
          ].slice(-50),
        );
        if (result.done || stop.current) break;
        if (!result.nextCursor || result.nextCursor === cursor)
          throw new Error("تعذر إثبات تقدم الدفعات؛ توقف الإرسال دون تكرار الدفعة");
        cursor = result.nextCursor;
      }
      if (!total.done && !stop.current)
        throw new Error("توقف الإرسال قبل اكتمال كل الصفوف؛ راجع النتيجة قبل المتابعة");
      toast.success(
        total.done ? "اكتملت مراجعة دفعة المستحقات الحالية" : "توقف الإرسال بعد الدفعة الحالية",
        {
          description: `نُفذت ${total.sent} فاتورة جديدة، وتحتاج ${total.review} إلى مراجعة.${auditFailed ? " تعذر تسجيل تدقيق إحدى الدفعات؛ راجع السجل." : ""}`,
          duration: 8000,
          closeButton: true,
        },
      );
    } catch (error) {
      toast.error(arabicError(error), {
        description: `توقف الإرسال دون إعادة الدفعة. النتيجة حتى الآن: ${total.sent} ناجحة و${total.review} للمراجعة.`,
        duration: 8000,
        closeButton: true,
      });
    } finally {
      setBusy(false);
      await Promise.all([
        cache.invalidateQueries({
          queryKey: ["wafeq-invoice-backlog", orgId, connectionId, yearId],
        }),
        cache.invalidateQueries({ queryKey: ["wafeq", orgId] }),
      ]);
    }
  };
  return (
    <Card
      title="إرسال فواتير المستحقات الحالية"
      description="مسودات فقط، على دفعات صغيرة؛ لا اعتماد للفواتير ولا إرسال للسدادات."
    >
      {scopes.data?.["posting_enabled"] !== true ? (
        <p className="text-sm text-muted-foreground">
          الإرسال مغلق. افتحه أولًا من مفتاح مدير النظام في «الاتصال والفروع».
        </p>
      ) : !years.length ? (
        <p className="text-sm text-muted-foreground">لا يوجد عام معتمد للإرسال.</p>
      ) : (
        <>
          <label className="grid max-w-xl gap-1 text-sm">
            <span>المدرسة والعام المعتمدان</span>
            <select
              aria-label="عام إرسال الفواتير"
              className={SELECT}
              disabled={busy}
              value={yearId}
              onChange={(event) => {
                setYearId(event.target.value);
                setProgress(undefined);
                setReviews([]);
              }}
            >
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.school} — {formatAcademicYear(year.name)}
                </option>
              ))}
            </select>
          </label>
          {backlog.isPending ? (
            <LoadingState rows={1} />
          ) : backlog.isError ? (
            <ErrorState
              message="تعذر عدّ المستحقات الحالية"
              onRetry={() => void backlog.refetch()}
            />
          ) : (
            <p role="status" className="text-sm">
              بانتظار فاتورة ناجحة: <b>{backlog.data?.pending ?? 0}</b> مستحقًا، بإجمالي{" "}
              <b>{money.format(backlog.data?.amount ?? 0)}</b> ريالًا.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || !backlog.data?.pending} onClick={() => void start()}>
              {busy ? "جارٍ إرسال المسودات…" : "إرسال فواتير المستحقات الحالية"}
            </Button>
            {busy && (
              <Button
                variant="outline"
                onClick={() => {
                  stop.current = true;
                }}
              >
                إيقاف بعد الدفعة الحالية
              </Button>
            )}
          </div>
          {progress && (
            <p
              data-testid="wafeq-bulk-progress"
              role="status"
              className="rounded-lg bg-muted p-3 text-sm"
            >
              فُحص {progress.scanned}؛ أُرسلت {progress.sent} فاتورة جديدة؛ تحتاج {progress.review}{" "}
              إلى مراجعة.
              {progress.done ? " اكتملت كل الصفوف." : ""}
            </p>
          )}
          {!!reviews.length && (
            <WafeqDetailPanel title={`السجلات الموقوفة للمراجعة (${reviews.length})`}>
              <ul className="grid max-h-56 gap-1 overflow-y-auto">
                {reviews.map((review, index) => (
                  <li key={`${index}-${review}`} className="break-all text-xs">
                    {review}
                  </li>
                ))}
              </ul>
            </WafeqDetailPanel>
          )}
          <p className="text-xs text-muted-foreground">
            كل دفعة تعيد استخدام العملية المحفوظة وتتخطى النجاح السابق. السجل الناقص يبقى موقوفًا
            ولا يمنع حفظ بقية النتائج.
          </p>
        </>
      )}
    </Card>
  );
}
