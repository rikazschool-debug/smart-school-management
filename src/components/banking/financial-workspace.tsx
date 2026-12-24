import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Printer, RefreshCw, ShieldCheck, ScrollText } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Field, TableCard, Toolbar, TH, TD } from "@/components/procurement/ui";
import { ReceiptButtons } from "@/components/student-finance/finance-tools";
import { safeSpreadsheetCell } from "@/lib/banking/claims-model";
import { printReport, exportPagePdf, exportXlsx } from "@/lib/export";
import { brandHeaderHtml, getExportBrand } from "@/lib/export-brand";
import { ReportRequestFence, settlementExportRows } from "@/lib/banking/report-scope";
import { TransactionPreparation, LateProofAttachment } from "./proofless-controls";
import { TransactionVerification } from "./transaction-verification";

type J = Row;
export async function financialRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name as never, args as never);
  if (error) throw error;
  return data as T;
}
export interface FinancialCaps {
  enabled: boolean;
  view: boolean;
  approve: boolean;
  reverse: boolean;
  settlement: boolean;
  settlement_approve: boolean;
  settlement_reopen: boolean;
}
export function useFinancialCapabilities(schoolId: string) {
  return useQuery({
    queryKey: ["bank-financial", schoolId, "caps"],
    retry: false,
    queryFn: async () => {
      try {
        return await financialRpc<FinancialCaps>("bank_financial_capabilities", {
          _school: schoolId,
        });
      } catch (error) {
        if ((error as { code?: string }).code === "PGRST202") return null;
        throw error;
      }
    },
  });
}
const money = (v: unknown) =>
  v == null
    ? "—"
    : Number(v).toLocaleString("ar-SA-u-nu-latn", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const states: Record<string, string> = {
  pending: "بانتظار الاعتماد",
  approved: "معتمد",
  partial: "معتمد جزئيًا",
  rejected: "مرفوض",
  review: "إعادة مراجعة",
  needs_info: "استكمال معلومات",
  suspended: "موقوف",
  reversed: "معكوس",
};
const settlementKinds: Record<string, string> = {
  posted: "مطابق ومحصل",
  difference: "فرق مبلغ",
  unmatched: "حركة دون سداد",
  manual_unlinked: "سداد دون حركة",
  unallocated: "مبلغ غير موزع",
  possible_duplicate: "تكرار محتمل",
  reversal_pending: "ارتجاع غير معالج",
  reversed: "معكوس ومعالج",
  bank_fee: "رسوم بنكية",
  not_student: "غير متعلق بالطلاب",
  outgoing: "حركة صادرة",
};
const errorMessage = (error: unknown) =>
  (error as Error).message.includes("changed")
    ? "تغيرت البيانات؛ أعد تحميل المستحقات"
    : (error as Error).message.includes("permission")
      ? "لا تملك الصلاحية الحالية لهذا الإجراء"
      : (error as Error).message;

async function spreadsheet(name: string, headers: string[], rows: unknown[][]) {
  exportXlsx(
    {
      title: name,
      school: getExportBrand().name,
      filters: [],
      note: "الصفحة الحالية",
    },
    headers,
    rows.map((row) => row.map(safeSpreadsheetCell)),
  );
}

export function FinancialApproval({ schoolId }: { schoolId: string }) {
  return <FinancialApprovalScope key={schoolId} schoolId={schoolId} />;
}
function FinancialApprovalScope({ schoolId }: { schoolId: string }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["bank-financial", schoolId, "queue", q, page],
    queryFn: () =>
      financialRpc<{ total: number; rows: J[] }>("bank_finance_queue", {
        _school: schoolId,
        _f: { q, offset: page * 25, limit: 25 },
      }),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["bank-financial", schoolId] });
    void qc.invalidateQueries({ queryKey: ["sf"] });
    void qc.invalidateQueries({ queryKey: ["bank-match", schoolId] });
  };
  return (
    <div className="space-y-4" dir="rtl">
      <Toolbar
        actions={
          <Button variant="outline" onClick={refresh}>
            <RefreshCw className="size-4" />
            تحديث
          </Button>
        }
      >
        <Field label="بحث">
          <Input
            aria-label="بحث في الاعتماد المالي"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
            placeholder="المرجع البنكي"
          />
        </Field>
      </Toolbar>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : !query.data.rows.length ? (
        <EmptyState title="لا توجد مطابقات جاهزة للاعتماد المالي" />
      ) : (
        <>
          <TableCard>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-sm">
                <thead>
                  <tr>
                    {["المرجع", "طلب الإثبات", "مبلغ الحركة", "المبلغ المطابق", "الحالة", ""].map(
                      (h) => (
                        <th key={h} className={TH}>
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {query.data.rows.map((row) => (
                    <tr key={row["id"]}>
                      <td className={TD}>{row["bank_ref"]}</td>
                      <td className={TD}>{row["claim_no"] ?? "سداد سابق"}</td>
                      <td className={TD}>{money(row["amount"])}</td>
                      <td className={TD}>{money(row["matched_amount"])}</td>
                      <td className={TD}>
                        <Badge variant="outline">
                          {states[row["financial_decision"]] ?? row["financial_decision"]}
                        </Badge>
                      </td>
                      <td className={TD}>
                        <Button size="sm" variant="outline" onClick={() => setSelected(row["id"])}>
                          مراجعة واعتماد
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TableCard>
          <div className="flex justify-between gap-2">
            <span>{query.data.total} نتيجة</span>
            <div className="flex gap-2">
              <Button variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                السابق
              </Button>
              <Button
                variant="outline"
                disabled={(page + 1) * 25 >= query.data.total}
                onClick={() => setPage((p) => p + 1)}
              >
                التالي
              </Button>
            </div>
          </div>
        </>
      )}
      <TransactionPreparation
        schoolId={schoolId}
        onPrepared={(id) => {
          setSelected(id);
          refresh();
        }}
      />
      {selected && (
        <ApprovalDetail
          key={selected}
          schoolId={schoolId}
          id={selected}
          onClose={() => setSelected(null)}
          onDone={refresh}
        />
      )}
    </div>
  );
}

function ApprovalDetail({
  id,
  schoolId,
  onClose,
  onDone,
}: {
  id: string;
  schoolId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const detail = useQuery({
    queryKey: ["bank-financial", schoolId, "detail", id],
    queryFn: () => financialRpc<J>("bank_finance_detail", { _match: id }),
  });
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const d = detail.data?.["transaction"]?.school_id === schoolId ? detail.data : undefined;
  async function approve() {
    if (!d || !(await ask("اعتماد التوزيع وإصدار سندات القبض؟"))) return;
    const students = (d["students"] ?? [])
      .map((s: J) => ({
        student_id: s["id"],
        allocations: (s["obligations"] ?? [])
          .filter((b: J) => Number(amounts[b["id"]]) > 0)
          .map((b: J) => ({
            obligation_id: b["id"],
            amount: Number(amounts[b["id"]]),
          })),
      }))
      .filter((s: { allocations: unknown[] }) => s.allocations.length);
    setBusy(true);
    try {
      await financialRpc("bank_finance_approve", {
        _match: id,
        _key: key,
        _p: {
          revision: d["revision"],
          ...(d["match"]["kind"] === "previous"
            ? { previous_ids: [d["match"]["collection_id"]] }
            : { students }),
        },
      });
      toast.success("اعتمدت العملية وسندات القبض");
      onDone();
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
      void detail.refetch();
    } finally {
      setBusy(false);
    }
  }
  async function decide(action: string) {
    const reason = await askText(
      action === "rejected" ? "سبب رفض الاعتماد" : "سبب إعادة المراجعة",
      { required: true },
    );
    if (!reason) return;
    setBusy(true);
    try {
      await financialRpc("bank_finance_decide", {
        _match: id,
        _action: action,
        _reason: reason,
      });
      onDone();
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>مراجعة الاعتماد المالي</DialogTitle>
        </DialogHeader>
        {detail.isPending ? (
          <LoadingState />
        ) : detail.error ? (
          <ErrorState message={errorMessage(detail.error)} />
        ) : (
          d && (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">المرجع</dt>
                  <dd>{d["transaction"]["bank_ref"]}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">المبلغ المطابق</dt>
                  <dd>{money(d["match"]["matched_amount"])} ر.س</dd>
                </div>
              </dl>
              {(d["students"] ?? []).map((s: J) => (
                <section key={s["id"]} className="space-y-2 border-t pt-3">
                  <h3 className="font-semibold">{s["name"]}</h3>
                  {(s["obligations"] ?? []).map((b: J) => (
                    <div
                      key={b["id"]}
                      className="grid grid-cols-[minmax(0,1fr)_8rem] items-end gap-3"
                    >
                      <div className="text-sm">
                        {b["kind"] === "transport" ? "النقل" : "الرسوم الدراسية"} — الفصل{" "}
                        {b["term"]}
                        <p className="text-muted-foreground">
                          المتبقي: {money(b["balance"]?.remaining)} ر.س
                        </p>
                      </div>
                      <Input
                        aria-label={`تخصيص ${s["name"]} ${b["kind"]}`}
                        dir="ltr"
                        type="number"
                        min="0"
                        step="0.01"
                        value={amounts[b["id"]] ?? ""}
                        onChange={(e) =>
                          setAmounts((v) => ({
                            ...v,
                            [b["id"]]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </section>
              ))}
              <CreditControls
                d={d}
                onDone={() => {
                  onDone();
                  void detail.refetch();
                }}
              />
              <ReturnControls
                d={d}
                onDone={() => {
                  onDone();
                  void detail.refetch();
                }}
              />
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <Button disabled={busy || !d["can_approve"]} onClick={() => void approve()}>
                  <ShieldCheck className="size-4" />
                  اعتماد وإصدار السندات
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void decide("rejected")}>
                  رفض
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void decide("review")}>
                  إعادة للمراجعة
                </Button>
              </div>
            </div>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreditControls({ d, onDone }: { d: J; onDone: () => void }) {
  const group = d["groups"]?.[0];
  const [studentId, setStudentId] = useState("");
  const [amount, setAmount] = useState("");
  const [target, setTarget] = useState("");
  const [useAmount, setUseAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [creditKey, setCreditKey] = useState(() => crypto.randomUUID());
  const [useKey, setUseKey] = useState(() => crypto.randomUUID());
  const student = (d["students"] ?? []).find((s: J) => s["id"] === studentId) ?? d["students"]?.[0];
  const holding = student?.["obligations"]?.find(
    (b: J) => b["kind"] === "credit" && Number(b["balance"]?.credit) > 0,
  );
  const targets = (student?.["obligations"] ?? []).filter(
    (b: J) => b["kind"] !== "credit" && Number(b["balance"]?.remaining) > 0,
  );
  if (!group || !d["can_approve"]) return null;
  async function createCredit() {
    const sid = student?.["id"] ?? studentId;
    if (
      !sid ||
      Number(amount) <= 0 ||
      !(await ask("اعتماد المبلغ المتبقي رصيدًا دائنًا ممولًا من الحوالة؟"))
    )
      return;
    setBusy(true);
    try {
      await financialRpc("bank_finance_credit", {
        _group: group["id"],
        _key: creditKey,
        _p: {
          student_id: sid,
          claim_id: d["match"]["claim_id"],
          amount: Number(amount),
          reason: "اعتماد فائض الحوالة كرصيد دائن",
        },
      });
      toast.success("أُنشئ الرصيد الدائن وسنده دون تحصيل مكرر");
      setAmount("");
      setCreditKey(crypto.randomUUID());
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function applyCredit() {
    if (
      !holding ||
      !target ||
      Number(useAmount) <= 0 ||
      !(await ask("استخدام الرصيد الدائن على المستحق المحدد؟"))
    )
      return;
    setBusy(true);
    try {
      await financialRpc("bank_credit_use", {
        _group: group["id"],
        _key: useKey,
        _p: {
          source_obligation_id: holding["id"],
          target_obligation_id: target,
          amount: Number(useAmount),
          reason: "استخدام رصيد دائن على مستحق الطالب",
        },
      });
      toast.success("استُخدم الرصيد دون إنشاء سداد أو سند جديد");
      setUseAmount("");
      setUseKey(crypto.randomUUID());
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 border-t pt-3">
      <h3 className="font-semibold">الرصيد الدائن</h3>
      {Number(group["unallocated_amount"]) > 0 && d["match"]["claim_id"] && (
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
          <select
            aria-label="طالب الرصيد الدائن"
            className={selectCls()}
            value={student?.["id"] ?? ""}
            onChange={(e) => setStudentId(e.target.value)}
          >
            <option value="">اختر الطالب</option>
            {d["students"]?.map((s: J) => (
              <option key={s["id"]} value={s["id"]}>
                {s["name"]}
              </option>
            ))}
          </select>
          <Input
            aria-label="مبلغ الرصيد الدائن"
            type="number"
            dir="ltr"
            min="0"
            step="0.01"
            max={group["unallocated_amount"]}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={String(group["unallocated_amount"])}
          />
          <Button variant="outline" disabled={busy || !student} onClick={() => void createCredit()}>
            اعتماد كرصيد دائن
          </Button>
        </div>
      )}
      {holding && (
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
          <select
            aria-label="مستحق استخدام الرصيد"
            className={selectCls()}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">اختر المستحق — المتاح {money(holding["balance"]?.credit)}</option>
            {targets.map((b: J) => (
              <option key={b["id"]} value={b["id"]}>
                {b["kind"] === "transport" ? "النقل" : "الرسوم"} — الفصل {b["term"]} — المتبقي{" "}
                {money(b["balance"]?.remaining)}
              </option>
            ))}
          </select>
          <Input
            aria-label="مبلغ استخدام الرصيد"
            type="number"
            dir="ltr"
            min="0"
            step="0.01"
            value={useAmount}
            onChange={(e) => setUseAmount(e.target.value)}
          />
          <Button variant="outline" disabled={busy || !target} onClick={() => void applyCredit()}>
            استخدام الرصيد
          </Button>
        </div>
      )}
    </section>
  );
}

function ReturnControls({ d, onDone }: { d: J; onDone: () => void }) {
  const group = d["groups"]?.[0];
  const evidence = d["return_evidence"] ?? [];
  const [evidenceId, setEvidenceId] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [unwinds, setUnwinds] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  if (
    !group ||
    !evidence.length ||
    !d["can_reverse"] ||
    !["approved", "partially_cancelled"].includes(group["status"])
  )
    return null;
  const moves = (d["students"] ?? []).flatMap((s: J) =>
    (s["credit_moves"] ?? []).filter(
      (m: J) => m["kind"] === "apply" && Number(m["amount"]) - Number(m["unwound"] ?? 0) > 0,
    ),
  );
  async function submit() {
    if (!evidenceId) return;
    const reason = await askText("سبب معالجة الارتجاع البنكي", {
      required: true,
    });
    if (!reason) return;
    const lines = (group["allocations"] ?? [])
      .filter((a: J) => Number(amounts[a["id"]]) > 0)
      .map((a: J) => ({
        obligation_id: a["obligation_id"],
        amount: Number(amounts[a["id"]]),
      }));
    const credit_unwinds = moves
      .filter((m: J) => Number(unwinds[m["id"]]) > 0)
      .map((m: J) => ({ move_id: m["id"], amount: Number(unwinds[m["id"]]) }));
    if (!lines.length) {
      toast.error("أدخل مبلغ الارتجاع على تخصيص أصلي واحد على الأقل");
      return;
    }
    setBusy(true);
    try {
      await financialRpc("bank_finance_return", {
        _group: group["id"],
        _key: key,
        _p: { reason, evidence_ids: [evidenceId], lines, credit_unwinds },
      });
      toast.success("عولج الارتجاع وحُفظ السند الأصلي والتسلسل الرقابي");
      setAmounts({});
      setUnwinds({});
      setKey(crypto.randomUUID());
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 border-t pt-3">
      <h3 className="font-semibold">معالجة ارتجاع بنكي</h3>
      <select
        aria-label="دليل الارتجاع البنكي"
        className={selectCls()}
        value={evidenceId}
        onChange={(e) => setEvidenceId(e.target.value)}
      >
        <option value="">اختر حركة الارتجاع المؤكدة</option>
        {evidence.map((e: J) => (
          <option key={e["id"]} value={e["id"]}>
            {e["bank_ref"]} — {money(e["amount"])} ر.س
          </option>
        ))}
      </select>
      {group["allocations"]?.map((a: J) => (
        <div
          key={a["id"]}
          className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3 text-sm"
        >
          <span>
            {a["student"]} — {a["kind"] === "credit" ? "رصيد دائن" : "تخصيص أصلي"} — المتاح للعكس{" "}
            {money(Number(a["amount"]) - Number(a["returned"] ?? 0))}
          </span>
          <Input
            aria-label={`ارتجاع تخصيص ${a["student"]}`}
            type="number"
            dir="ltr"
            min="0"
            step="0.01"
            value={amounts[a["id"]] ?? ""}
            onChange={(e) => setAmounts((v) => ({ ...v, [a["id"]]: e.target.value }))}
          />
        </div>
      ))}
      {!!moves.length && (
        <div className="space-y-2 border-s-2 ps-3">
          <p className="text-sm text-warning">
            استُخدم جزء من الرصيد؛ حدد صراحة ما يجب فكه عند الحاجة. لن يعالجه النظام تلقائيًا.
          </p>
          {moves.map((m: J) => (
            <div
              key={m["id"]}
              className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3 text-sm"
            >
              <span>
                فك استخدام الرصيد — المتاح {money(Number(m["amount"]) - Number(m["unwound"] ?? 0))}
              </span>
              <Input
                aria-label="مبلغ فك استخدام الرصيد"
                type="number"
                dir="ltr"
                min="0"
                step="0.01"
                value={unwinds[m["id"]] ?? ""}
                onChange={(e) => setUnwinds((v) => ({ ...v, [m["id"]]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      )}
      <Button variant="outline" disabled={busy || !evidenceId} onClick={() => void submit()}>
        اعتماد معالجة الارتجاع
      </Button>
    </section>
  );
}

export function OperationTracker({ orgId, schoolId }: { orgId: string; schoolId?: string }) {
  return (
    <OperationTrackerScope
      key={`${orgId}:${schoolId ?? "group"}`}
      orgId={orgId}
      {...(schoolId ? { schoolId } : {})}
    />
  );
}
function OperationTrackerScope({ orgId, schoolId }: { orgId: string; schoolId?: string }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    min: "",
    max: "",
    direction: "",
    bank: "",
  });
  const query = useQuery({
    queryKey: ["bank-operations", orgId, schoolId, q, filters, page],
    queryFn: () =>
      financialRpc<{ total: number; rows: J[] }>("bank_operation_list", {
        _org: orgId,
        _school: schoolId ?? null,
        _f: { q, ...filters, limit: 25, offset: page * 25 },
      }),
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["bank-operation", orgId, schoolId, selected],
    enabled: !!selected,
    queryFn: () => financialRpc<J>("bank_operation_detail", { _txn: selected }),
  });
  const headers = ["المرجع", "المدرسة", "البنك", "الحركة", "تحصيل الطلاب", "الحالة"];
  const rows = (query.data?.rows ?? []).map((r) => [
    r["bank_ref"],
    r["school"],
    r["bank"],
    r["amount"],
    r["collected"],
    r["match_status"],
  ]);
  const d =
    detail.data?.["transaction"]?.org_id === orgId &&
    (!schoolId || detail.data?.["transaction"]?.school_id === schoolId)
      ? detail.data
      : undefined;
  if ((query.error as { code?: string } | null)?.code === "PGRST202") return null;
  return (
    <section className="space-y-4" dir="rtl">
      <Toolbar
        actions={
          <>
            <Button
              variant="outline"
              disabled={!rows.length}
              onClick={() => void spreadsheet("bank-operations", headers, rows)}
            >
              <Download className="size-4" />
              Excel
            </Button>
            <Button
              variant="outline"
              disabled={!rows.length}
              onClick={() =>
                printReport({ title: "سجل العمليات البنكية", filters: [] }, headers, rows)
              }
            >
              <Printer className="size-4" />
              طباعة
            </Button>
          </>
        }
      >
        <Field label="بحث">
          <Input
            aria-label="بحث بالمرجع أو سند القبض"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
            placeholder="مرجع، سند، طالب، ولي أمر، محاسب"
          />
        </Field>
        <Field label="من تاريخ">
          <Input
            aria-label="عمليات من تاريخ"
            type="date"
            value={filters.from}
            onChange={(e) => {
              setFilters((v) => ({ ...v, from: e.target.value }));
              setPage(0);
            }}
          />
        </Field>
        <Field label="إلى تاريخ">
          <Input
            aria-label="عمليات إلى تاريخ"
            type="date"
            value={filters.to}
            onChange={(e) => {
              setFilters((v) => ({ ...v, to: e.target.value }));
              setPage(0);
            }}
          />
        </Field>
        <Field label="أقل مبلغ">
          <Input
            aria-label="أقل مبلغ للعمليات"
            type="number"
            dir="ltr"
            value={filters.min}
            onChange={(e) => {
              setFilters((v) => ({ ...v, min: e.target.value }));
              setPage(0);
            }}
          />
        </Field>
        <Field label="أعلى مبلغ">
          <Input
            aria-label="أعلى مبلغ للعمليات"
            type="number"
            dir="ltr"
            value={filters.max}
            onChange={(e) => {
              setFilters((v) => ({ ...v, max: e.target.value }));
              setPage(0);
            }}
          />
        </Field>
        <Field label="نوع الحركة">
          <select
            aria-label="نوع حركة العمليات"
            className={selectCls()}
            value={filters.direction}
            onChange={(e) => {
              setFilters((v) => ({ ...v, direction: e.target.value }));
              setPage(0);
            }}
          >
            <option value="">الكل</option>
            <option value="in">وارد</option>
            <option value="out">صادر</option>
            <option value="return">ارتجاع</option>
            <option value="reversal">عكس</option>
          </select>
        </Field>
        <Field label="البنك">
          <Input
            aria-label="رمز بنك العمليات"
            value={filters.bank}
            onChange={(e) => {
              setFilters((v) => ({ ...v, bank: e.target.value }));
              setPage(0);
            }}
            placeholder="مثل MOCK"
          />
        </Field>
      </Toolbar>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState message={errorMessage(query.error)} />
      ) : !rows.length ? (
        <EmptyState title="لا توجد عمليات مطابقة للبحث" />
      ) : (
        <TableCard>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-sm">
              <thead>
                <tr>
                  {[...headers, ""].map((h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {query.data?.rows.map((r, index) => (
                  <tr key={r["id"]}>
                    {rows[index]?.map((cell, i) => (
                      <td key={i} className={TD}>
                        {typeof cell === "number" ? money(cell) : String(cell ?? "—")}
                      </td>
                    ))}
                    <td className={TD}>
                      <Button size="sm" variant="ghost" onClick={() => setSelected(r["id"])}>
                        <ScrollText className="size-4" />
                        ملف الحوالة
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TableCard>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          السابق
        </Button>
        <Button
          variant="outline"
          disabled={!query.data || (page + 1) * 25 >= query.data.total}
          onClick={() => setPage((p) => p + 1)}
        >
          التالي
        </Button>
      </div>
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent dir="rtl" className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>ملف الحوالة والتسلسل الزمني</DialogTitle>
          </DialogHeader>
          {detail.isPending ? (
            <LoadingState />
          ) : detail.error ? (
            <ErrorState message={errorMessage(detail.error)} />
          ) : (
            d && (
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">
                  {d["transaction"]["bank_ref"]} — {money(d["transaction"]["amount"])} ر.س
                </h3>
                <p>
                  {d["account"]?.school} — {d["account"]?.bank} — <bdi>{d["account"]?.account}</bdi>
                </p>
                <TransactionVerification
                  key={d["transaction"]["id"]}
                  transactionId={d["transaction"]["id"]}
                  schoolId={d["transaction"]["school_id"]}
                  status={d["transaction"]["status"]}
                  onDone={() => {
                    void detail.refetch();
                    void query.refetch();
                  }}
                />
                <section>
                  <h3 className="mb-2 font-semibold">طلبات إثبات الحوالة</h3>
                  {d["claims"]?.map((c: J) => (
                    <p key={c["id"]}>
                      {c["claim_no"]} — {c["guardian"]} — {states[c["status"]] ?? c["status"]}
                    </p>
                  ))}
                  <LateProofAttachment
                    key={d["transaction"]["id"]}
                    transactionId={d["transaction"]["id"]}
                    onDone={() => {
                      void detail.refetch();
                    }}
                  />
                </section>
                <section>
                  <h3 className="mb-2 font-semibold">السدادات وسندات القبض</h3>
                  {d["collections"]?.map((c: J) => (
                    <div
                      key={c["id"]}
                      className="flex flex-wrap items-center justify-between gap-3 border-b py-2"
                    >
                      <span>
                        {c["student"]} — {money(c["amount"])} ر.س
                      </span>
                      {c["receipt"] && <ReceiptButtons r={c["receipt"]} />}
                    </div>
                  ))}
                </section>
                <section>
                  <h3 className="mb-2 font-semibold">التسلسل الزمني</h3>
                  <ol className="space-y-3 border-s-2 ps-4">
                    {d["timeline"]?.map((e: J) => (
                      <li key={e["id"]} className="text-sm">
                        <b>{e["action"]}</b>
                        <p className="text-xs text-muted-foreground">
                          {new Date(e["at"]).toLocaleString("ar-SA-u-nu-latn", {
                            timeZone: "Asia/Riyadh",
                          })}{" "}
                          — {e["actor"] ?? "النظام"}
                        </p>
                        <p className="break-all text-xs text-muted-foreground" dir="ltr">
                          {e["correlation_id"]}
                        </p>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function BankSettlement({ schoolId }: { schoolId: string }) {
  return <BankSettlementScope key={schoolId} schoolId={schoolId} />;
}
function BankSettlementScope({ schoolId }: { schoolId: string }) {
  const [account, setAccount] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [result, setResult] = useState<J | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accounts = useQuery({
    queryKey: ["bank-financial", schoolId, "settlement-accounts"],
    queryFn: () => financialRpc<J[]>("bank_settlement_accounts", { _school: schoolId }),
  });
  const fence = useRef(new ReportRequestFence());
  const invalidate = () => {
    fence.current.invalidate();
    setResult(null);
    setError("");
    setBusy(false);
  };
  const headers = ["المرجع", "التصنيف", "المبلغ البنكي", "تحصيل الطلاب"];
  const rows = settlementExportRows(result?.["lines"] ?? [], settlementKinds);
  async function preview() {
    const token = fence.current.begin();
    setResult(null);
    setBusy(true);
    setError("");
    try {
      const next = await financialRpc<J>("bank_settlement_preview", {
        _account: account,
        _from: from,
        _to: to,
      });
      if (fence.current.current(token)) setResult(next);
    } catch (e) {
      if (fence.current.current(token)) setError(errorMessage(e));
    } finally {
      if (fence.current.current(token)) setBusy(false);
    }
  }
  async function save() {
    const token = fence.current.begin();
    setResult(null);
    setBusy(true);
    setError("");
    try {
      await financialRpc("bank_settlement_save", {
        _account: account,
        _from: from,
        _to: to,
      });
      const next = await financialRpc<J>("bank_settlement_preview", {
        _account: account,
        _from: from,
        _to: to,
      });
      if (fence.current.current(token)) {
        setResult(next);
        toast.success("حُفظ إصدار التسوية دون اعتماد");
      }
    } catch (e) {
      if (fence.current.current(token)) setError(errorMessage(e));
    } finally {
      if (fence.current.current(token)) setBusy(false);
    }
  }
  async function decide(action: "approve" | "reopen") {
    const reason = await askText(
      action === "approve" ? "سبب اعتماد التسوية" : "سبب إعادة فتح التسوية",
      { required: true },
    );
    if (!reason) return;
    const priorId = result?.["settlement"]?.id;
    const token = fence.current.begin();
    setResult(null);
    setBusy(true);
    setError("");
    try {
      const id =
        action === "approve"
          ? await financialRpc<string>("bank_settlement_save", {
              _account: account,
              _from: from,
              _to: to,
            })
          : priorId;
      if (!id) throw new Error("احفظ إصدار التسوية أولًا");
      await financialRpc("bank_settlement_decide", {
        _id: id,
        _action: action,
        _reason: reason,
      });
      const next = await financialRpc<J>("bank_settlement_preview", {
        _account: account,
        _from: from,
        _to: to,
      });
      if (fence.current.current(token)) {
        setResult(next);
        toast.success(action === "approve" ? "اعتمدت التسوية" : "أعيد فتح التسوية للمراجعة");
      }
    } catch (e) {
      if (fence.current.current(token)) setError(errorMessage(e));
    } finally {
      if (fence.current.current(token)) setBusy(false);
    }
  }
  return (
    <div className="space-y-4" dir="rtl">
      <Toolbar
        actions={
          <Button disabled={busy || !account || !from || !to} onClick={() => void preview()}>
            عرض التسوية
          </Button>
        }
      >
        <Field label="الحساب البنكي">
          <select
            aria-label="حساب التسوية"
            className={selectCls()}
            value={account}
            onChange={(e) => {
              invalidate();
              setAccount(e.target.value);
            }}
          >
            <option value="">اختر الحساب</option>
            {accounts.data?.map((a) => (
              <option key={a["id"]} value={a["id"]}>
                {a["bank_name"]} — {a["beneficiary"]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="من تاريخ">
          <Input
            aria-label="بداية التسوية"
            type="date"
            value={from}
            onChange={(e) => {
              invalidate();
              setFrom(e.target.value);
            }}
          />
        </Field>
        <Field label="إلى تاريخ">
          <Input
            aria-label="نهاية التسوية"
            type="date"
            value={to}
            onChange={(e) => {
              invalidate();
              setTo(e.target.value);
            }}
          />
        </Field>
      </Toolbar>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {result && (
        <>
          <dl className="grid grid-cols-2 gap-4 border-y py-4 sm:grid-cols-3">
            {[
              ["إجمالي الوارد", "bank_in"],
              ["تحصيل الطلاب", "student_collected"],
              ["الفروقات", "difference"],
              ["الرصيد الافتتاحي", "opening_balance"],
              ["الرصيد الختامي", "closing_balance"],
            ].map(([title, key]) => (
              <div key={key}>
                <dt className="text-sm text-muted-foreground">{title}</dt>
                <dd className="text-xl font-bold">{money(result[key ?? ""])}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-warning">
            {result["coverage_verified"]
              ? `${result["unresolved"]} فرق غير محسوم`
              : "اكتمال كشف الحساب غير متحقق؛ لا يمكن اعتماد التسوية"}
          </p>
          {result["settlement"] && (
            <Badge variant="outline">
              {result["settlement"].status === "approved" ? "معتمدة" : "قيد المراجعة"} — الإصدار{" "}
              {result["settlement"].version}
            </Badge>
          )}
          <TableCard>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
                <thead>
                  <tr>
                    {headers.map((h) => (
                      <th key={h} className={TH}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row: unknown[], i: number) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td className={TD} key={j}>
                          {String(cell ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TableCard>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy || result["settlement"]?.status === "approved"}
              onClick={() => void save()}
            >
              حفظ إصدار التسوية
            </Button>
            <Button
              disabled={busy || !result["can_approve"]}
              onClick={() => void decide("approve")}
            >
              <ShieldCheck className="size-4" />
              اعتماد التسوية
            </Button>
            {result["can_reopen"] && (
              <Button variant="outline" disabled={busy} onClick={() => void decide("reopen")}>
                <RefreshCw className="size-4" />
                إعادة فتح التسوية
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => void spreadsheet("bank-settlement", headers, rows)}
            >
              <Download className="size-4" />
              Excel
            </Button>
            <Button
              variant="outline"
              onClick={() => printReport({ title: "التسوية البنكية", filters: [] }, headers, rows)}
            >
              <Printer className="size-4" />
              طباعة
            </Button>
          </div>
          {!!result["versions"]?.length && (
            <section className="space-y-2 border-t pt-4">
              <h3 className="font-semibold">إصدارات التسوية</h3>
              {result["versions"].map((v: J) => (
                <div
                  key={v["version"]}
                  className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm"
                >
                  <span>
                    الإصدار {v["version"]} —{" "}
                    {v["action"] === "approve"
                      ? "اعتماد"
                      : v["action"] === "reopen"
                        ? "إعادة فتح"
                        : "حفظ"}
                  </span>
                  <span>
                    التحصيل {money(v["student_collected"])} — الفروقات {money(v["difference"])}
                  </span>
                  {v["reason"] && <p className="w-full text-muted-foreground">{v["reason"]}</p>}
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}

export function FamilyCollectionSummary({ claimId }: { claimId: string }) {
  return <FamilyCollectionSummaryScope key={claimId} claimId={claimId} />;
}
function FamilyCollectionSummaryScope({ claimId }: { claimId: string }) {
  const query = useQuery({
    queryKey: ["bank-family-financial", claimId],
    retry: false,
    queryFn: async () => {
      try {
        return await financialRpc<J>("bank_family_collection_summary", {
          _claim: claimId,
        });
      } catch (e) {
        if ((e as { code?: string }).code === "PGRST202") return null;
        throw e;
      }
    },
  });
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState message="تعذر تحميل سندات الحوالة" />;
  const d = query.data;
  if (!d) return null;
  const summary = () =>
    `${brandHeaderHtml({ brand: getExportBrand() })}<h1>ملخص الحوالة ${String(d["claim_no"]).replace(/[<>&"']/g, "")}</h1><table><thead><tr><th>مجموعة التحصيل</th><th>المبلغ</th><th>المخصص</th></tr></thead><tbody>${(d["groups"] ?? []).map((g: J) => `<tr><td>${String(g["ref"]).replace(/[<>&"']/g, "")}</td><td>${money(g["total"])}</td><td>${money(g["allocated"])}</td></tr>`).join("")}</tbody></table>`;
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">
        التحصيل وسندات القبض <Badge variant="outline">{states[d["status"]] ?? d["status"]}</Badge>
      </h3>
      {d["receipts"]?.map((r: J) => (
        <div key={r["id"]} className="flex flex-wrap items-center justify-between gap-3">
          <span>
            {typeof r["snapshot"]?.student === "string"
              ? r["snapshot"].student
              : (r["snapshot"]?.student?.name ?? "—")}{" "}
            — {r["number"]}
          </span>
          <ReceiptButtons r={r} />
        </div>
      ))}
      {!!d["groups"]?.length && (
        <Button variant="outline" onClick={() => void exportPagePdf("ملخص الحوالة", summary())}>
          <Download className="size-4" />
          تنزيل الملخص الموحد
        </Button>
      )}
    </section>
  );
}
