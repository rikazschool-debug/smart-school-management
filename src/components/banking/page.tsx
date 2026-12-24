import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  LayoutDashboard,
  Landmark,
  CreditCard,
  PlugZap,
  RefreshCw,
  ScrollText,
  Plus,
  Pencil,
  Power,
  Trash2,
  Search,
  ArrowLeftRight,
  FlaskConical,
  type LucideIcon,
} from "lucide-react";
import { db } from "@/components/crud-page";
import { PageSections } from "@/components/ui/page-sections";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState, Section } from "@/components/states";
import { ask } from "@/components/confirm";
import { createMockIban, ibanValid } from "@/lib/banking/normalize";
import { BankLogo, BankLogoEditor } from "./bank-logo";
import { BankSimulator } from "./simulator";
import { Connections } from "./connections";
import { OperationTracker } from "./financial-workspace";
import { TestPathControl } from "./test-path-control";
import { isConnectionTestClient } from "@/lib/connection-test-policy";
import {
  ACCOUNT_STATUS,
  ACTIONS,
  CONN_STATUS,
  ENTITIES,
  INTEGRATIONS,
  KINDS,
  LEGACY_STATUS,
  SETUP_STATUS,
  bankError,
  fmtDate,
} from "./labels";

export type BankTab =
  "overview" | "banks" | "accounts" | "connections" | "sync" | "audit" | "simulator";
export const BANK_TABS: { k: BankTab; l: string; i: LucideIcon }[] = [
  { k: "overview", l: "نظرة عامة", i: LayoutDashboard },
  { k: "banks", l: "إدارة البنوك", i: Landmark },
  { k: "accounts", l: "الحسابات البنكية", i: CreditCard },
  { k: "connections", l: "إعدادات الاتصال", i: PlugZap },
  { k: "sync", l: "سجل المزامنة", i: RefreshCw },
  { k: "audit", l: "سجل العمليات والتدقيق", i: ScrollText },
  ...(isConnectionTestClient()
    ? [{ k: "simulator" as const, l: "محاكي الاختبار", i: FlaskConical }]
    : []),
];
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPC rows are untyped jsonb
type J = any;
const rpc = async <T,>(fn: string, args: J): Promise<T> => {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as T;
};
const KEY = "banking";

export function BankingPage({ orgId, tab }: { orgId: string; tab: BankTab }) {
  const navigate = useNavigate();
  return (
    <div key={orgId} className="space-y-4">
      <PageSections
        label="أقسام إدارة الربط البنكي"
        value={tab}
        items={BANK_TABS.map((t) => ({ value: t.k, label: t.l, icon: t.i }))}
        onValueChange={(next) => void navigate({ to: "/app/banking", search: { tab: next } })}
      />
      {tab === "overview" && <Overview orgId={orgId} />}
      {tab === "banks" && <Banks orgId={orgId} />}
      {tab === "accounts" && <Accounts orgId={orgId} />}
      {tab === "connections" && <Connections orgId={orgId} />}
      {tab === "sync" && <SyncLog orgId={orgId} />}
      {tab === "audit" && (
        <>
          <OperationTracker orgId={orgId} />
          <Audit orgId={orgId} />
        </>
      )}
      {tab === "simulator" &&
        (isConnectionTestClient() ? (
          <BankSimulator orgId={orgId} />
        ) : (
          <EmptyState title="المحاكي غير متاح خارج بيئة الاختبار" />
        ))}
    </div>
  );
}

function useSchools(orgId: string) {
  return useQuery({
    queryKey: [KEY, "schools", orgId],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id,name,kind,is_active")
        .eq("org_id", orgId)
        .order("name");
      if (error) throw error;
      return (data ?? []) as {
        id: string;
        name: string;
        kind: string;
        is_active: boolean;
      }[];
    },
  });
}
function useBanks(orgId: string) {
  return useQuery({
    queryKey: [KEY, "banks", orgId],
    queryFn: () => rpc<J[]>("bank_banks_list", { _org: orgId }),
  });
}

function Filters({
  orgId,
  f,
  setF,
  withStatus = true,
}: {
  orgId: string;
  f: J;
  setF: (f: J) => void;
  withStatus?: boolean;
}) {
  const schools = useSchools(orgId).data ?? [];
  const banks = useBanks(orgId).data ?? [];
  return (
    <div className="grid gap-2 sm:grid-cols-4">
      <select
        aria-label="المدرسة"
        className={selectCls()}
        value={f.school ?? ""}
        onChange={(e) => setF({ ...f, school: e.target.value || undefined })}
      >
        <option value="">كل المدارس</option>
        {schools
          .filter((s) => s.kind === "school")
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
      </select>
      <select
        aria-label="البنك"
        className={selectCls()}
        value={f.bank ?? ""}
        onChange={(e) => setF({ ...f, bank: e.target.value || undefined })}
      >
        <option value="">كل البنوك</option>
        {banks.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name_ar}
          </option>
        ))}
      </select>
      {withStatus && (
        <select
          aria-label="حالة الحساب"
          className={selectCls()}
          value={f.status ?? ""}
          onChange={(e) => setF({ ...f, status: e.target.value || undefined })}
        >
          <option value="">كل الحالات</option>
          <option value="active">نشط</option>
          <option value="inactive">موقوف</option>
        </select>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
function Overview({ orgId }: { orgId: string }) {
  const [f, setF] = useState<J>({});
  const q = useQuery({
    queryKey: [KEY, "overview", orgId, f],
    queryFn: () => rpc<J>("bank_overview", { _org: orgId, _f: f }),
  });
  return (
    <Section
      title="لوحة مؤشرات الربط البنكي"
      desc="أرقام فعلية من قاعدة البيانات، مستقلة عن العام الدراسي."
    >
      <div className="space-y-4">
        <Filters orgId={orgId} f={f} setF={setF} />
        {q.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={bankError(q.error)} onRetry={() => q.refetch()} />
        ) : (
          q.data && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="bank-overview">
              <Stat label="البنوك المتاحة" value={q.data.banks} />
              <Stat label="الحسابات البنكية" value={q.data.accounts} />
              <Stat
                label="المدارس المرتبطة"
                value={q.data.schools}
                hint={`مدارس بلا حساب: ${q.data.schools_without_accounts}`}
              />
              <Stat label="الحسابات النشطة" value={q.data.active} />
              <Stat label="الحسابات الموقوفة" value={q.data.inactive} />
              <Stat label="مفعّلة إلكترونيًا" value={q.data.connected} />
              <Stat label="بانتظار الربط" value={q.data.pending} />
              <Stat
                label="اتصالات تعمل / متوقفة"
                value={`${q.data.conn_ok} / ${q.data.conn_stopped}`}
              />
              <Stat
                label="آخر مزامنة ناجحة"
                value={q.data.last_sync ? fmtDate(q.data.last_sync) : "لا توجد"}
              />
              <Stat label="أخطاء الاتصال" value={q.data.errors} />
            </div>
          )
        )}
      </div>
    </Section>
  );
}

function Banks({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const q = useBanks(orgId);
  const [edit, setEdit] = useState<J | null>(null);
  const del = useMutation({
    mutationFn: (id: string) => rpc("bank_bank_delete", { _org: orgId, _id: id }),
    onSuccess: () => {
      toast.success("تم حذف البنك");
      void qc.invalidateQueries({ queryKey: [KEY] });
    },
    onError: (e) => toast.error(bankError(e)),
  });
  const toggle = useMutation({
    mutationFn: (b: J) => rpc("bank_bank_save", { _org: orgId, _p: { ...b, active: !b.active } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [KEY] }),
    onError: (e) => toast.error(bankError(e)),
  });
  return (
    <Section
      title="إدارة البنوك"
      desc="البنك الأهلي ومصرف الراجحي معرّفان على مستوى المنصة. يمكنك إضافة بنوك خاصة بمجموعتك."
      action={
        <Button onClick={() => setEdit({ integrations: [], active: true })}>
          <Plus className="size-4" />
          إضافة بنك
        </Button>
      }
    >
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={bankError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title="لا توجد بنوك" />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-right">
              <tr>
                <th className="p-3">البنك</th>
                <th className="p-3">الرمز</th>
                <th className="p-3">طرق التكامل</th>
                <th className="p-3">الحسابات</th>
                <th className="p-3">الحالة</th>
                <th className="p-3">الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((b) => (
                <tr key={b.id} className="border-t">
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <BankLogo orgId={orgId} bankId={b.id} path={b.logo_path} name={b.name_ar} />
                      <div>
                        <div className="font-medium">{b.name_ar}</div>
                        <div className="text-xs text-muted-foreground" dir="ltr">
                          {b.name_en}
                        </div>
                      </div>
                    </div>
                    {b.scope === "global" && (
                      <Badge variant="secondary" className="mt-1">
                        على مستوى المنصة
                      </Badge>
                    )}
                  </td>
                  <td className="p-3 font-mono" dir="ltr">
                    {b.code}
                  </td>
                  <td className="p-3">
                    {(b.integrations as string[]).length
                      ? (b.integrations as string[]).map((i) => INTEGRATIONS[i] ?? i).join("، ")
                      : "بانتظار بيانات البنك"}
                  </td>
                  <td className="p-3 tabular-nums">{b.accounts}</td>
                  <td className="p-3">
                    <Badge variant={b.active ? "default" : "outline"}>
                      {b.active ? "نشط" : "موقوف"}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {b.editable ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setEdit(b)}>
                            <Pencil className="size-4" />
                            تعديل
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              if (
                                await ask(
                                  b.active
                                    ? "إيقاف البنك لا يحذف بياناته التاريخية. متابعة؟"
                                    : "تفعيل البنك؟",
                                )
                              )
                                toggle.mutate(b);
                            }}
                          >
                            <Power className="size-4" />
                            {b.active ? "إيقاف" : "تفعيل"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={b.accounts > 0}
                            title={b.accounts > 0 ? "مرتبط بحسابات" : undefined}
                            onClick={async () => {
                              if (
                                await ask("حذف البنك نهائيًا؟", {
                                  destructive: true,
                                })
                              )
                                del.mutate(b.id);
                            }}
                          >
                            <Trash2 className="size-4" />
                            حذف
                          </Button>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">يديره مالك المنصة</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <BankDialog orgId={orgId} bank={edit} onClose={() => setEdit(null)} />}
    </Section>
  );
}
function BankDialog({ orgId, bank, onClose }: { orgId: string; bank: J; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState<J>({
    id: bank.id,
    code: bank.code ?? "",
    name_ar: bank.name_ar ?? "",
    name_en: bank.name_en ?? "",
    integrations: bank.integrations ?? [],
    notes: bank.notes ?? "",
    active: bank.active ?? true,
  });
  const save = useMutation({
    mutationFn: () => rpc("bank_bank_save", { _org: orgId, _p: v }),
    onSuccess: () => {
      toast.success("تم حفظ البنك");
      void qc.invalidateQueries({ queryKey: [KEY] });
      onClose();
    },
    onError: (e) => toast.error(bankError(e)),
  });
  const err =
    !v.name_ar.trim() || !v.name_en.trim()
      ? "الاسم بالعربية والإنجليزية مطلوب"
      : !v.id && !/^[A-Z0-9_]{2,16}$/.test(v.code.toUpperCase())
        ? "الرمز: 2–16 حرفًا لاتينيًا أو رقمًا"
        : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>{v.id ? "تعديل بنك" : "إضافة بنك"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="bk-ar">الاسم بالعربية</Label>
            <Input
              id="bk-ar"
              value={v.name_ar}
              onChange={(e) => setV({ ...v, name_ar: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="bk-en">الاسم بالإنجليزية</Label>
            <Input
              id="bk-en"
              dir="ltr"
              value={v.name_en}
              onChange={(e) => setV({ ...v, name_en: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="bk-code">رمز البنك</Label>
            <Input
              id="bk-code"
              dir="ltr"
              disabled={!!v.id}
              value={v.code}
              onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="space-y-1">
            <Label>طرق التكامل المدعومة</Label>
            <div className="flex flex-wrap gap-3 pt-1">
              {Object.entries(INTEGRATIONS).map(([k, l]) => (
                <label key={k} className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={v.integrations.includes(k)}
                    onChange={(e) =>
                      setV({
                        ...v,
                        integrations: e.target.checked
                          ? [...v.integrations, k]
                          : v.integrations.filter((x: string) => x !== k),
                      })
                    }
                  />
                  {l}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="bk-notes">ملاحظات</Label>
            <Textarea
              id="bk-notes"
              value={v.notes}
              onChange={(e) => setV({ ...v, notes: e.target.value })}
            />
          </div>
          {v.id ? (
            <BankLogoEditor orgId={orgId} bank={bank} />
          ) : (
            <p className="text-xs text-muted-foreground sm:col-span-2">
              احفظ البنك أولًا، ثم يمكنك إضافة شعاره من شاشة التعديل.
            </p>
          )}
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button disabled={!!err || save.isPending} onClick={() => save.mutate()}>
            حفظ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Accounts({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const banks = useBanks(orgId).data ?? [];
  const [f, setF] = useState<J>({});
  const [qtext, setQ] = useState("");
  const [edit, setEdit] = useState<J | null>(null);
  const [view, setView] = useState<J | null>(null);
  const filt = useMemo(() => ({ ...f, ...(qtext.trim() ? { q: qtext.trim() } : {}) }), [f, qtext]);
  const q = useQuery({
    queryKey: [KEY, "accounts", orgId, filt],
    queryFn: () => rpc<J[]>("bank_admin_accounts", { _org: orgId, _f: filt }),
  });
  const toggle = useMutation({
    mutationFn: (a: J) => rpc("bank_account_set_active", { _id: a.id, _active: !a.active }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [KEY] }),
    onError: (e) => toast.error(bankError(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => rpc("bank_account_delete", { _id: id }),
    onSuccess: () => {
      toast.success("تم حذف الحساب");
      void qc.invalidateQueries({ queryKey: [KEY] });
    },
    onError: (e) => toast.error(bankError(e)),
  });
  return (
    <div className="space-y-4">
      <Section
        title="الحسابات البنكية"
        desc="حسابات الاستقبال لكل مدرسة. لا يوجد حد ثابت لعدد الحسابات."
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setEdit({})}>
              <Plus className="size-4" />
              إضافة حساب
            </Button>
            {isConnectionTestClient() && (
              <Button variant="outline" onClick={() => setEdit({ mock: true })}>
                <FlaskConical className="size-4" />
                إنشاء حساب محاكاة للاختبار
              </Button>
            )}
          </div>
        }
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute right-3 top-3 size-4 text-muted-foreground" />
            <Input
              aria-label="بحث في الحسابات"
              placeholder="ابحث باسم المدرسة أو المستفيد أو الآيبان"
              className="pr-9"
              value={qtext}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Filters orgId={orgId} f={f} setF={setF} />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setF({});
                setQ("");
                void qc.invalidateQueries({
                  queryKey: [KEY, "accounts", orgId],
                });
              }}
            >
              عرض جميع الحسابات
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={q.isFetching}
              onClick={() => void q.refetch()}
            >
              <RefreshCw className="size-4" />
              تحديث الحسابات
            </Button>
          </div>
          {q.isLoading ? (
            <LoadingState />
          ) : q.error ? (
            <ErrorState message={bankError(q.error)} onRetry={() => q.refetch()} />
          ) : !q.data?.length ? (
            <EmptyState
              title="لا توجد حسابات بنكية"
              hint="أضف حسابًا أو راجع البيانات القديمة أدناه."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm" data-testid="bank-accounts">
                <thead className="bg-muted/50 text-right">
                  <tr>
                    <th className="p-3">المدرسة</th>
                    <th className="p-3">البنك</th>
                    <th className="p-3">المستفيد</th>
                    <th className="p-3">الآيبان</th>
                    <th className="p-3">رقم الحساب</th>
                    <th className="p-3">الربط</th>
                    <th className="p-3">لولي الأمر</th>
                    <th className="p-3">الحالة</th>
                    <th className="p-3">الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.map((a) => (
                    <tr key={a.id} className="border-t">
                      <td className="p-3">{a.school_name}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <BankLogo
                            orgId={orgId}
                            bankId={a.bank_id}
                            path={banks.find((b) => b.id === a.bank_id)?.logo_path}
                            name={a.bank_name}
                            className="size-8"
                          />
                          {a.bank_name}
                        </div>
                      </td>
                      <td className="p-3">
                        {a.beneficiary}
                        {a.account_name && (
                          <div className="text-xs text-muted-foreground">{a.account_name}</div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-xs" dir="ltr">
                        {a.iban}
                      </td>
                      <td className="p-3 font-mono text-xs" dir="ltr">
                        {a.account_number ?? "—"}
                      </td>
                      <td className="p-3">{ACCOUNT_STATUS[a.connection] ?? a.connection}</td>
                      <td className="p-3">{a.visible_to_guardian ? "ظاهر" : "مخفي"}</td>
                      <td className="p-3">
                        <Badge variant={a.active ? "default" : "outline"}>
                          {a.active ? "نشط" : "موقوف"}
                        </Badge>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setView(a)}>
                            عرض
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setEdit(a)}>
                            <Pencil className="size-4" />
                            تعديل
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              if (await ask(a.active ? "إيقاف هذا الحساب؟" : "تفعيل هذا الحساب؟"))
                                toggle.mutate(a);
                            }}
                          >
                            <Power className="size-4" />
                            {a.active ? "إيقاف" : "تفعيل"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={a.used}
                            onClick={async () => {
                              if (
                                await ask("حذف الحساب نهائيًا؟ يُسجَّل الحذف في سجل التدقيق.", {
                                  destructive: true,
                                })
                              )
                                del.mutate(a.id);
                            }}
                          >
                            <Trash2 className="size-4" />
                            حذف
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Section>
      <Legacy orgId={orgId} />
      {edit && <AccountDialog orgId={orgId} acc={edit} onClose={() => setEdit(null)} />}
      {view && (
        <Dialog open onOpenChange={(o) => !o && setView(null)}>
          <DialogContent dir="rtl">
            <DialogHeader>
              <DialogTitle>تفاصيل الحساب</DialogTitle>
            </DialogHeader>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              {(
                [
                  ["المدرسة", view.school_name],
                  ["البنك", view.bank_name],
                  ["المستفيد", view.beneficiary],
                  ["اسم الحساب", view.account_name ?? "—"],
                  ["الآيبان", view.iban],
                  ["رقم الحساب", view.account_number ?? "—"],
                  ["العملة", view.currency],
                  ["الربط الإلكتروني", ACCOUNT_STATUS[view.connection]],
                  ["لولي الأمر", view.visible_to_guardian ? "ظاهر" : "مخفي"],
                  ["مصدر الحساب", view.legacy ? "منقول من البيانات القديمة" : "مضاف يدويًا"],
                  ["ملاحظات", view.notes ?? "—"],
                  ["آخر تحديث", fmtDate(view.updated_at)],
                ] as [string, string][]
              ).flatMap(([k, v]) => [
                <dt key={k} className="text-muted-foreground">
                  {k}
                </dt>,
                <dd
                  key={k + "v"}
                  dir={k === "الآيبان" || k === "رقم الحساب" ? "ltr" : undefined}
                  className="text-start"
                >
                  {v}
                </dd>,
              ])}
            </dl>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
function AccountDialog({ orgId, acc, onClose }: { orgId: string; acc: J; onClose: () => void }) {
  const qc = useQueryClient();
  const schools = (useSchools(orgId).data ?? []).filter((s) => s.kind === "school");
  const banks = (useBanks(orgId).data ?? []).filter((b) => b.active || b.id === acc.bank_id);
  const [v, setV] = useState<J>({
    id: acc.id,
    school_id: acc.school_id ?? "",
    bank: acc.mock ? "MOCK" : (acc.bank_id ?? ""),
    beneficiary: acc.mock ? "حساب محاكاة للاختبار" : (acc.beneficiary ?? ""),
    account_name: acc.mock ? "محاكاة مالية فقط" : (acc.account_name ?? ""),
    account_number: "",
    iban: acc.mock ? createMockIban() : (acc.iban ?? ""),
    currency: acc.currency ?? "SAR",
    active: acc.active ?? true,
    visible_to_guardian: acc.mock ? false : (acc.visible_to_guardian ?? false),
    notes: acc.mock
      ? "حساب اصطناعي للاختبار فقط؛ لا يتصل ببنك حقيقي ولا يرسل حركات خارجية."
      : (acc.notes ?? ""),
    ...(acc.mock ? { synthetic: true } : {}),
  });
  const iban = v.iban.replace(/\s/g, "").toUpperCase();
  const err = !v.school_id
    ? "اختر المدرسة"
    : !v.bank
      ? "اختر البنك"
      : !v.beneficiary.trim()
        ? "اسم المستفيد مطلوب"
        : !ibanValid(iban)
          ? "الآيبان غير صالح (24 خانة تبدأ بـ SA)"
          : v.account_number && !/^[0-9A-Za-z\s-]{4,40}$/.test(v.account_number)
            ? "رقم الحساب غير صالح"
            : null;
  const save = useMutation({
    mutationFn: () => {
      const p: J = { ...v, iban };
      if (!p.account_number) delete p.account_number;
      if (acc.used) delete p.iban;
      return rpc("bank_account_save", { _p: p });
    },
    onSuccess: () => {
      toast.success("تم حفظ الحساب");
      void qc.invalidateQueries({ queryKey: [KEY] });
      onClose();
    },
    onError: (e) => toast.error(bankError(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {v.id ? "تعديل حساب بنكي" : acc.mock ? "إنشاء حساب محاكاة مالي" : "إضافة حساب بنكي"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="ac-school">المدرسة</Label>
            <select
              id="ac-school"
              className={selectCls("w-full")}
              disabled={!!v.id}
              value={v.school_id}
              onChange={(e) => setV({ ...v, school_id: e.target.value })}
            >
              <option value="">اختر المدرسة</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ac-bank">البنك</Label>
            {acc.mock ? (
              <div id="ac-bank" className="rounded-md border bg-muted px-3 py-2 text-sm">
                بنك المحاكاة للاختبار (MOCK)
              </div>
            ) : (
              <select
                id="ac-bank"
                className={selectCls("w-full")}
                disabled={!!v.id}
                value={v.bank}
                onChange={(e) => setV({ ...v, bank: e.target.value })}
              >
                <option value="">اختر البنك</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name_ar}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="ac-ben">اسم المستفيد</Label>
            <Input
              id="ac-ben"
              value={v.beneficiary}
              onChange={(e) => setV({ ...v, beneficiary: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ac-name">اسم الحساب</Label>
            <Input
              id="ac-name"
              value={v.account_name}
              onChange={(e) => setV({ ...v, account_name: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ac-iban">الآيبان</Label>
            <Input
              id="ac-iban"
              dir="ltr"
              disabled={!!acc.used || !!acc.mock}
              value={v.iban}
              onChange={(e) => setV({ ...v, iban: e.target.value })}
              placeholder="SA.."
            />
            {acc.mock && (
              <p className="text-xs text-muted-foreground">
                معرّف اختباري مولّد؛ لا يمثل حسابًا بنكيًا حقيقيًا.
              </p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="ac-num">
              رقم الحساب
              {acc.account_number ? ` (المسجّل: ${acc.account_number})` : ""}
            </Label>
            <Input
              id="ac-num"
              dir="ltr"
              value={v.account_number}
              onChange={(e) => setV({ ...v, account_number: e.target.value })}
              placeholder={acc.account_number ? "اتركه فارغًا للإبقاء عليه" : ""}
            />
            <p className="text-xs text-muted-foreground">يُحفظ مشفّرًا ويُعرض جزئيًا.</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ac-cur">العملة</Label>
            <Input
              id="ac-cur"
              dir="ltr"
              value={v.currency}
              onChange={(e) =>
                setV({
                  ...v,
                  currency: e.target.value.toUpperCase().slice(0, 3),
                })
              }
            />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border p-3">
            <Label htmlFor="ac-vis">إظهار الحساب لولي الأمر</Label>
            <Switch
              id="ac-vis"
              checked={v.visible_to_guardian}
              onCheckedChange={(c) => setV({ ...v, visible_to_guardian: c })}
            />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border p-3">
            <Label htmlFor="ac-act">الحساب نشط</Label>
            <Switch
              id="ac-act"
              checked={v.active}
              onCheckedChange={(c) => setV({ ...v, active: c })}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="ac-notes">ملاحظات إدارية</Label>
            <Textarea
              id="ac-notes"
              value={v.notes}
              onChange={(e) => setV({ ...v, notes: e.target.value })}
            />
          </div>
          {isConnectionTestClient() && acc.id && acc.bank_code === "MOCK" && (
            <TestPathControl account={acc.id} />
          )}
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {acc.mock
              ? "الحساب مخصص للمحاكاة في بيئة الاختبار فقط؛ لا يربط باتصال بنكي ولا يمكنه إرسال حركات خارجية."
              : "حالة الربط الإلكتروني تُحدَّد عند إعداد الاتصال مع البنك، ولا تُعدَّل يدويًا. إظهار الحساب لولي الأمر مستقل عن حالة الاتصال الإلكتروني بالبنك."}
          </p>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button disabled={!!err || save.isPending} onClick={() => save.mutate()}>
            حفظ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Legacy({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const banks = (useBanks(orgId).data ?? []).filter((b) => b.active);
  const q = useQuery({
    queryKey: [KEY, "legacy", orgId],
    queryFn: () => rpc<J[]>("bank_legacy_preview", { _org: orgId }),
  });
  const [pick, setPick] = useState<Record<string, string>>({});
  const k = (r: J) => `${r.school_id}:${r.index}`;
  const go = useMutation({
    mutationFn: (r: J) =>
      rpc<J>("bank_legacy_migrate", {
        _org: orgId,
        _items: [
          {
            school_id: r.school_id,
            index: r.index,
            bank_id: pick[k(r)] ?? r.bank_guess,
          },
        ],
      }),
    onSuccess: (d) => {
      if (d.migrated) {
        toast.success("تم ترحيل الحساب، والبيانات القديمة لم تُحذف");
      } else {
        toast.error("لم يُرحَّل الحساب: البيانات غير مكتملة أو مرحّلة مسبقًا");
      }
      void qc.invalidateQueries({ queryKey: [KEY] });
    },
    onError: (e) => toast.error(bankError(e)),
  });
  return (
    <Section
      title="البيانات البنكية القديمة"
      desc="الحسابات المكتوبة سابقًا كنص في إعدادات الدفع. المعاينة لا تغيّر شيئًا، والترحيل يحتاج تأكيدك ولا يحذف الأصل."
    >
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={bankError(q.error)} />
      ) : !q.data?.length ? (
        <EmptyState title="لا توجد بيانات بنكية نصية لهذه المجموعة" />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm" data-testid="bank-legacy">
            <thead className="bg-muted/50 text-right">
              <tr>
                <th className="p-3">المدرسة</th>
                <th className="p-3">البنك (كما كُتب)</th>
                <th className="p-3">صاحب الحساب</th>
                <th className="p-3">الآيبان</th>
                <th className="p-3">البنك المطابق</th>
                <th className="p-3">الحالة</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={k(r)} className="border-t">
                  <td className="p-3">{r.school_name}</td>
                  <td className="p-3">{r.bank_text || "—"}</td>
                  <td className="p-3">{r.holder || "—"}</td>
                  <td className="p-3 font-mono text-xs" dir="ltr">
                    {r.iban || "—"}
                  </td>
                  <td className="p-3">
                    <select
                      aria-label="البنك المطابق"
                      className={selectCls("", true)}
                      disabled={r.status !== "ready" && r.status !== "unknown_bank"}
                      value={pick[k(r)] ?? r.bank_guess ?? ""}
                      onChange={(e) => setPick({ ...pick, [k(r)]: e.target.value })}
                    >
                      <option value="">اختر</option>
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name_ar}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3">
                    <Badge
                      variant={
                        r.status === "ready"
                          ? "default"
                          : r.status === "migrated"
                            ? "secondary"
                            : "outline"
                      }
                    >
                      {LEGACY_STATUS[r.status] ?? r.status}
                    </Badge>
                  </td>
                  <td className="p-3">
                    {(r.status === "ready" || r.status === "unknown_bank") && (
                      <Button
                        size="sm"
                        disabled={!(pick[k(r)] ?? r.bank_guess) || go.isPending}
                        onClick={async () => {
                          if (
                            await ask(
                              `ترحيل حساب «${r.holder}» إلى «${r.school_name}»؟ يُنشأ حساب منظم ويبقى النص القديم كما هو.`,
                            )
                          )
                            go.mutate(r);
                        }}
                      >
                        <ArrowLeftRight className="size-4" />
                        ترحيل
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function SyncLog({ orgId }: { orgId: string }) {
  const q = useQuery({
    queryKey: [KEY, "sync", orgId],
    queryFn: () => rpc<J[]>("bank_sync_log", { _org: orgId }),
  });
  return (
    <Section title="سجل المزامنة" desc="عمليات السحب اليدوي والمجدول والاستلام والاستيراد الفعلية.">
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={bankError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState
          title="لا توجد عمليات مزامنة بعد"
          hint="ستظهر هنا عمليات الاستيراد والمزامنة عند بدء الربط الفعلي."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-right">
              <tr>
                <th className="p-3">البنك</th>
                <th className="p-3">الحساب</th>
                <th className="p-3">المصدر</th>
                <th className="p-3">الوقت</th>
                <th className="p-3">المستلمة</th>
                <th className="p-3">الجديدة</th>
                <th className="p-3">المكررة</th>
                <th className="p-3">الأخطاء</th>
                <th className="p-3">الحالة</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((s) => (
                <tr key={s.id} className="border-t">
                  <td className="p-3">{s.bank}</td>
                  <td className="p-3 font-mono text-xs" dir="ltr">
                    {s.account}
                  </td>
                  <td className="p-3">
                    {s.kind === "sync"
                      ? s.source === "manual"
                        ? "سحب يدوي"
                        : "سحب مجدول"
                      : s.kind === "simulator"
                        ? "محاكي الاختبار"
                        : s.source === "xlsx"
                          ? "استيراد Excel"
                          : s.source === "csv"
                            ? "استيراد CSV"
                            : s.source === "api"
                              ? "API"
                              : s.source}
                  </td>
                  <td className="p-3" dir="ltr">
                    {fmtDate(s.at)}
                  </td>
                  <td className="p-3">{s.received}</td>
                  <td className="p-3">{s.new}</td>
                  <td className="p-3">{s.duplicate}</td>
                  <td className="p-3">{s.errors}</td>
                  <td className="p-3">
                    {s.status === "dry_run"
                      ? "معاينة دون حفظ"
                      : s.status === "completed"
                        ? "مكتملة"
                        : s.status === "failed"
                          ? "فاشلة"
                          : s.status === "paused"
                            ? "متوقفة"
                            : s.status === "retry"
                              ? "بانتظار إعادة المحاولة"
                              : s.status === "running"
                                ? "جارٍ السحب"
                                : s.status === "queued"
                                  ? "بانتظار التشغيل"
                                  : s.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Audit({ orgId }: { orgId: string }) {
  const [f, setF] = useState<J>({});
  const [qtext, setQ] = useState("");
  const filt = useMemo(() => ({ ...f, ...(qtext.trim() ? { q: qtext.trim() } : {}) }), [f, qtext]);
  const q = useQuery({
    queryKey: [KEY, "audit", orgId, filt],
    queryFn: () => rpc<J[]>("bank_audit_list", { _org: orgId, _f: filt }),
  });
  const show = (d: J | null) =>
    d && Object.keys(d).length
      ? Object.entries(d)
          .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
          .join("، ")
      : "—";
  return (
    <Section
      title="سجل العمليات والتدقيق"
      desc="للقراءة فقط. البيانات الحساسة مخفية، ولا يمكن تعديل السجل أو حذفه."
    >
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-4">
          <Input
            aria-label="بحث في السجل"
            placeholder="بحث بالمستخدم أو العملية أو المدرسة"
            value={qtext}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            aria-label="نوع العملية"
            className={selectCls()}
            value={f.action ?? ""}
            onChange={(e) => setF({ ...f, action: e.target.value || undefined })}
          >
            <option value="">كل العمليات</option>
            {Object.entries(ACTIONS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <Input
            aria-label="من تاريخ"
            type="date"
            value={f.from ?? ""}
            onChange={(e) => setF({ ...f, from: e.target.value || undefined })}
          />
          <Input
            aria-label="إلى تاريخ"
            type="date"
            value={f.to ?? ""}
            onChange={(e) => setF({ ...f, to: e.target.value || undefined })}
          />
        </div>
        {q.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={bankError(q.error)} onRetry={() => q.refetch()} />
        ) : !q.data?.length ? (
          <EmptyState title="لا توجد عمليات مسجلة" />
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm" data-testid="bank-audit">
              <thead className="bg-muted/50 text-right">
                <tr>
                  <th className="p-3">الوقت</th>
                  <th className="p-3">المستخدم</th>
                  <th className="p-3">العملية</th>
                  <th className="p-3">القسم</th>
                  <th className="p-3">المدرسة</th>
                  <th className="p-3">قبل</th>
                  <th className="p-3">بعد</th>
                </tr>
              </thead>
              <tbody>
                {q.data.map((e) => (
                  <tr key={e.id} className="border-t align-top">
                    <td className="p-3 whitespace-nowrap" dir="ltr">
                      {fmtDate(e.at)}
                    </td>
                    <td className="p-3">{e.actor ?? "النظام"}</td>
                    <td className="p-3">{ACTIONS[e.action] ?? e.action}</td>
                    <td className="p-3">{ENTITIES[e.entity] ?? e.entity}</td>
                    <td className="p-3">{e.school ?? "—"}</td>
                    <td className="max-w-xs break-words p-3 text-xs" dir="ltr">
                      {show(e.before)}
                    </td>
                    <td className="max-w-xs break-words p-3 text-xs" dir="ltr">
                      {show(e.after)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Section>
  );
}
