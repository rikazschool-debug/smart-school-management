import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronLeft, CircleAlert, CircleCheck, FileText } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { SF_KEY, num } from "@/lib/student-finance/labels";
import { METHOD_LABEL, TERM_LABEL, fmtDateShort, fy, money } from "./sf-i18n";
import { ReceiptButtons } from "./finance-tools";
import { prevGroups, prevTotals, type PrevItem } from "@/lib/student-finance/previous";
import { tl } from "@/i18n";

/** Where the items come from: the accounting screens (school + year, finance view permission) or the guardian account (linked children only). */
export type PrevSource =
  { mode: "staff"; schoolId: string; yearId: string } | { mode: "family"; year: string | null };
/** What the user clicked: a student's amount (studentId) or a total (null); `amount` is the number shown on the clicked card. */
export type PrevTarget = {
  studentId: string | null;
  amount: number;
  name?: string;
};

const KIND = (k: string) => (k === "transport" ? tl("مواصلات") : tl("دراسة"));

/**
 * «تفاصيل الرصيد السابق»: side panel from the right. A total opens the split by student; a student's amount opens the items.
 * Rows come only from sf_previous_detail / sf_family_previous (the same carried items the clicked number sums), never recomputed here.
 */
export function PreviousDetail({
  source,
  target,
  onClose,
}: {
  source: PrevSource;
  target: PrevTarget | null;
  onClose: () => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Row | null>(null);
  useEffect(() => setPick(null), [target?.studentId, target?.amount]);
  const sid = target?.studentId ?? null;
  const q = useQuery({
    enabled: !!target,
    retry: false,
    queryKey: [
      ...SF_KEY,
      "previous-detail",
      source.mode,
      source.mode === "staff" ? source.schoolId : "",
      source.mode === "staff" ? source.yearId : (source.year ?? ""),
      sid ?? "",
    ],
    queryFn: async () => {
      const { data, error } =
        source.mode === "staff"
          ? await db.rpc("sf_previous_detail", {
              _school: source.schoolId,
              _year: source.yearId,
              _student: sid,
            })
          : await db.rpc("sf_family_previous", {
              _year: source.year,
              _student: sid,
            });
      if (error) throw error;
      return data as PrevItem[];
    },
  });
  const all = q.data ?? [];
  const groups = prevGroups(all);
  const student = sid ?? pick;
  const items = student ? all.filter((i) => i.student_id === student) : all;
  const tot = prevTotals(items);
  const group = student ? groups.find((g) => g.id === student) : null;
  // the number to match: the clicked amount, or the chosen student's share after drilling in from a total
  const expected = !target ? 0 : sid || !pick ? target.amount : (group?.remaining ?? 0);
  const match = Math.abs(tot.remaining - expected) < 0.005;
  const who = source.mode === "family" ? tl("الأبناء") : tl("الطلاب");
  return (
    <Sheet open={!!target} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="left"
        dir="rtl"
        className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl"
        data-testid="previous-detail"
      >
        <SheetHeader className="space-y-1 border-b px-5 py-4 pr-12 text-start sm:text-start">
          <SheetTitle>{tl("تفاصيل الرصيد السابق")}</SheetTitle>
          <SheetDescription>
            {student ? (group?.name ?? target?.name ?? "") : `${tl("تفصيل الإجمالي حسب")} ${who}`}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-4 p-5">
          {q.isLoading ? (
            <LoadingState />
          ) : q.error ? (
            <p className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
              {arabicError(q.error)}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border bg-card p-3">
                  <div className="text-xs text-muted-foreground">{tl("المبلغ المعروض")}</div>
                  <div className="mt-1 font-bold tabular-nums" data-testid="prev-expected">
                    {money(expected)}
                  </div>
                </div>
                <div
                  className={
                    "rounded-xl border p-3 " +
                    (match ? "border-success/40 bg-success/5" : "border-warning/50 bg-warning/10")
                  }
                >
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    {match ? (
                      <CircleCheck className="size-3.5 text-success" />
                    ) : (
                      <CircleAlert className="size-3.5" />
                    )}
                    {tl("مجموع البنود")}
                  </div>
                  <div className="mt-1 font-bold tabular-nums" data-testid="prev-sum">
                    {money(tot.remaining)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {match
                      ? tl("مطابق للمبلغ المعروض")
                      : tl("يختلف عن المبلغ المعروض — حدّث الصفحة")}
                  </div>
                </div>
              </div>
              {tot.credit > 0 && (
                <p className="rounded-xl border border-emerald-600/30 bg-emerald-600/5 px-3 py-2 text-sm font-semibold text-emerald-700">
                  {tl("رصيد دائن سابق (لصالح ولي الأمر)")}:{" "}
                  <span className="tabular-nums">{money(tot.credit)}</span>
                </p>
              )}
              {!all.length ? (
                <p className="text-sm text-muted-foreground">{tl("لا يوجد رصيد سابق.")}</p>
              ) : !student ? (
                <ul className="space-y-2" data-testid="prev-students">
                  {groups.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => setPick(g.id)}
                        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card p-3 text-start transition-colors hover:border-primary"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{g.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {tl("ولي الأمر")}: {g.guardian ?? tl("غير مرتبط")} · {g.count}{" "}
                            {tl("بند")}
                          </span>
                        </span>
                        <span className="flex items-center gap-1 text-end">
                          <span>
                            <span
                              className={
                                "block font-bold tabular-nums " +
                                (g.remaining > 0 ? "text-destructive" : "text-muted-foreground")
                              }
                            >
                              {money(g.remaining)}
                            </span>
                            {g.credit > 0 && (
                              <span className="block text-[11px] font-semibold text-emerald-700">
                                {tl("دائن")} {money(g.credit)}
                              </span>
                            )}
                          </span>
                          <ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  {!sid && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                      onClick={() => setPick(null)}
                    >
                      <ArrowRight className="size-4" />
                      {tl("العودة إلى")} {who}
                    </button>
                  )}
                  {!items.length ? (
                    <p className="text-sm text-muted-foreground">{tl("لا يوجد رصيد سابق.")}</p>
                  ) : (
                    <ul className="space-y-3" data-testid="prev-items">
                      {items.map((i) => {
                        const b = i.balance;
                        const credit = num(b.credit) > 0;
                        const paid = !credit && num(b.remaining) === 0;
                        return (
                          <li
                            key={i.carry_id}
                            className="space-y-3 rounded-xl border bg-card p-3 text-sm"
                          >
                            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold">
                                    {KIND(i.kind)} — {TERM_LABEL(Number(i.term))}
                                  </span>
                                  <span
                                    className={
                                      "rounded-full px-2 py-0.5 text-[11px] font-semibold " +
                                      (credit
                                        ? "bg-emerald-600/10 text-emerald-700"
                                        : paid
                                          ? "bg-muted text-muted-foreground"
                                          : "bg-destructive/10 text-destructive")
                                    }
                                  >
                                    {credit ? tl("رصيد دائن") : paid ? tl("مسدد") : tl("رصيد مدين")}
                                  </span>
                                </div>
                                <div className="truncate text-xs">
                                  {i.student} · {tl("ولي الأمر")}:{" "}
                                  <span
                                    className={i.guardian ? "font-medium" : "text-muted-foreground"}
                                  >
                                    {i.guardian ?? tl("غير مرتبط")}
                                  </span>
                                </div>
                                <div className="truncate text-xs text-muted-foreground">
                                  {i.school} · {tl("العام الأصلي")}: {fy(i.year)}
                                </div>
                              </div>
                              <span
                                className={
                                  "shrink-0 font-bold tabular-nums " +
                                  (credit
                                    ? "text-emerald-700"
                                    : paid
                                      ? "text-muted-foreground"
                                      : "text-destructive")
                                }
                              >
                                {money(credit ? b.credit : b.remaining)}
                              </span>
                            </div>
                            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              {(
                                [
                                  [tl("المبلغ الأصلي"), b.gross],
                                  [tl("الخصم"), b.discount],
                                  [tl("المسدد"), b.recorded],
                                  [
                                    credit ? tl("الرصيد الدائن") : tl("المتبقي"),
                                    credit ? b.credit : b.remaining,
                                  ],
                                ] as [string, number][]
                              ).map(([l, v], n) => (
                                <div key={l} className="rounded-lg bg-muted/40 px-2 py-1.5">
                                  <dt className="text-[11px] text-muted-foreground">{l}</dt>
                                  <dd
                                    className={
                                      "tabular-nums " + (n === 3 ? "font-bold" : "font-medium")
                                    }
                                  >
                                    {money(v)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                            {i.payments.length > 0 && (
                              <div className="space-y-1 border-t pt-2">
                                <div className="text-[11px] font-semibold text-muted-foreground">
                                  {tl("السدادات والسندات")}
                                </div>
                                <ul className="space-y-1">
                                  {i.payments.map((p) => {
                                    const off = p.status === "reversed";
                                    return (
                                      <li
                                        key={p.collection_id}
                                        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
                                      >
                                        <span>{fmtDateShort(p.paid_at)}</span>
                                        <span className="text-muted-foreground">
                                          {METHOD_LABEL[p.method] ?? p.method}
                                        </span>
                                        <span
                                          className={
                                            "font-semibold tabular-nums " +
                                            (off ? "text-muted-foreground line-through" : "")
                                          }
                                        >
                                          {money(p.amount)}
                                        </span>
                                        {off && (
                                          <span className="text-destructive">{tl("ملغى")}</span>
                                        )}
                                        {p.receipt && (
                                          <button
                                            type="button"
                                            className="ms-auto inline-flex items-center gap-1 font-medium text-primary hover:underline"
                                            onClick={() => setReceipt(p.receipt)}
                                          >
                                            <FileText className="size-3.5" />
                                            {tl("سند قبض")} <bdi dir="ltr">من وافق</bdi>
                                          </button>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ul>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </>
          )}
        </div>
        <Dialog open={!!receipt} onOpenChange={(o) => !o && setReceipt(null)}>
          <DialogContent
            dir="rtl"
            className="max-h-[92vh] w-[96vw] max-w-3xl overflow-y-auto sm:max-w-3xl"
          >
            <DialogHeader>
              <DialogTitle>{tl("سند القبض")}</DialogTitle>
            </DialogHeader>
            {receipt && (
              <>
                <p>السند الرسمي يُقرأ من وافق فقط؛ هذا السجل يحدد الطالب ولا يزوّد بيانات السند.</p>
                <div className="flex justify-end">
                  <ReceiptButtons r={receipt} />
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </SheetContent>
    </Sheet>
  );
}
