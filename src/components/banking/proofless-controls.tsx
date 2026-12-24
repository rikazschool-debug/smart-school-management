import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name as never, args as never);
  if (error) throw error;
  return data as T;
}

export function TransactionPreparation({
  schoolId,
  onPrepared,
}: {
  schoolId: string;
  onPrepared: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [txn, setTxn] = useState("");
  const [q, setQ] = useState("");
  const [students, setStudents] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const transactions = useQuery({
    queryKey: ["bank-financial", schoolId, "proofless-transactions"],
    enabled: open,
    queryFn: () => rpc<Row[]>("bank_finance_unmatched", { _school: schoolId }),
  });
  const candidates = useQuery({
    queryKey: ["bank-financial", schoolId, "candidates", txn, q],
    enabled: open && !!txn,
    queryFn: () => rpc<Row[]>("bank_finance_candidates", { _txn: txn, _q: q }),
  });
  async function prepare() {
    const reason = await askText("سبب تحديد الطلاب لهذه الحوالة", {
      required: true,
    });
    if (!reason) return;
    setBusy(true);
    try {
      const id = await rpc<string>("bank_finance_prepare", {
        _txn: txn,
        _students: Object.keys(students),
        _reason: reason,
      });
      setOpen(false);
      setTxn("");
      setStudents({});
      onPrepared(id);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 border-t pt-4">
      <Button variant="outline" onClick={() => setOpen((v) => !v)}>
        حوالة دون طلب إثبات
      </Button>
      {open && (
        <div className="space-y-3">
          {transactions.isPending ? (
            <LoadingState />
          ) : transactions.error ? (
            <ErrorState message="تعذر تحميل الحوالات" />
          ) : (
            <select
              aria-label="حوالة دون إثبات"
              className={selectCls()}
              value={txn}
              onChange={(e) => {
                setTxn(e.target.value);
                setStudents({});
              }}
            >
              <option value="">اختر الحوالة</option>
              {transactions.data?.map((t) => (
                <option key={t["id"]} value={t["id"]}>
                  {t["bank_ref"]} — {t["amount"]}
                </option>
              ))}
            </select>
          )}
          {txn && (
            <>
              <Input
                aria-label="بحث طلاب الحوالة"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="اسم الطالب"
              />
              {candidates.error ? (
                <ErrorState message="تعذر تحميل الطلاب المصرح بهم" />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {candidates.data?.map((s) => (
                    <label key={s["id"]} className="flex items-center gap-2">
                      <Checkbox
                        aria-label={`اختيار ${s["name"]}`}
                        checked={Object.hasOwn(students, s["id"])}
                        onCheckedChange={(checked) =>
                          setStudents((v) => {
                            const next = { ...v };
                            if (checked === true) next[s["id"]] = s["name"];
                            else delete next[s["id"]];
                            return next;
                          })
                        }
                      />
                      {s["name"]}
                    </label>
                  ))}
                </div>
              )}
              <p className="text-sm text-muted-foreground">{Object.values(students).join("، ")}</p>
              <Button
                disabled={busy || !Object.keys(students).length}
                onClick={() => void prepare()}
              >
                مراجعة توزيع السداد
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function LateProofAttachment({
  transactionId,
  onDone,
}: {
  transactionId: string;
  onDone: () => void;
}) {
  const [claim, setClaim] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["bank-financial", "late-proof", transactionId],
    retry: false,
    queryFn: () => rpc<Row[]>("bank_finance_late_claims", { _txn: transactionId }),
  });
  async function attach() {
    if (!claim || !(await ask("ربط الإثبات بالسداد المعتمد دون تحصيل أو سند جديد؟"))) return;
    setBusy(true);
    try {
      await rpc("bank_claim_attach", {
        _txn: transactionId,
        _claim: claim,
        _key: key,
      });
      toast.success("رُبط الإثبات دون سداد مكرر");
      setClaim("");
      setKey(crypto.randomUUID());
      void query.refetch();
      onDone();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!query.data?.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <select
        aria-label="إثبات لاحق للحوالة"
        className={selectCls()}
        value={claim}
        onChange={(e) => {
          setClaim(e.target.value);
          setKey(crypto.randomUUID());
        }}
      >
        <option value="">اختر طلب الإثبات</option>
        {query.data.map((c) => (
          <option key={c["id"]} value={c["id"]}>
            {c["claim_no"]} — {c["amount"]}
          </option>
        ))}
      </select>
      <Button variant="outline" disabled={busy || !claim} onClick={() => void attach()}>
        ربط الإثبات بالسداد
      </Button>
    </div>
  );
}
