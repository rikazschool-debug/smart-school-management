import type {
  BankConnectionView,
  BankSyncMonitor,
  BankAccountReference,
  BankSyncJobView,
  BankSyncEventView,
} from "@/lib/banking/connection-view";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, Play, Save, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { LoadingState, ErrorState } from "@/components/states";
import { db } from "@/components/crud-page";
import { ask } from "@/components/confirm";
import { bankSyncNow, bankSyncContinue } from "@/lib/banking/sync.functions";
import { bankError, fmtDate } from "./labels";
const STATES: Record<string, string> = {
  queued: "بانتظار التشغيل",
  running: "جارٍ السحب",
  retry: "بانتظار إعادة المحاولة",
  paused: "متوقفة",
  completed: "مكتملة",
  failed: "فشلت",
  idle: "لا يوجد عمل مستحق",
  lease_lost: "توقف العامل؛ العمل محفوظ",
  environment_refused: "بيئة غير مصرح بها",
};
const CODES: Record<string, string> = {
  unavailable: "خدمة البنك غير متاحة",
  rate_limited: "حد الطلبات",
  auth_failed: "فشل المصادقة",
  invalid_payload: "بيانات حركة غير صالحة",
  certificate_expiring: "قرب انتهاء الشهادة",
  attempts_exhausted: "استنفاد المحاولات",
  paused: "إيقاف الاتصال",
  worker_error: "خطأ العامل",
  connection_paused: "الاتصال غير مفعّل",
  not_configured: "المحوّل غير منفذ",
  auth_failed_signature: "توقيع غير صحيح",
};
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await db.rpc(fn, args);
  if (r.error) throw r.error;
  return r.data as T;
}
export function SyncPanel({
  conn,
  orgId,
  onClose,
  halted,
}: {
  conn: BankConnectionView;
  orgId: string;
  onClose: () => void;
  halted: boolean;
}) {
  const qc = useQueryClient();
  const key = ["banking", "sync", conn.id];
  const [offset, setOffset] = useState(0);
  const [account, setAccount] = useState<string>(conn.accounts[0] ?? "");
  const [from, setFrom] = useState(
    new Date(Date.now() - (conn.auth_method === "snb_rsa_mtls" ? 0 : 7 * 86400000))
      .toISOString()
      .slice(0, 10),
  );
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [minutes, setMinutes] = useState(60);
  const [warning, setWarning] = useState(30);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: [...key, offset],
    queryFn: () => rpc<BankSyncMonitor>("bank_sync_monitor", { _conn: conn.id, _offset: offset }),
    refetchInterval: 5000,
  });
  useEffect(() => {
    if (q.data?.schedule) {
      setMinutes(q.data.schedule.interval_minutes);
      setWarning(q.data.schedule.certificate_warning_days);
    }
  }, [q.data?.schedule?.updated_at]);
  const accounts = useQuery({
    queryKey: ["banking", "sync-accounts", orgId],
    queryFn: () => rpc<BankAccountReference[]>("bank_admin_accounts", { _org: orgId, _f: {} }),
  });
  const now = useServerFn(bankSyncNow);
  const resume = useServerFn(bankSyncContinue);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["banking"] });
  };
  async function action(f: () => Promise<unknown>) {
    setBusy(true);
    try {
      await f();
      refresh();
    } catch (e) {
      toast.error(bankError(e));
    } finally {
      setBusy(false);
    }
  }
  const data = q.data;
  const blocked = halted || !!conn.suspended_at || !conn.enabled;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        dir="rtl"
        className="max-h-[92vh] w-[calc(100%-2rem)] max-w-5xl overflow-x-hidden overflow-y-auto [&>*]:min-w-0"
      >
        <DialogHeader>
          <DialogTitle>المزامنة والمراقبة — {conn.name}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="sync-account">الحساب المرتبط</Label>
            <select
              id="sync-account"
              className={selectCls("w-full")}
              value={account}
              onChange={(e) => setAccount(e.target.value)}
            >
              <option value="">اختر الحساب</option>
              {(accounts.data ?? [])
                .filter((a) => conn.accounts.includes(a.id))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.school_name} — {a.iban.slice(-4)}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sync-from">من تاريخ</Label>
            <Input
              id="sync-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sync-to">إلى تاريخ</Label>
            <Input id="sync-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || blocked || !account || !from || !to || from > to}
            onClick={() =>
              void action(async () => {
                const r = await now({
                  data: {
                    connection_id: conn.id,
                    account_id: account,
                    from,
                    to,
                  },
                });
                toast.info(STATES[r.state] ?? r.state);
              })
            }
          >
            <RefreshCw className="size-4" />
            مزامنة الآن
          </Button>
          <Button variant="outline" onClick={refresh}>
            <RefreshCw className="size-4" />
            تحديث السجل
          </Button>
        </div>
        {q.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={bankError(q.error)} onRetry={() => q.refetch()} />
        ) : (
          <>
            <div className="grid items-end gap-3 border-y py-3 sm:grid-cols-4">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="sync-schedule">المزامنة التلقائية</Label>
                <Switch
                  id="sync-schedule"
                  checked={!!data?.schedule?.enabled}
                  disabled={busy || blocked}
                  onCheckedChange={(enabled) =>
                    void action(() =>
                      rpc("bank_sync_schedule_save", {
                        _conn: conn.id,
                        _enabled: enabled,
                        _minutes: data?.schedule?.interval_minutes ?? minutes,
                        _warning_days: data?.schedule?.certificate_warning_days ?? warning,
                      }),
                    )
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sync-minutes">الفاصل بالدقائق</Label>
                <Input
                  id="sync-minutes"
                  type="number"
                  min={1}
                  max={1440}
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                  placeholder={String(data?.schedule?.interval_minutes ?? 60)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sync-warning">تنبيه الشهادة قبل (أيام)</Label>
                <Input
                  id="sync-warning"
                  type="number"
                  min={1}
                  max={365}
                  value={warning}
                  onChange={(e) => setWarning(Number(e.target.value))}
                />
              </div>
              <Button
                variant="outline"
                disabled={busy || minutes < 1 || minutes > 1440 || warning < 1 || warning > 365}
                onClick={() =>
                  void action(() =>
                    rpc("bank_sync_schedule_save", {
                      _conn: conn.id,
                      _enabled: !!data?.schedule?.enabled,
                      _minutes: minutes,
                      _warning_days: warning,
                    }),
                  )
                }
              >
                <Save className="size-4" />
                حفظ الجدولة
              </Button>
              <div className="text-xs text-muted-foreground sm:col-span-4">
                التشغيل القادم:{" "}
                {data?.schedule?.enabled
                  ? fmtDate(data.schedule.next_run_at)
                  : "الجدولة غير مفعّلة"}
              </div>
            </div>
            <Tabs defaultValue="jobs">
              <TabsList className="h-auto max-w-full flex-wrap">
                <TabsTrigger value="jobs">المزامنة</TabsTrigger>
                <TabsTrigger value="events">سجل التشغيل</TabsTrigger>
                <TabsTrigger value="accepted">إشعارات مقبولة</TabsTrigger>
                <TabsTrigger value="rejected">إشعارات مرفوضة</TabsTrigger>
                <TabsTrigger value="alerts">التنبيهات</TabsTrigger>
              </TabsList>
              <TabsContent value="jobs">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="border-b">
                        {[
                          "وقت الطلب",
                          "المصدر",
                          "الحالة",
                          "المستلم",
                          "الجديد",
                          "المكرر",
                          "للمراجعة",
                          "الخطأ",
                          "",
                        ].map((h, i) => (
                          <th key={i} className="whitespace-nowrap p-2">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(data?.jobs ?? []).map((j: BankSyncJobView) => (
                        <tr key={j.id} className="border-b">
                          <td className="whitespace-nowrap p-2">{fmtDate(j.created_at)}</td>
                          <td className="p-2">{j.origin === "manual" ? "يدوي" : "مجدول"}</td>
                          <td className="p-2">{STATES[j.state]}</td>
                          <td className="p-2">{j.received}</td>
                          <td className="p-2">{j.created_count}</td>
                          <td className="p-2">{j.duplicate_count}</td>
                          <td className="p-2">{j.review_count}</td>
                          <td className="p-2">
                            {CODES[j.error_code ?? ""] ?? j.error_code ?? "—"}
                            {j.state === "retry" && <div>{fmtDate(j.next_attempt_at)}</div>}
                          </td>
                          <td className="p-2">
                            {["paused", "failed", "queued", "retry"].includes(j.state) && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy || blocked}
                                onClick={() =>
                                  void action(async () => {
                                    if (
                                      ["paused", "failed"].includes(j.state) &&
                                      !(await ask("استئناف التشغيل المحفوظ؟"))
                                    )
                                      return;
                                    const r = await resume({
                                      data: {
                                        connection_id: conn.id,
                                        job_id: j.id,
                                      },
                                    });
                                    toast.info(STATES[r.state] ?? r.state);
                                  })
                                }
                              >
                                <Play className="size-4" />
                                استئناف
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </TabsContent>
              {(["events", "accepted", "rejected", "alerts"] as const).map((tab) => (
                <TabsContent value={tab} key={tab}>
                  <div className="divide-y">
                    {!(data?.[tab] ?? []).length && (
                      <p className="py-4 text-sm text-muted-foreground">لا توجد سجلات.</p>
                    )}
                    {(data?.[tab] ?? []).map((r: BankSyncEventView) => (
                      <div key={r.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                        <span>
                          {CODES[r.code ?? r.reason ?? ""] ??
                            r.code ??
                            r.reason ??
                            r.action ??
                            `حركات: ${r.txn_count}`}
                          {r.counts?.received !== undefined &&
                            ` — مستلم ${r.counts.received}، جديد ${r.counts.created}، مكرر ${r.counts.duplicates}، مراجعة ${r.counts.review}`}
                        </span>
                        <time className="text-xs text-muted-foreground">
                          {fmtDate(r.created_at ?? r.occurred_at ?? r.received_at)}
                        </time>
                      </div>
                    ))}
                  </div>
                </TabsContent>
              ))}
            </Tabs>
            <div className="flex items-center justify-end gap-2">
              <Button
                size="icon"
                variant="outline"
                aria-label="السجلات السابقة"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 50))}
              >
                <ChevronRight className="size-4" />
              </Button>
              <span className="text-xs">
                {offset + 1}–{offset + 50}
              </span>
              <Button
                size="icon"
                variant="outline"
                aria-label="السجلات التالية"
                disabled={
                  !(["jobs", "events", "accepted", "rejected", "alerts"] as const).some(
                    (x) => data?.[x]?.length === 50,
                  )
                }
                onClick={() => setOffset(offset + 50)}
              >
                <ChevronLeft className="size-4" />
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
