import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Play } from "lucide-react";
import { db } from "@/components/crud-page";
import { Section, LoadingState, EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { runBankSimulator } from "@/lib/banking/statement.functions";
import { classificationLabel } from "./reconciliation-model";
import { bankError } from "./labels";

const SCENARIOS = [
  ["single", "حوالة واردة لطالب واحد"],
  ["siblings", "حوالة لعدة أبناء"],
  ["no_ref", "حوالة دون مرجع"],
  ["other_payer", "اسم محول مختلف"],
  ["same_amount", "حوالتان بنفس المبلغ والتاريخ"],
  ["duplicate", "حركة مكررة من مصدرين"],
  ["outgoing", "حوالة صادرة"],
  ["reversal", "حركة معكوسة"],
  ["returned", "حوالة مرتجعة"],
  ["invalid", "بيانات غير صالحة"],
  ["concurrent", "عدة حركات بالتزامن"],
] as const;
type Result = {
  run_id: string;
  dry_run: boolean;
  summary: {
    total: number;
    new: number;
    duplicate: number;
    review: number;
    invalid: number;
    amount_in: string;
    amount_out: string;
  };
  rows: {
    row_no: number;
    classification: string;
    reason: string | null;
    bank_ref: string | null;
    amount: string | null;
  }[];
};
export function BankSimulator({ orgId }: { orgId: string }) {
  const runFn = useServerFn(runBankSimulator);
  const [account, setAccount] = useState("");
  const [selected, setSelected] = useState<string[]>(SCENARIOS.map((s) => s[0]));
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accounts = useQuery({
    queryKey: ["banking", "simulator-accounts", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("bank_admin_accounts", {
        _org: orgId,
        _f: {},
      });
      if (error) throw error;
      return (data ?? []) as {
        id: string;
        school_name: string;
        bank_name: string;
        bank_code: string;
        iban: string;
        active: boolean;
        synthetic: boolean;
      }[];
    },
  });
  async function run(save: boolean) {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const value = (await runFn({
        data: { account_id: account, scenarios: selected, save },
      })) as unknown as Result;
      setResult(value);
    } catch (e) {
      setError(bankError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Section
      title="محاكي الاختبار البنكي"
      desc="بيئة الاختبار فقط. المعاينة لا تحفظ حركات، ووضع الحفظ يعمل حصريًا في حساب MOCK اصطناعي دون اتصال خارجي أو سداد أو سند قبض."
    >
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <select
            aria-label="حساب المحاكاة"
            className={selectCls()}
            value={account}
            onChange={(e) => setAccount(e.target.value)}
          >
            <option value="">اختر حساب MOCK اصطناعيًا نشطًا</option>
            {accounts.data
              ?.filter((a) => a.active && a.synthetic && a.bank_code === "MOCK")
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.school_name} — {a.bank_name} — {a.iban}
                </option>
              ))}
          </select>
          <Button
            variant="outline"
            disabled={!account || !selected.length || busy}
            onClick={() => void run(false)}
          >
            <Play className="size-4" />
            {busy ? "جارٍ تشغيل المحاكاة…" : "تشغيل المعاينة دون حفظ"}
          </Button>
          <Button disabled={!account || !selected.length || busy} onClick={() => void run(true)}>
            <Play className="size-4" />
            محاكاة وحفظ حركة اختبارية
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SCENARIOS.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 rounded-lg border p-3 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(key)}
                onChange={(e) =>
                  setSelected((s) => (e.target.checked ? [...s, key] : s.filter((x) => x !== key)))
                }
              />
              {label}
            </label>
          ))}
        </div>
        <p className="rounded-lg border bg-muted/40 p-3 text-sm">
          استخدم حسابات اصطناعية فقط. العكس والارتجاع في هذه المعاينة يختبران رفض غياب الأصل؛ لا
          تُنشأ أصول أو حركات لتجاوز القيد.
        </p>
        {accounts.isPending ? (
          <LoadingState />
        ) : !accounts.data?.length ? (
          <EmptyState title="لا توجد حسابات اصطناعية" />
        ) : null}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {result && (
          <div className="space-y-3" data-testid="simulator-result">
            <p className="font-semibold">
              {result.dry_run
                ? "تمت المعاينة دون حفظ"
                : "تم حفظ الحركات الاصطناعية في حساب المحاكاة فقط"}{" "}
              — {result.run_id}
            </p>
            <div className="grid gap-2 sm:grid-cols-5">
              {[
                ["الصفوف", result.summary.total],
                ["الجديدة", result.summary.new],
                ["المكررة", result.summary.duplicate],
                ["المراجعة", result.summary.review],
                ["المرفوضة", result.summary.invalid],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">{k}</p>
                  <p className="text-xl font-bold">{v}</p>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {["الصف", "المرجع", "المبلغ", "التصنيف", "السبب"].map((h) => (
                      <th className="p-2 text-right" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r) => (
                    <tr key={r.row_no} className="border-t">
                      <td className="p-2">{r.row_no}</td>
                      <td className="p-2" dir="ltr">
                        {r.bank_ref ?? "—"}
                      </td>
                      <td className="p-2">{r.amount ?? "—"}</td>
                      <td className="p-2">{classificationLabel(r.classification)}</td>
                      <td className="p-2">{r.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}
