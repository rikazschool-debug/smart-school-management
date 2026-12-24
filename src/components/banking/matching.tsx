import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Play, RefreshCw, ShieldCheck, Ban, Undo2, Download } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { askText } from "@/components/confirm";
import { Panel, TableCard, TH, TD, TR, Toolbar, Field } from "@/components/procurement/ui";
import { safeSpreadsheetCell } from "@/lib/banking/claims-model";
import {
  CLASS_LABELS,
  FACTOR_LABELS,
  MATCH_STATUS_LABELS,
  MATCH_TABS,
  MATCH_TAB_LABELS,
  SPECIAL_LABELS,
  TXN_MATCH_LABELS,
  WARNING_LABELS,
  label,
  weightsValid,
  type MatchTab,
} from "@/lib/banking/matching-model";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPC rows are untyped jsonb
type J = any;
const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await db.rpc(fn as never, args as never);
  if (error) throw error;
  return data as T;
};
const money = (v: unknown) =>
  v == null
    ? "—"
    : new Intl.NumberFormat("ar-SA-u-nu-latn", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(Number(v));
const when = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString("ar-SA-u-nu-latn", {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
const errText = (e: unknown) => {
  const m = (e as Error)?.message ?? "";
  return m.includes("conflict")
    ? "يوجد تعارض: ارفض الاقتراحات المنافسة أولًا"
    : m.includes("reason")
      ? "السبب مطلوب"
      : m.includes("not allowed")
        ? "لا تملك صلاحية هذا الإجراء"
        : m.includes("exceeds") || m.includes("fully matched")
          ? "المبلغ يتجاوز المتاح في الحركة أو الطلب"
          : m.includes("changed")
            ? "تغير الاقتراح، أعد التحميل"
            : m || "تعذر تنفيذ الإجراء";
};
const classVariant = (c: string) =>
  c === "strong" ? "default" : c === "conflict" ? "destructive" : "outline";

function Stat({ label: l, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="text-xs text-muted-foreground">{l}</div>
      <div className="mt-1 text-xl font-bold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function MatchingCenter({ schoolId }: { schoolId: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<MatchTab>("suggestions");
  const [q, setQ] = useState("");
  const [cls, setCls] = useState("");
  const [sort, setSort] = useState("score");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const f = {
    tab,
    q: q || undefined,
    class: cls || undefined,
    sort,
    limit: 25,
    offset: page * 25,
  };
  const ov = useQuery({
    queryKey: ["bank-match", schoolId, "overview"],
    queryFn: () => rpc<J>("bank_match_overview", { _school: schoolId }),
  });
  const list = useQuery({
    queryKey: ["bank-match", schoolId, "list", f],
    queryFn: () =>
      rpc<{ total: number; rows: J[] }>("bank_match_list", {
        _school: schoolId,
        _f: f,
      }),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["bank-match", schoolId] });
  async function run(scope: Record<string, string> = {}) {
    setRunning(true);
    try {
      const total = {
        txns: 0,
        claims: 0,
        new_suggestions: 0,
        strong: 0,
        conflicts: 0,
        unmatched: 0,
        duration_ms: 0,
      };
      let cursor = "",
        batches = 0;
      do {
        const r = await rpc<J>("bank_match_run", {
          _school: schoolId,
          _scope: {
            ...scope,
            batch_size: 10,
            ...(cursor ? { after_txn: cursor } : {}),
          },
        });
        for (const k of [
          "txns",
          "new_suggestions",
          "strong",
          "conflicts",
          "unmatched",
          "duration_ms",
        ] as const)
          total[k] += Number(r[k] ?? 0);
        total.claims = Number(r.claims ?? 0);
        cursor = r.has_more ? r.next_txn : "";
        batches++;
        if (batches > 1000) throw new Error("تعذر إكمال دفعات المطابقة؛ أعد التشغيل للاستئناف");
      } while (cursor);
      toast.success(
        `فُحصت ${total.txns} حركة و${total.claims} طلبًا على ${batches} دفعة: ${total.new_suggestions} اقتراح جديد، ${total.strong} قوي، ${total.conflicts} تعارض، ${total.unmatched} غير مطابقة (${total.duration_ms} مللي ثانية)`,
      );
      refresh();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setRunning(false);
    }
  }
  async function exportRows() {
    const all = await rpc<{ rows: J[] }>("bank_match_list", {
      _school: schoolId,
      _f: { ...f, limit: 200, offset: 0 },
    });
    const xlsx = await import("xlsx");
    const head = [
      "الحركة",
      "البنك",
      "مبلغ الحركة",
      "تاريخ الحركة",
      "رقم الطلب",
      "ولي الأمر",
      "الأبناء",
      "مبلغ الطلب",
      "الفرق",
      "الدرجة",
      "التصنيف",
      "الحالة",
      "سداد سابق",
      "منافسة",
    ];
    const body = all.rows.map((r) =>
      [
        r.txn?.bank_ref ?? r.txn?.id?.slice(0, 8),
        r.txn?.account?.bank,
        r.txn?.amount,
        r.txn?.date,
        r.claim?.claim_no,
        r.claim?.guardian,
        (r.claim?.students ?? []).join("، "),
        r.claim?.amount ?? r.collection?.amount,
        r.evidence?.amount_diff,
        r.confidence,
        label(CLASS_LABELS, r.classification),
        label(MATCH_STATUS_LABELS, r.status),
        r.kind === "previous" ? "نعم" : "لا",
        r.competitors,
      ].map(safeSpreadsheetCell),
    );
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([head, ...body]), "المطابقة");
    xlsx.writeFile(book, "bank-matching.xlsx");
  }
  const o = ov.data;
  return (
    <div className="space-y-4" dir="rtl">
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
        درجة الثقة قاعدة تقييم قابلة للتفسير وليست احتمالًا إحصائيًا. تأكيد المطابقة البنكية لا يسجل
        سدادًا ولا يصدر سند قبض ولا يغير رصيد الطالب؛ الاعتماد المالي في المرحلة السابعة.
      </p>
      {ov.isPending ? (
        <LoadingState />
      ) : ov.error ? (
        <ErrorState message={errText(ov.error)} onRetry={() => ov.refetch()} />
      ) : (
        o && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            <Stat
              label="الحركات الواردة"
              value={o.incoming_count}
              hint={`${money(o.incoming_amount)} ر.س في البنك`}
            />
            <Stat
              label="طلبات إثبات الحوالات"
              value={o.claims}
              hint={`${money(o.claims_amount)} ر.س مُدّعاة`}
            />
            <Stat label="مطابقات قوية مقترحة" value={o.strong} />
            <Stat label="مطابقات محتملة" value={o.possible} />
            <Stat
              label="مؤكدة بنكيًا"
              value={o.confirmed}
              hint={`${money(o.matched_amount)} ر.س مطابقة (ليست تحصيلًا)`}
            />
            <Stat label="غير مطابقة" value={o.unmatched} />
            <Stat label="بانتظار وصول الحوالة" value={o.awaiting_txn} />
            <Stat label="حالات التعارض" value={o.conflicts} />
            <Stat
              label="سدادات يدوية محتملة"
              value={o.previous_candidates}
              hint={`${o.previous_payment} مرتبطة`}
            />
            <Stat label="معكوسة ومرتجعة" value={o.reversed_count} />
            <Stat label="بانتظار الاعتماد المالي" value={o.pending_financial} />
            <Stat label="تحتاج معالجة خاصة" value={o.special} />
          </div>
        )
      )}
      <div className="flex flex-wrap gap-2">
        {MATCH_TABS.map((k) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? "default" : "outline"}
            onClick={() => {
              setTab(k);
              setPage(0);
            }}
          >
            {MATCH_TAB_LABELS[k]}
          </Button>
        ))}
      </div>
      <Toolbar
        actions={
          <>
            <Button variant="outline" disabled={running} onClick={() => void run()}>
              <Play className="me-1 size-4" />
              {running ? "جارٍ التشغيل…" : "تشغيل المطابقة"}
            </Button>
            <Button variant="outline" onClick={() => void exportRows()}>
              <Download className="me-1 size-4" />
              تصدير Excel
            </Button>
          </>
        }
      >
        <Field label="بحث">
          <Input
            aria-label="بحث برقم الطلب أو المرجع أو الاسم أو المبلغ"
            placeholder="رقم طلب، مرجع، اسم أو مبلغ"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
        </Field>
        <Field label="التصنيف">
          <select
            aria-label="تصنيف الاقتراح"
            className={selectCls()}
            value={cls}
            onChange={(e) => {
              setCls(e.target.value);
              setPage(0);
            }}
          >
            <option value="">الكل</option>
            {Object.entries(CLASS_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="الترتيب">
          <select
            aria-label="ترتيب القائمة"
            className={selectCls()}
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="score">الدرجة</option>
            <option value="date">الأحدث</option>
            <option value="amount">المبلغ</option>
          </select>
        </Field>
      </Toolbar>
      {list.isPending ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={errText(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data.rows.length ? (
        <EmptyState title="لا توجد سجلات في هذا التبويب" />
      ) : (
        <>
          <TableCard>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-sm">
                <thead>
                  <tr>
                    {[
                      "الحركة",
                      "البنك والحساب",
                      "مبلغ الحركة",
                      "التاريخ",
                      "الطلب / السداد",
                      "ولي الأمر والأبناء",
                      "المبلغ",
                      "الفرق",
                      "الدرجة",
                      "الأسباب",
                      "الحالة",
                      "",
                    ].map((h) => (
                      <th key={h} className={TH}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.data.rows.map((r) => (
                    <tr key={r.id} className={TR}>
                      <td className={TD} dir="ltr">
                        {r.txn?.bank_ref ?? r.txn?.id?.slice(0, 8)}
                      </td>
                      <td className={TD}>
                        {r.txn?.account?.bank}
                        <div className="text-xs text-muted-foreground" dir="ltr">
                          •••• {r.txn?.account?.iban_last4}
                        </div>
                      </td>
                      <td className={TD}>{money(r.txn?.amount)}</td>
                      <td className={TD}>{r.txn?.date ?? "—"}</td>
                      <td className={TD}>
                        {r.claim?.claim_no ??
                          (r.collection ? <Badge variant="outline">سداد يدوي سابق</Badge> : "—")}
                      </td>
                      <td className={TD}>
                        {r.claim?.guardian ?? r.collection?.student ?? "—"}
                        <div className="text-xs text-muted-foreground">
                          {(r.claim?.students ?? []).join("، ")}
                        </div>
                      </td>
                      <td className={TD}>{money(r.claim?.amount ?? r.collection?.amount)}</td>
                      <td className={TD}>{money(r.evidence?.amount_diff ?? 0)}</td>
                      <td className={TD}>
                        <Badge variant={classVariant(r.classification)}>
                          {r.confidence} — {label(CLASS_LABELS, r.classification)}
                        </Badge>
                        {r.competitors > 0 && (
                          <div className="text-[11px] text-destructive">{r.competitors} منافس</div>
                        )}
                      </td>
                      <td className={TD}>
                        {(r.evidence?.matched ?? [])
                          .map((k: string) => FACTOR_LABELS[k] ?? k)
                          .join("، ") || "—"}
                      </td>
                      <td className={TD}>
                        {label(MATCH_STATUS_LABELS, r.status)}
                        {r.special_case && (
                          <div className="text-[11px]">{SPECIAL_LABELS[r.special_case]}</div>
                        )}
                      </td>
                      <td className={TD}>
                        <Button size="sm" variant="ghost" onClick={() => setOpen(r.id)}>
                          مراجعة
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TableCard>
          <div className="flex items-center justify-between text-sm">
            <span>{list.data.total} سجل</span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                السابق
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={(page + 1) * 25 >= list.data.total}
                onClick={() => setPage((p) => p + 1)}
              >
                التالي
              </Button>
            </div>
          </div>
        </>
      )}
      <MatchReview id={open} onClose={() => setOpen(null)} onDone={refresh} />
    </div>
  );
}

function Side({ title, rows }: { title: string; rows: [string, React.ReactNode][] }) {
  return (
    <Panel title={title}>
      <dl className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="min-w-0 break-words">{v ?? "—"}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
function MatchReview({
  id,
  onClose,
  onDone,
}: {
  id: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const d = useQuery({
    queryKey: ["bank-match", "detail", id],
    enabled: !!id,
    queryFn: () => rpc<J>("bank_match_detail", { _match: id }),
  });
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  async function act(action: "confirm" | "reject" | "unconfirm") {
    const m = d.data;
    if (!m) return;
    const partial = action === "confirm" && amount && Number(amount) !== Number(m.claim?.amount);
    const reason =
      action === "confirm" && !partial && !m.special_case
        ? ""
        : await askText(
            action === "reject"
              ? "سبب رفض الاقتراح"
              : action === "unconfirm"
                ? "سبب إلغاء تأكيد المطابقة"
                : "سبب المطابقة الجزئية أو المختلفة",
            { required: action !== "confirm" || !!partial, long: true },
          );
    if (reason === null) return;
    setBusy(true);
    try {
      await rpc("bank_match_action", {
        _match: m.id,
        _action: action,
        _p: {
          idem_key: crypto.randomUUID(),
          reason: reason || undefined,
          amount: amount || undefined,
          expected_updated_at: m.updated_at,
        },
      });
      toast.success(
        action === "confirm"
          ? "تم تأكيد المطابقة البنكية — بانتظار الاعتماد المالي، دون تسجيل سداد"
          : action === "reject"
            ? "رُفض الاقتراح"
            : "أُلغي تأكيد المطابقة",
      );
      onDone();
      onClose();
    } catch (e) {
      toast.error(errText(e));
      void d.refetch();
    } finally {
      setBusy(false);
    }
  }
  async function classify(action: string) {
    const reason = await askText(
      action === "not_student"
        ? "سبب تصنيف الحركة كغير متعلقة برسوم الطلاب"
        : action === "duplicate"
          ? "سبب الاشتباه بالتكرار"
          : "سبب وضع الحركة قيد المراجعة",
      { required: true },
    );
    if (!reason || !d.data) return;
    try {
      await rpc("bank_txn_classify", {
        _txn: d.data.txn.id,
        _action: action,
        _reason: reason,
      });
      toast.success("حُفظ التصنيف دون تعديل بيانات الحركة الأصلية");
      onDone();
      onClose();
    } catch (e) {
      toast.error(errText(e));
    }
  }
  async function verifyPayer() {
    const reason = await askText("سبب توثيق حساب المحول لهذا الولي", {
      required: true,
    });
    if (!reason || !d.data) return;
    try {
      await rpc("bank_payer_verify", {
        _match: d.data.id,
        _shared: false,
        _reason: reason,
      });
      toast.success("وُثّق حساب المحول — لا يعني أن كل حوالاته تخص الطالب نفسه");
    } catch (e) {
      toast.error(errText(e));
    }
  }
  const m = d.data;
  const ev = m?.evidence ?? {};
  const open = m?.status === "possible";
  const live = m?.status === "confirmed" || m?.status === "pending_approval";
  return (
    <Dialog open={!!id} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>مراجعة المطابقة</DialogTitle>
        </DialogHeader>
        {d.isPending ? (
          <LoadingState />
        ) : d.error ? (
          <ErrorState message={errText(d.error)} />
        ) : (
          m && (
            <div className="space-y-4">
              <div className="grid gap-3 lg:grid-cols-3">
                <Side
                  title="الحركة البنكية"
                  rows={[
                    ["البنك", m.txn.account?.bank],
                    ["الحساب المستفيد", <span dir="ltr">•••• {m.txn.account?.iban_last4}</span>],
                    ["المبلغ", `${money(m.txn.amount)} ${m.txn.currency}`],
                    ["التاريخ والوقت", m.txn.occurred_at ? when(m.txn.occurred_at) : m.txn.date],
                    ["المرجع البنكي", <span dir="ltr">{m.txn.bank_ref ?? "—"}</span>],
                    ["اسم المحول", m.txn.payer_name],
                    ["حساب المحول", <span dir="ltr">{m.txn.payer_masked ?? "—"}</span>],
                    ["الوصف", m.txn.description],
                    ["المصدر", m.txn.source],
                    ["الحالة", label(TXN_MATCH_LABELS, m.txn.match_status)],
                  ]}
                />
                {m.claim ? (
                  <Side
                    title="طلب إثبات الحوالة"
                    rows={[
                      ["رقم الطلب", m.claim.claim_no],
                      ["ولي الأمر", m.claim.guardian],
                      ["الأبناء", (m.claim.students ?? []).join("، ")],
                      ["مبلغ الحوالة", money(m.claim.amount)],
                      ["المرجع المدخل", <span dir="ltr">{m.claim.claimed_ref ?? "—"}</span>],
                      ["تاريخ التحويل", m.claim.transfer_date],
                      ["اسم المحول المدخل", m.claim.payer_name],
                      [
                        "التوزيع المقترح",
                        (m.allocations ?? []).map((a: J) => `${money(a.amount)}`).join(" + ") ||
                          "—",
                      ],
                      ["سجل الطلب", `${(m.claim_events ?? []).length} حدث`],
                    ]}
                  />
                ) : (
                  <Side
                    title="سداد يدوي مسجل سابقًا"
                    rows={[
                      ["الطالب", m.collection?.student],
                      ["المبلغ", money(m.collection?.amount)],
                      ["تاريخ السداد", m.collection?.paid_at],
                      ["المرجع", m.collection?.ref],
                      ["المسدد", m.collection?.payer],
                      ["حالة السداد", m.collection?.status],
                      [
                        "حالة اعتماد الحوالة",
                        m.collection?.review_status === "pending"
                          ? "بانتظار اعتماد المحاسب"
                          : m.collection?.review_status === "approved"
                            ? "معتمد"
                            : m.collection?.review_status === "rejected"
                              ? "مرفوض"
                              : "لا توجد مراجعة حوالة",
                      ],
                      ["سند القبض القائم", m.collection?.receipt_number ?? "لا يوجد"],
                    ]}
                  />
                )}
                <Panel
                  title={
                    <>
                      نتيجة المقارنة{" "}
                      <Badge variant={classVariant(m.classification)}>
                        {m.confidence}/100 — {label(CLASS_LABELS, m.classification)}
                      </Badge>
                    </>
                  }
                >
                  <div className="space-y-2 text-sm">
                    <p>
                      <b>متطابق:</b>{" "}
                      {(ev.matched ?? []).map((k: string) => FACTOR_LABELS[k] ?? k).join("، ") ||
                        "—"}
                    </p>
                    <p>
                      <b>مختلف:</b>{" "}
                      {(ev.different ?? []).map((k: string) => FACTOR_LABELS[k] ?? k).join("، ") ||
                        "—"}
                    </p>
                    <p>
                      <b>غير متوفر:</b>{" "}
                      {(ev.missing ?? []).map((k: string) => FACTOR_LABELS[k] ?? k).join("، ") ||
                        "—"}
                    </p>
                    {(ev.warnings ?? []).length > 0 && (
                      <ul className="list-disc ps-5 text-amber-700 dark:text-amber-300">
                        {ev.warnings.map((w: string) => (
                          <li key={w}>{WARNING_LABELS[w] ?? w}</li>
                        ))}
                      </ul>
                    )}
                    <p className="text-muted-foreground">
                      لماذا ليست مؤكدة: تحتاج كل نتيجة في هذه المرحلة مراجعة بشرية، ولا توجد مواصفة
                      بنكية رسمية تثبت تفرد المرجع.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      إصدار القواعد {m.rules_version} — وقت التقييم {when(ev.scored_at)}
                    </p>
                    {m.alternatives?.length > 0 && (
                      <div>
                        <b>مطابقات بديلة:</b>
                        <ul className="ps-4">
                          {m.alternatives.map((a: J) => (
                            <li key={a.id}>
                              {a.claim ? (a.claim.claim_no ?? "طلب إثبات حوالة") : "سداد يدوي سابق"}{" "}
                              — {a.confidence} ({label(CLASS_LABELS, a.classification)}،{" "}
                              {label(MATCH_STATUS_LABELS, a.status)})
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {m.history?.length > 0 && (
                      <div>
                        <b>سجل القرارات:</b>
                        <ul className="ps-4 text-xs">
                          {m.history.map((h: J, i: number) => (
                            <li key={i}>
                              {when(h.at)} — {h.action}
                              {h.actor ? ` — ${h.actor}` : ""}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </Panel>
              </div>
              <div className="flex flex-wrap items-end gap-2 border-t pt-3">
                {open && m.caps?.confirm && (
                  <>
                    <Field label="المبلغ المطابق (اختياري للجزئي)">
                      <Input
                        dir="ltr"
                        inputMode="decimal"
                        className="w-36"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder={String(
                          Math.min(Number(m.txn.amount), Number(m.claim?.amount ?? m.txn.amount)),
                        )}
                      />
                    </Field>
                    <Button
                      disabled={busy || m.classification === "conflict"}
                      title={
                        m.classification === "conflict"
                          ? "ارفض الاقتراحات المنافسة أولًا"
                          : undefined
                      }
                      onClick={() => void act("confirm")}
                    >
                      <ShieldCheck className="me-1 size-4" />
                      تأكيد المطابقة البنكية
                    </Button>
                  </>
                )}
                {open && m.caps?.reject && (
                  <Button variant="outline" disabled={busy} onClick={() => void act("reject")}>
                    <Ban className="me-1 size-4" />
                    رفض الاقتراح
                  </Button>
                )}
                {live && m.caps?.unconfirm && (
                  <Button variant="outline" disabled={busy} onClick={() => void act("unconfirm")}>
                    <Undo2 className="me-1 size-4" />
                    إلغاء التأكيد
                  </Button>
                )}
                {live && m.claim && m.caps?.payer_verify && m.txn.payer_masked && (
                  <Button variant="outline" onClick={() => void verifyPayer()}>
                    توثيق حساب المحول
                  </Button>
                )}
                {open && m.caps?.classify && (
                  <>
                    <Button variant="ghost" onClick={() => void classify("review")}>
                      وضع قيد المراجعة
                    </Button>
                    <Button variant="ghost" onClick={() => void classify("duplicate")}>
                      اشتباه تكرار
                    </Button>
                    <Button variant="ghost" onClick={() => void classify("not_student")}>
                      غير متعلقة برسوم الطلاب
                    </Button>
                  </>
                )}
                {m.classification === "conflict" && open && (
                  <p className="text-sm text-destructive">
                    لا يمكن التأكيد مع وجود تعارض قائم؛ ارفض الاقتراحات المنافسة مع السبب أولًا.
                  </p>
                )}
              </div>
            </div>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

export function PayerAccounts({ schoolId }: { schoolId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["bank-match", schoolId, "payers"],
    queryFn: () => rpc<J[]>("bank_payer_list", { _school: schoolId }),
  });
  async function revoke(id: string) {
    const reason = await askText("سبب إلغاء التوثيق", { required: true });
    if (!reason) return;
    try {
      await rpc("bank_payer_revoke", { _id: id, _reason: reason });
      toast.success("أُلغي التوثيق وحُفظ في السجل");
      void qc.invalidateQueries({
        queryKey: ["bank-match", schoolId, "payers"],
      });
    } catch (e) {
      toast.error(errText(e));
    }
  }
  return (
    <Panel title="حسابات المحولين الموثقة" count={q.data?.length}>
      <p className="mb-3 text-sm text-muted-foreground">
        يُوثق الحساب من مطابقة مؤكدة فقط، ويُعرض مقنّعًا. وجوده يرفع الثقة ولا يعني أن كل حوالاته
        تخص الطالب نفسه.
      </p>
      {q.isPending ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={errText(q.error)} />
      ) : !q.data.length ? (
        <EmptyState title="لا توجد حسابات موثقة" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {["ولي الأمر", "الحساب", "اسم المحول", "مشترك", "الحالة", "التوثيق", ""].map(
                  (h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {q.data.map((p) => (
                <tr key={p.id} className={TR}>
                  <td className={TD}>{p.guardian}</td>
                  <td className={TD} dir="ltr">
                    {p.masked ?? "—"}
                  </td>
                  <td className={TD}>{p.payer_name ?? "—"}</td>
                  <td className={TD}>{p.shared ? "نعم" : "لا"}</td>
                  <td className={TD}>
                    <Badge variant={p.status === "verified" ? "default" : "outline"}>
                      {p.status === "verified" ? "موثق" : "ملغى"}
                    </Badge>
                    {p.revoke_reason && <div className="text-xs">{p.revoke_reason}</div>}
                  </td>
                  <td className={TD}>
                    {when(p.verified_at)} — {p.verified_by ?? "—"}
                  </td>
                  <td className={TD}>
                    {p.status === "verified" && (
                      <Button size="sm" variant="ghost" onClick={() => void revoke(p.id)}>
                        إلغاء
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export function MatchingSettings({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["bank-match-settings", orgId],
    queryFn: () => rpc<J>("bank_match_settings_get", { _org: orgId }),
  });
  const [draft, setDraft] = useState<J | null>(null);
  const v = draft ?? q.data;
  async function save() {
    if (!weightsValid(v)) {
      toast.error("مجموع الأوزان يجب أن يساوي 100");
      return;
    }
    try {
      await rpc("bank_match_settings_save", { _org: orgId, _p: v });
      toast.success("حُفظت الإعدادات بإصدار قواعد جديد");
      setDraft(null);
      void qc.invalidateQueries({ queryKey: ["bank-match-settings", orgId] });
    } catch (e) {
      toast.error(errText(e));
    }
  }
  if (q.isPending) return <LoadingState />;
  if (q.error) return <ErrorState message={errText(q.error)} />;
  const num = (k: string, l: string) => (
    <Field label={l} key={k}>
      <Input
        dir="ltr"
        inputMode="numeric"
        className="w-24"
        value={v[k]}
        onChange={(e) => setDraft({ ...v, [k]: Number(e.target.value) || 0 })}
      />
    </Field>
  );
  return (
    <Panel
      title={
        <>
          إعدادات محرك المطابقة <Badge variant="outline">إصدار القواعد {v.rules_version}</Badge>
        </>
      }
      actions={
        <Button onClick={() => void save()}>
          <RefreshCw className="me-1 size-4" />
          حفظ
        </Button>
      }
    >
      <p className="mb-3 text-sm text-muted-foreground">
        الأوزان أولية وليست مبنية على عينات بنكية حقيقية. الشروط الإلزامية (المدرسة، الحساب
        المستفيد، العملة، اتجاه الحركة) لا تعوضها النقاط.
      </p>
      <div className="flex flex-wrap gap-3">
        {num("w_ref", "المرجع")}
        {num("w_amount", "المبلغ")}
        {num("w_payer", "حساب المحول")}
        {num("w_date", "التاريخ")}
        {num("w_name", "اسم المحول")}
        {num("w_bank", "البنك المحول")}
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        {num("strong_min", "حد القوي")}
        {num("possible_min", "حد المحتمل")}
        {num("weak_min", "حد الضعيف")}
        {num("conflict_gap", "فرق التعارض")}
        {num("date_window_days", "نافذة التاريخ (أيام)")}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={!!v.auto_run} onCheckedChange={(c) => setDraft({ ...v, auto_run: c })} />
          التشغيل التلقائي للاقتراحات
        </label>
      </div>
      <p className="mt-2 text-xs">
        مجموع الأوزان:{" "}
        {["w_ref", "w_amount", "w_payer", "w_date", "w_name", "w_bank"].reduce(
          (s, k) => s + Number(v[k] ?? 0),
          0,
        )}{" "}
        / 100
      </p>
    </Panel>
  );
}
