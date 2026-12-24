import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, LoadingState } from "@/components/states";
import { Panel, TableCard, TH, TD, TR, Toolbar, Field } from "@/components/procurement/ui";
import { bankClaimAttachmentUrl } from "@/lib/banking/claims.functions";
import {
  ALLOCATION_KINDS,
  CLAIM_STATUSES,
  claimWaiting,
  safeSpreadsheetCell,
  type ClaimStatus,
} from "@/lib/banking/claims-model";

const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as T;
};
const fmt = (v: unknown) => (v ? String(v).replace("T", " ").slice(0, 16) : "—");
type Caps = {
  view: boolean;
  review: boolean;
  request_info: boolean;
  reject: boolean;
  files: boolean;
};
type Row = {
  id: string;
  claim_no: string;
  guardian_name: string;
  children: string;
  bank_name: string;
  amount: string;
  claimed_ref: string | null;
  transfer_date: string;
  created_at: string;
  status: ClaimStatus;
  waiting: string;
  reviewer: string | null;
  duplicate_suspected: boolean;
  revision: number;
};
type Overview = {
  submitted: number;
  under_review: number;
  awaiting_txn: number;
  needs_info: number;
  rejected: number;
  total_amount: string;
};
export function ClaimsReview({ schoolId }: { schoolId: string }) {
  const qc = useQueryClient();
  const [filters, setFilters] = useState({
    q: "",
    status: "",
    from: "",
    to: "",
    sort: "created_at",
    order: "desc",
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const caps = useQuery({
    queryKey: ["bank-claim-caps", schoolId],
    queryFn: () => rpc<Caps>("bank_claim_caps", { _school: schoolId }),
  });
  const overview = useQuery({
    queryKey: ["bank-claim-overview", schoolId],
    queryFn: () => rpc<Overview>("bank_claim_overview", { _school: schoolId }),
  });
  const list = useQuery({
    queryKey: ["bank-claim-list", schoolId, filters],
    queryFn: () => rpc<Row[]>("bank_claim_list", { _school: schoolId, _f: filters }),
  });
  const detail = useQuery({
    queryKey: ["bank-claim-detail", selected],
    enabled: !!selected,
    queryFn: () => rpc<Detail>("bank_claim_detail", { _school: schoolId, _id: selected! }),
  });
  function refresh() {
    for (const key of [
      "bank-claim-caps",
      "bank-claim-overview",
      "bank-claim-list",
      "bank-claim-detail",
    ])
      void qc.invalidateQueries({ queryKey: [key] });
  }
  async function runAction() {
    if (!detail.data || !action) return;
    if (
      ["reject", "needs_info", "internal_note", "guardian_note"].includes(action) &&
      !note.trim()
    ) {
      toast.error("الملاحظة أو السبب مطلوب");
      return;
    }
    setBusy(true);
    try {
      await rpc("bank_claim_action", {
        _school: schoolId,
        _id: detail.data.claim.id,
        _action: action,
        _note: note.trim(),
        _revision: detail.data.claim.revision,
      });
      toast.success("تم حفظ الإجراء دون أي اعتماد مالي");
      setAction(null);
      setNote("");
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function exportRows() {
    const rows = list.data ?? [];
    const xlsx = await import("xlsx");
    const heads = [
      "رقم الطلب",
      "ولي الأمر",
      "الأبناء",
      "البنك",
      "المبلغ",
      "المرجع",
      "تاريخ التحويل",
      "التقديم",
      "الحالة",
      "الانتظار",
      "المراجع",
    ];
    const values = rows.map((r) =>
      [
        r.claim_no,
        r.guardian_name,
        r.children,
        r.bank_name,
        r.amount,
        r.claimed_ref,
        r.transfer_date,
        r.created_at,
        CLAIM_STATUSES[r.status],
        r.waiting,
        r.reviewer,
      ].map(safeSpreadsheetCell),
    );
    const sheet = xlsx.utils.aoa_to_sheet([heads, ...values]);
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, sheet, "طلبات إثبات الحوالات");
    xlsx.writeFile(book, "bank-transfer-claims.xlsx");
  }
  const c = caps.data;
  return (
    <div className="space-y-4" data-testid="claims-review">
      <p className="rounded-xl border bg-muted/40 p-3 text-sm">
        طلبات إثبات الحوالات ليست تحصيلًا ماليًا. لا تتوفر مطابقة أو اعتماد أو تخصيص أو سند قبض في
        هذه المرحلة.
      </p>
      {overview.data && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["الطلبات الجديدة", overview.data.submitted],
            ["قيد المراجعة", overview.data.under_review],
            ["بانتظار الوصول", overview.data.awaiting_txn],
            ["استكمال البيانات", overview.data.needs_info],
            ["المرفوضة", overview.data.rejected],
            ["مبالغ الطلبات (ليست تحصيلًا)", `${overview.data.total_amount} ر.س`],
          ].map(([l, v]) => (
            <Panel key={String(l)} title={String(l)}>
              <p className="text-xl font-bold">{v}</p>
            </Panel>
          ))}
        </div>
      )}
      <Toolbar
        actions={
          <Button variant="outline" disabled={!list.data?.length} onClick={() => void exportRows()}>
            <Download className="size-4" />
            تصدير Excel
          </Button>
        }
      >
        <Field label="بحث">
          <Input
            aria-label="بحث في طلبات الحوالات"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            placeholder="رقم الطلب أو ولي الأمر أو المرجع"
          />
        </Field>
        <Field label="الحالة">
          <select
            aria-label="تصفية حالة الطلب"
            className={selectCls()}
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          >
            <option value="">الكل</option>
            {Object.entries(CLAIM_STATUSES)
              .filter(([k]) => !["matched", "pending_financial", "approved"].includes(k))
              .map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
          </select>
        </Field>
        <Field label="من تاريخ">
          <Input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
          />
        </Field>
        <Field label="إلى تاريخ">
          <Input
            type="date"
            value={filters.to}
            onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
          />
        </Field>
        <Field label="الترتيب">
          <select
            aria-label="ترتيب الطلبات"
            className={selectCls()}
            value={filters.sort}
            onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value }))}
          >
            <option value="created_at">تاريخ التقديم</option>
            <option value="amount">المبلغ</option>
            <option value="transfer_date">تاريخ الحوالة</option>
            <option value="status">الحالة</option>
          </select>
        </Field>
        <Field label="الاتجاه">
          <select
            aria-label="اتجاه ترتيب الطلبات"
            className={selectCls()}
            value={filters.order}
            onChange={(e) => setFilters((f) => ({ ...f, order: e.target.value }))}
          >
            <option value="desc">تنازلي</option>
            <option value="asc">تصاعدي</option>
          </select>
        </Field>
      </Toolbar>
      {list.isPending ? (
        <LoadingState />
      ) : list.error ? (
        <p role="alert" className="text-sm text-destructive">
          تعذر تحميل الطلبات.
        </p>
      ) : !list.data?.length ? (
        <EmptyState title="لا توجد طلبات إثبات حوالات" />
      ) : (
        <TableCard caption={`${list.data.length} طلبًا`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px] text-sm">
              <thead>
                <tr>
                  {[
                    "الطلب",
                    "ولي الأمر",
                    "الأبناء",
                    "البنك",
                    "المبلغ",
                    "المرجع",
                    "التحويل",
                    "التقديم",
                    "الحالة",
                    "الانتظار",
                    "المراجع",
                    "",
                  ].map((h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.data.map((r) => (
                  <tr key={r.id} className={TR}>
                    <td className={TD}>
                      {r.claim_no}
                      {r.duplicate_suspected && (
                        <span className="block text-xs text-warning">اشتباه تكرار</span>
                      )}
                    </td>
                    <td className={TD}>{r.guardian_name}</td>
                    <td className={TD}>{r.children}</td>
                    <td className={TD}>{r.bank_name}</td>
                    <td className={TD}>{r.amount}</td>
                    <td className={TD} dir="ltr">
                      {r.claimed_ref ?? "—"}
                    </td>
                    <td className={TD}>{r.transfer_date}</td>
                    <td className={TD}>{fmt(r.created_at)}</td>
                    <td className={TD}>
                      <Badge variant="outline">{CLAIM_STATUSES[r.status]}</Badge>
                    </td>
                    <td className={TD}>{r.waiting}</td>
                    <td className={TD}>{r.reviewer ?? "—"}</td>
                    <td className={TD}>
                      <Button size="sm" variant="ghost" onClick={() => setSelected(r.id)}>
                        عرض
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TableCard>
      )}
      {selected && (
        <Dialog open onOpenChange={(o) => !o && setSelected(null)}>
          <DialogContent dir="rtl" className="max-h-[94vh] max-w-5xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>مراجعة طلب إثبات الحوالة</DialogTitle>
            </DialogHeader>
            {detail.isPending ? (
              <LoadingState />
            ) : detail.data && c ? (
              <DetailView data={detail.data} caps={c} onAction={setAction} schoolId={schoolId} />
            ) : (
              <p>تعذر تحميل التفاصيل.</p>
            )}
          </DialogContent>
        </Dialog>
      )}
      {action && (
        <Dialog open onOpenChange={(o) => !o && setAction(null)}>
          <DialogContent dir="rtl">
            <DialogHeader>
              <DialogTitle>
                {
                  (
                    {
                      start_review: "بدء المراجعة",
                      internal_note: "إضافة ملاحظة داخلية",
                      guardian_note: "إرسال ملاحظة لولي الأمر",
                      needs_info: "طلب استكمال بيانات",
                      awaiting_txn: "بانتظار وصول الحوالة",
                      reject: "رفض الطلب",
                    } as Record<string, string>
                  )[action]
                }
              </DialogTitle>
            </DialogHeader>
            <Textarea
              aria-label="ملاحظة الإجراء"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                action === "internal_note" ? "ملاحظة داخلية لا تظهر لولي الأمر" : "ملاحظة أو سبب"
              }
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setAction(null)}>
                إلغاء
              </Button>
              <Button disabled={busy} onClick={() => void runAction()}>
                تأكيد الإجراء
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
interface Detail {
  claim: Row & {
    school_name: string;
    guardian_note: string | null;
    payer_name: string | null;
    sender_bank: string | null;
    transfer_time: string | null;
    beneficiary: string;
    iban: string;
    created_at: string;
  };
  allocations: {
    student_name: string;
    kind: keyof typeof ALLOCATION_KINDS;
    year: string | null;
    amount: string;
    current_remaining: string;
    previous_remaining: string;
  }[];
  attachments: {
    id: string;
    file_name: string;
    size: number;
    version: number;
  }[];
  events: {
    id: string;
    action: string;
    note: string | null;
    visibility: string;
    actor: string | null;
    at: string;
    status: string;
  }[];
  related: { id: string; claim_no: string; status: string; amount: string }[];
}
function DetailView({
  data,
  caps,
  onAction,
  schoolId,
}: {
  data: Detail;
  caps: Caps;
  onAction: (a: string) => void;
  schoolId: string;
}) {
  const c = data.claim;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <b>{c.claim_no}</b>
        <Badge variant="outline">{CLAIM_STATUSES[c.status]}</Badge>
        {c.duplicate_suspected && (
          <Badge variant="destructive">طلب محتمل التكرار — راجع دون دمج</Badge>
        )}
      </div>
      <dl className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
        <Fact k="ولي الأمر" v={c.guardian_name} />
        <Fact k="المدرسة" v={c.school_name} />
        <Fact k="المستفيد" v={`${c.bank_name} — ${c.beneficiary}`} />
        <Fact k="الآيبان" v={c.iban} ltr />
        <Fact k="المبلغ" v={`${c.amount} ر.س`} />
        <Fact k="التاريخ" v={`${c.transfer_date} ${c.transfer_time ?? ""}`} />
        <Fact k="المرجع" v={c.claimed_ref} ltr />
        <Fact k="المحول" v={c.payer_name} />
        <Fact k="البنك المحول منه" v={c.sender_bank} />
        <Fact k="ملاحظة ولي الأمر" v={c.guardian_note} />
      </dl>
      <section>
        <h3 className="font-semibold">الأبناء والمستحقات الحالية والتوزيع المقترح</h3>
        {data.allocations.map((a, i) => (
          <div key={i} className="grid gap-2 border-b py-2 text-sm sm:grid-cols-4">
            <span>{a.student_name}</span>
            <span>
              {a.amount} ر.س — {ALLOCATION_KINDS[a.kind]}
            </span>
            <span>المتبقي الحالي: {a.current_remaining}</span>
            <span>السابق: {a.previous_remaining}</span>
          </div>
        ))}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">المرفقات</h3>
        <div className="flex flex-wrap gap-2">
          {caps.files ? (
            data.attachments.map((a) => <Attachment key={a.id} claim={c.id} attachment={a} />)
          ) : (
            <p className="text-sm text-muted-foreground">لا تملك صلاحية عرض المرفقات.</p>
          )}
        </div>
      </section>
      <section>
        <h3 className="font-semibold">سجل الطلب</h3>
        {data.events.map((e) => (
          <div key={e.id} className="border-b py-2 text-sm">
            <p>
              {e.note ?? CLAIM_STATUSES[e.status as ClaimStatus] ?? e.action}{" "}
              {e.visibility === "internal" && <Badge variant="secondary">داخلي</Badge>}
            </p>
            <p className="text-xs text-muted-foreground">
              {e.actor ?? "النظام"} · {fmt(e.at)}
            </p>
          </div>
        ))}
      </section>
      {data.related.length > 0 && (
        <section>
          <h3 className="font-semibold">طلبات سابقة ذات صلة ضمن صلاحيتك</h3>
          {data.related.map((r) => (
            <p key={r.id} className="text-sm">
              {r.claim_no} — {CLAIM_STATUSES[r.status as ClaimStatus]} — {r.amount}
            </p>
          ))}
        </section>
      )}
      <div className="flex flex-wrap gap-2">
        {caps.review && c.status === "submitted" && (
          <Button onClick={() => onAction("start_review")}>بدء المراجعة</Button>
        )}
        {caps.review && (
          <Button variant="outline" onClick={() => onAction("internal_note")}>
            ملاحظة داخلية
          </Button>
        )}
        {caps.request_info && (
          <Button variant="outline" onClick={() => onAction("guardian_note")}>
            ملاحظة لولي الأمر
          </Button>
        )}
        {caps.request_info && ["under_review", "awaiting_txn"].includes(c.status) && (
          <Button variant="outline" onClick={() => onAction("needs_info")}>
            طلب استكمال بيانات
          </Button>
        )}
        {caps.review && c.status === "under_review" && (
          <Button variant="outline" onClick={() => onAction("awaiting_txn")}>
            بانتظار وصول الحوالة
          </Button>
        )}
        {caps.reject && !["rejected", "cancelled"].includes(c.status) && (
          <Button variant="destructive" onClick={() => onAction("reject")}>
            رفض الطلب
          </Button>
        )}
      </div>
    </div>
  );
}
function Attachment({
  claim,
  attachment,
}: {
  claim: string;
  attachment: { id: string; file_name: string };
}) {
  const fn = useServerFn(bankClaimAttachmentUrl);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          const r = await fn({
            data: { claim_id: claim, attachment_id: attachment.id },
          });
          window.open(r.url, "_blank", "noopener,noreferrer");
        } catch {
          toast.error("تعذر فتح المرفق");
        }
      }}
    >
      <Paperclip className="size-4" />
      {attachment.file_name}
    </Button>
  );
}
function Fact({ k, v, ltr = false }: { k: string; v?: string | null; ltr?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{k}</dt>
      <dd className="break-words" dir={ltr ? "ltr" : undefined}>
        {v || "—"}
      </dd>
    </div>
  );
}
