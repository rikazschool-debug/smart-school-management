import { WafeqRecords, WafeqSection, WafeqActions } from "@/components/integrations/wafeq-ui";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { prepareWafeqSyntheticCollections } from "@/lib/wafeq.functions";
import { toast } from "sonner";
import { Plus, CreditCard, Landmark, Settings2, ShieldCheck, WalletCards } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { SF_KEY } from "@/lib/student-finance/labels";
import { collectionTarget } from "./channel-workspace-state";
import {
  PAYMENT_CATEGORIES,
  PAYMENT_TYPES,
  CARD_NETWORKS,
  initialPaymentConfig,
  paymentBase,
  type PaymentConfig,
} from "@/lib/student-finance/channel-policy";

/** «تهيئة وصلاحيات وسائل ومنافذ القبض» (owner, year-independent). All writes via sf_method_save/sf_outlet_save/sf_channel_delete. */
type Setup = {
  enforced: boolean;
  methods: Row[];
  outlets: Row[];
  schools: Row[];
  staff: Row[];
  accounts: Row[];
  ledger: Row[];
  bank_accounts: Row[];
  method_access: Row[];
};
const BASE: Record<string, string> = {
  cash: "نقدي",
  mada: "مدى",
  credit_card: "بطاقة ائتمانية (فيزا/ماستركارد)",
  bank: "حوالة بنكية (تحتاج اعتماد المحاسب)",
  electronic: "دفع إلكتروني",
  other: "أخرى",
};
const KIND: Record<string, string> = {
  cash_box: "صندوق نقدي",
  pos: "جهاز نقاط بيع",
  bank_account: "حساب بنكي",
  e_payment: "منفذ دفع إلكتروني",
  other: "أخرى",
};
const call = async (fn: string, args: Row) => {
  const { data, error } = await db.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown;
};

export type ChannelFilters = {
  tab?: string;
  q?: string;
  school?: string;
  type?: string;
  state?: string;
  method?: string;
  outlet?: string;
};
export function CollectionChannels({
  orgId,
  filters: controlledFilters,
  onFilters,
  renderWafeqLink,
  navigation,
  onDirty,
  autoOpen = false,
}: {
  orgId: string;
  filters?: ChannelFilters;
  onFilters?: (values: ChannelFilters) => void;
  renderWafeqLink?: (method: Row, outlet?: Row) => ReactNode;
  navigation?: ReactNode;
  onDirty?: ((dirty: boolean) => void) | undefined;
  autoOpen?: boolean;
}) {
  const [localFilters, setLocalFilters] = useState<ChannelFilters>({});
  const filters = controlledFilters ?? localFilters;
  const qc = useQueryClient();
  const key = [...SF_KEY, "channels", orgId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => (await call("sf_channels_setup", { _org: orgId })) as Setup,
  });
  const m = useMutation({
    mutationFn: async ({ fn, args }: { fn: string; args: Row }) => call(fn, args),
    onSuccess: () => {
      toast.success("تم الحفظ", { duration: 5000, closeButton: true });
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e), { duration: 5000, closeButton: true }),
  });
  const [draft, setDraft] = useState<{ method: Row; outlet?: Row } | null>(null);
  const [localTab, setTab] = useState("channels"),
    [localSearch, setSearch] = useState("");
  const tab = filters?.tab ?? localTab,
    search = filters?.q ?? localSearch;
  const change = (values: ChannelFilters) => {
    setLocalFilters((current) => ({ ...current, ...values }));
    if (values.tab) setTab(values.tab);
    if (values.q !== undefined) setSearch(values.q);
    onFilters?.(values);
  };
  const openedTarget = useRef("");
  useEffect(() => {
    if (!autoOpen || !q.data || q.isError || (!filters.method && !filters.outlet)) return;
    const signature = `${orgId}:${filters.school ?? ""}:${filters.method ?? ""}:${filters.outlet ?? ""}`;
    if (openedTarget.current === signature) return;
    const target = collectionTarget(
      q.data.methods,
      q.data.outlets,
      filters.school ?? "",
      filters.method ?? "",
      filters.outlet ?? "",
    );
    if (!target.targetMethod) return;
    openedTarget.current = signature;
    setDraft({
      method: target.targetMethod,
      ...(target.targetOutlet ? { outlet: target.targetOutlet } : {}),
    });
  }, [autoOpen, q.data, q.isError, orgId, filters.school, filters.method, filters.outlet]);
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  const edit = (method: Row, outlet?: Row) => setDraft({ method, ...(outlet ? { outlet } : {}) });
  const del = async (kind: string, r: Row) => {
    if (
      await ask(`حذف «${r["name"]}» نهائيًا؟ يُسمح بالحذف فقط إن لم يُستخدم.`, {
        destructive: true,
        ok: "حذف",
      })
    )
      m.mutate({
        fn: "sf_channel_delete",
        args: { _org: orgId, _kind: kind, _id: r["id"] },
      });
  };
  const matchingOutlet = (o: Row) =>
    (!filters?.school || o["school_id"] === filters.school) &&
    (!filters?.state || String(o["active"] === true) === filters.state);
  const filtered = d.methods.filter(
    (x) =>
      `${x["name"]} ${x["code"]}`.toLowerCase().includes(search.toLowerCase()) &&
      (!filters?.type || x["base_method"] === filters.type) &&
      (!filters?.school ||
        ((x["school_ids"] as string[]) ?? []).includes(filters.school) ||
        d.outlets.some((o) => matchingOutlet(o) && (o["methods"] as string[]).includes(x["id"]))) &&
      (!filters?.state || String(x["active"] === true) === filters.state),
  );
  const { targetMethod, targetOutlet } = collectionTarget(
    d.methods,
    d.outlets,
    filters.school ?? "",
    filters.method ?? "",
    filters.outlet ?? "",
  );

  return (
    <div dir="rtl" className="collection-workspace space-y-5">
      <header className="grid gap-4 rounded-2xl border bg-card p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <WalletCards aria-hidden className="size-6" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold">وسائل ومنافذ القبض</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              وسيلة الدفع، منفذها وعمولاتها في نموذج واحد. صلاحيات الاستخدام تُدار بشكل مستقل.
            </p>
          </div>
        </div>
        {tab === "channels" && (
          <Button
            className="h-11"
            onClick={() => edit({ code: "", name: "", base_method: "cash", school_ids: [] })}
          >
            <Plus aria-hidden className="size-4" />
            إضافة وسيلة قبض
          </Button>
        )}
      </header>
      <div className="grid gap-3 sm:grid-cols-3" aria-label="ملخص القبض">
        {[
          ["وسائل القبض", d.methods.length],
          ["المنافذ", d.outlets.length],
          ["اختيار منفذ مصرح", d.enforced ? "إلزامي" : "اختياري"],
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3"
          >
            <p className="text-sm text-muted-foreground">{label}</p>
            <strong className="text-xl text-primary">{value}</strong>
          </div>
        ))}
      </div>
      <div role="tablist" aria-label="إدارة القبض" className="flex flex-wrap gap-2">
        {[
          ["channels", "وسائل ومنافذ القبض"],
          ["permissions", "صلاحيات القبض"],
        ].map(([value, label]) => (
          <Button
            key={value}
            role="tab"
            aria-selected={tab === value}
            variant={tab === value ? "default" : "outline"}
            onClick={() => change({ tab: value! })}
          >
            {label}
          </Button>
        ))}
      </div>
      {navigation}
      {(filters?.method || filters?.outlet) && (
        <section
          aria-label="السجل المطلوب"
          className="space-y-3 rounded-xl border border-primary/30 bg-secondary/30 p-4"
        >
          {targetMethod ? (
            <>
              <h3 className="font-bold">
                {String(targetOutlet?.["name"] ?? targetMethod["name"])}
              </h3>
              <p className="text-sm">
                {String(targetMethod["name"])} ·{" "}
                {targetOutlet
                  ? d.schools.find((sc) => sc["id"] === targetOutlet["school_id"])?.["name"]
                  : "وسيلة قبض"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => edit(targetMethod, targetOutlet)}>
                  فتح إعداد الوسيلة أو المنفذ
                </Button>
                {renderWafeqLink?.(targetMethod, targetOutlet)}
                <Button variant="ghost" onClick={() => change({ method: "", outlet: "" })}>
                  إغلاق السجل المحدد
                </Button>
              </div>
            </>
          ) : (
            <p role="alert">السجل المطلوب غير متاح في نطاقك؛ لم يُفتح سجل بديل.</p>
          )}
        </section>
      )}
      <div hidden={tab !== "channels"}>
        <WafeqSection title={`وسائل ومنافذ القبض · ${d.methods.length} وسيلة`} icon={WalletCards}>
          <div className="space-y-4">
            <Input
              aria-label="بحث وسائل القبض"
              placeholder="بحث بالاسم أو الرمز"
              value={search}
              onChange={(e) => change({ q: e.target.value })}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1 text-sm">
                تصفية المدرسة
                <select
                  className={selectCls("w-full")}
                  value={filters?.school ?? ""}
                  onChange={(e) => change({ school: e.target.value })}
                >
                  <option value="">كل المدارس</option>
                  {d.schools.map((sc) => (
                    <option key={sc["id"]} value={sc["id"]}>
                      {sc["name"]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                نوع وسيلة القبض
                <select
                  className={selectCls("w-full")}
                  value={filters?.type ?? ""}
                  onChange={(e) => change({ type: e.target.value })}
                >
                  <option value="">كل الأنواع</option>
                  {Object.entries(BASE).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                حالة الوسيلة
                <select
                  className={selectCls("w-full")}
                  value={filters?.state ?? ""}
                  onChange={(e) => change({ state: e.target.value })}
                >
                  <option value="">كل الحالات</option>
                  <option value="true">مفعّلة</option>
                  <option value="false">معطّلة</option>
                </select>
              </label>
            </div>
            <div className="overflow-x-auto rounded-xl border">
              <table aria-label="وسائل القبض ومنافذها" className="w-full min-w-[700px] text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    {["الوسيلة والحالة", "المنافذ والمدارس", "الإجراءات"].map((label) => (
                      <th key={label} className="p-3 text-start">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((x) => (
                    <tr key={x["id"]} className="border-t align-top">
                      <td className="p-3">
                        <h3 className="font-bold">{x["name"]}</h3>
                        <p className="text-xs text-muted-foreground">
                          {BASE[x["base_method"]]} · {x["active"] ? "مفعّلة" : "معطّلة"} ·{" "}
                          {x["used"]} عملية
                        </p>
                        <bdi className="text-xs">{x["code"]}</bdi>
                      </td>
                      <td className="space-y-3 p-3">
                        {d.outlets
                          .filter(
                            (o) =>
                              matchingOutlet(o) && (o["methods"] as string[]).includes(x["id"]),
                          )
                          .map((o) => (
                            <div key={o["id"]} className="rounded-lg bg-muted/30 p-3">
                              <p className="font-medium">{o["name"]}</p>
                              <p className="text-xs text-muted-foreground">
                                {d.schools.find((sc) => sc["id"] === o["school_id"])?.["name"]} ·{" "}
                                {KIND[o["kind"]]} · {o["active"] ? "مفعّل" : "معطّل"}
                              </p>
                              {o["kind"] === "pos" && (
                                <p className="my-1 text-xs text-primary">
                                  العمولة الافتراضية: {o["fee_pct"] ?? "غير محددة"}% · ثابت{" "}
                                  {o["fee_fixed"] ?? "غير محدد"} ر.س · ضريبة{" "}
                                  {o["fee_vat_pct"] ?? "غير محددة"}%
                                </p>
                              )}
                              <div className="mt-2 flex flex-wrap gap-2">
                                <WafeqActions label="إجراءات المنفذ">
                                  <Button size="sm" variant="outline" onClick={() => edit(x, o)}>
                                    تعديل المنفذ
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={m.isPending}
                                    onClick={() =>
                                      m.mutate({
                                        fn: "sf_outlet_save",
                                        args: {
                                          _org: orgId,
                                          _p: {
                                            id: o["id"],
                                            active: !o["active"],
                                          },
                                        },
                                      })
                                    }
                                  >
                                    {o["active"] ? "تعطيل المنفذ" : "تفعيل المنفذ"}
                                  </Button>
                                  {Number(o["used"]) === 0 && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => del("outlet", o)}
                                    >
                                      حذف المنفذ
                                    </Button>
                                  )}
                                </WafeqActions>
                                {renderWafeqLink?.(x, o)}
                              </div>
                            </div>
                          ))}
                        {!d.outlets.some((o) => (o["methods"] as string[]).includes(x["id"])) && (
                          <p className="text-muted-foreground">وسيلة قبض تحتاج إعداد منفذ</p>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" onClick={() => edit(x)}>
                            إدارة المنافذ
                          </Button>
                          <WafeqActions>
                            <Button size="sm" variant="outline" onClick={() => edit(x)}>
                              تعديل الوسيلة
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                edit(x, {
                                  code: "",
                                  name: "",
                                  school_id: filters?.school || d.schools[0]?.["id"] || "",
                                  methods: [],
                                  users: [],
                                })
                              }
                            >
                              إضافة منفذ
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={m.isPending}
                              onClick={() =>
                                m.mutate({
                                  fn: "sf_method_save",
                                  args: {
                                    _org: orgId,
                                    _p: { id: x["id"], active: !x["active"] },
                                  },
                                })
                              }
                            >
                              {x["active"] ? "تعطيل" : "تفعيل"}
                            </Button>
                            {Number(x["used"]) === 0 && (
                              <Button size="sm" variant="ghost" onClick={() => del("method", x)}>
                                حذف الوسيلة
                              </Button>
                            )}
                          </WafeqActions>
                          {renderWafeqLink?.(x)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && (
              <p className="text-sm text-muted-foreground">لا توجد وسائل مطابقة.</p>
            )}
          </div>
        </WafeqSection>
      </div>
      <div hidden={tab !== "permissions"}>
        <WafeqSection title="صلاحيات القبض" icon={ShieldCheck}>
          <div className="space-y-4">
            <MethodPermissions orgId={orgId} d={d} />
            <PermStatus orgId={orgId} />
          </div>
        </WafeqSection>
      </div>
      <WafeqSection title="التسوية والتحقق" icon={Settings2}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              إلزام اختيار منفذ مصرح له؛ الحوالات وحدها تحتاج اعتماد المحاسب.
            </p>
            <Button
              variant="outline"
              disabled={m.isPending}
              onClick={async () => {
                if (await ask("تغيير إلزام اختيار منفذ القبض؟"))
                  m.mutate({
                    fn: "sf_channels_set_enforced",
                    args: { _org: orgId, _on: !d.enforced },
                  });
              }}
            >
              {d.enforced ? "إيقاف الإلزام" : "تفعيل الإلزام"}
            </Button>
          </div>
          <WafeqSection
            title="جاهزية حسابات المنافذ"
            icon={Landmark}
            description="التحقق من اكتمال ربط حسابات القبض والعمولات"
          >
            <OutletReadiness
              orgId={orgId}
              onEdit={(id) => {
                const outlet = d.outlets.find((o) => o["id"] === id);
                const method = d.methods.find((x) =>
                  ((outlet?.["methods"] as string[]) ?? []).includes(x["id"]),
                );
                if (method && outlet) edit(method, outlet);
                else toast.warning("المنفذ غير متاح أو بلا وسيلة مرتبطة؛ راجع جدول وسائل القبض.");
              }}
            />
          </WafeqSection>
          <WafeqSection
            title="ضوابط مطابقة التسويات"
            description="نطاق الأيام والفروق المسموحة للمطابقة البنكية"
          >
            <MatchSettings orgId={orgId} />
          </WafeqSection>
          <WafeqSection
            title="سجل تعرفات نقاط البيع المؤرخة"
            icon={CreditCard}
            description="مراجعة التعرفات وسريانها؛ الإدخال من نموذج الوسيلة والجهاز فقط"
          >
            <PosTariffs
              orgId={orgId}
              outlets={d.outlets.filter((o) => o["kind"] === "pos")}
              methods={d.methods}
              readOnly
              onEdit={(outlet) => {
                const method = d.methods.find((x) =>
                  ((outlet["methods"] as string[]) ?? []).includes(x["id"]),
                );
                if (method) edit(method, outlet);
                else
                  toast.warning(
                    "الجهاز بلا وسيلة مرتبطة؛ اربط وسيلة من نموذج إضافة وسيلة قبض أولًا.",
                  );
              }}
            />
          </WafeqSection>
          <WafeqSection
            title="فحص معزول للترحيل"
            description="أدوات الفحص التجريبي؛ لا تفعّل الترحيل العام"
          >
            <PostTestRun orgId={orgId} />
          </WafeqSection>
        </div>
      </WafeqSection>
      {draft && (
        <ChannelDialog
          key={`${draft.method["id"] ?? "new"}:${draft.outlet?.["id"] ?? "new"}`}
          orgId={orgId}
          d={d}
          initial={draft.method}
          {...(draft.outlet ? { initialOutlet: draft.outlet } : {})}
          onDirty={onDirty}
          onClose={() => {
            setDraft(null);
            onDirty?.(false);
          }}
        />
      )}
    </div>
  );
}

function Checks({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Row[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  return (
    <fieldset className="space-y-1 sm:col-span-2">
      <legend className="text-sm font-medium">{label}</legend>
      <Input
        aria-label={`بحث — ${label}`}
        placeholder="بحث بالاسم"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="grid max-h-40 gap-2 overflow-y-auto rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
        {options
          .filter((o) => String(o["name"]).includes(query))
          .map((o) => (
            <label
              key={o["id"]}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm has-[:checked]:border-primary/30 has-[:checked]:bg-secondary/50"
            >
              <input
                type="checkbox"
                checked={value.includes(o["id"])}
                onChange={(e) =>
                  onChange(
                    e.target.checked ? [...value, o["id"]] : value.filter((x) => x !== o["id"]),
                  )
                }
              />
              {o["name"]}
            </label>
          ))}
      </div>
    </fieldset>
  );
}

function ChannelDialog({
  d,
  orgId,
  initial,
  initialOutlet,
  onClose,
  onDirty,
}: {
  d: Setup;
  orgId: string;
  initial: Row;
  initialOutlet?: Row;
  onClose: () => void;
  onDirty?: ((dirty: boolean) => void) | undefined;
}) {
  const qc = useQueryClient();
  const [method, setMethodState] = useState<Row>(initial),
    [cfg, setCfg] = useState<PaymentConfig>(() =>
      initial["config"] && Object.keys(initial["config"]).length
        ? initial["config"]
        : initialPaymentConfig(String(initial["base_method"])),
    );
  const blank = () => ({
    code: "",
    name: "",
    kind: "cash_box",
    school_id: d.schools[0]?.["id"] ?? "",
    methods: [],
    users: [],
  });
  const [outlet, setOutletState] = useState<Row>(
    initialOutlet ??
      d.outlets.find((o) => (o["methods"] as string[]).includes(initial["id"])) ??
      blank(),
  );
  const [dirty, setDirty] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  const saved = useRef<{
    method?: string;
    outlet?: string;
    uncertain?: boolean;
  }>({});
  const setMethod = (k: string, x: unknown) => {
    onDirty?.(true);
    setDirty(true);
    setMethodState((v) => ({ ...v, [k]: x }));
  };
  const setOutlet = (k: string, x: unknown) => {
    onDirty?.(true);
    setDirty(true);
    setOutletState((v) => ({ ...v, [k]: x }));
  };
  const changeConfig = (next: PaymentConfig) => {
    onDirty?.(true);
    setDirty(true);
    setCfg(next);
  };
  const locked =
    Number(method["used"] ?? 0) > 0 &&
    !!initial["config"] &&
    Object.keys(initial["config"]).length > 0;
  const base = paymentBase(cfg),
    kind =
      base === "cash"
        ? "cash_box"
        : base === "mada" || base === "credit_card" || cfg.type === "pos"
          ? "pos"
          : base === "bank"
            ? "bank_account"
            : base === "electronic"
              ? "e_payment"
              : "other";
  const effective: Row = {
    ...outlet,
    kind: outlet["id"] ? outlet["kind"] : kind,
  };
  const methodOk =
    /^[A-Za-z0-9_-]{2,30}$/.test(String(method["code"])) &&
    String(method["name"]).trim().length >= 2 &&
    !!cfg.category &&
    !!cfg.type &&
    (cfg.category !== "cards" || !!cfg.network) &&
    (!["wallets", "gateways", "deferred"].includes(cfg.category ?? "") || !!cfg.provider?.trim()) &&
    (cfg.category !== "deferred" || !!cfg.due_terms?.trim());
  const schoolIds = (method["school_ids"] as string[]) ?? [];
  const staffAllowed = (s: Row) => {
    const ids = s["school_ids"] as (string | null)[] | undefined;
    return !ids?.length || ids.includes(null) || ids.includes(String(outlet["school_id"]));
  };
  const invalidStaff = ((outlet["users"] as string[]) ?? []).some(
    (id) => !d.staff.some((s) => s["id"] === id && staffAllowed(s)),
  );
  const outletOk =
    /^[A-Za-z0-9_-]{2,30}$/.test(String(outlet["code"])) &&
    String(outlet["name"]).trim().length >= 2 &&
    !!outlet["school_id"] &&
    (!schoolIds.length || schoolIds.includes(outlet["school_id"])) &&
    !invalidStaff &&
    (!outlet["id"] ||
      outlet["kind"] === kind ||
      (outlet["methods"] as string[]).includes(initial["id"]));
  const close = async () => {
    if (m.isPending) return;
    if (
      !dirty ||
      (await ask(
        saved.current.method
          ? "توجد وسيلة محفوظة لم يكتمل منفذها. إغلاق النافذة دون حذف ما حُفظ؟"
          : "إغلاق النافذة وفقد التغييرات غير المحفوظة؟",
      ))
    )
      onClose();
  };
  const m = useMutation({
    mutationFn: async () => {
      const fresh = (await call("sf_channels_setup", { _org: orgId })) as Setup;
      if (saved.current.uncertain)
        throw new Error(
          "نتيجة الحفظ غير محسومة. اقرأ الوسائل والمنافذ للتحقق قبل محاولة جديدة؛ لم يُكرر الإرسال.",
        );
      let methodId = saved.current.method;
      if (!methodId) {
        const existing = !method["id"]
          ? fresh.methods.find(
              (x) =>
                String(x["name"]).trim() === String(method["name"]).trim() &&
                x["base_method"] === base &&
                JSON.stringify(
                  Object.entries(
                    x["config"] && Object.keys(x["config"]).length
                      ? x["config"]
                      : initialPaymentConfig(String(x["base_method"])),
                  ).sort(),
                ) === JSON.stringify(Object.entries(cfg).sort()) &&
                JSON.stringify([...(x["school_ids"] ?? [])].sort()) ===
                  JSON.stringify([...schoolIds].sort()),
            )
          : undefined;
        if (
          !existing &&
          !method["id"] &&
          fresh.methods.some(
            (x) =>
              String(x["code"]).trim().toUpperCase() ===
                String(method["code"]).trim().toUpperCase() ||
              String(x["name"]).trim() === String(method["name"]).trim(),
          )
        )
          throw new Error(
            "توجد وسيلة بهذا الاسم أو الرمز بإعدادات مختلفة. اختر تعديل الوسيلة الموجودة بدل إنشاء نسخة.",
          );
        if (existing) methodId = String(existing["id"]);
        else {
          saved.current.uncertain = true;
          let id: unknown;
          try {
            id = await call("sf_method_save", {
              _org: orgId,
              _p: { ...method, base_method: base, config: cfg },
            });
          } catch (e) {
            if (e && typeof e === "object" && "code" in e) saved.current.uncertain = false;
            throw e;
          }
          if (typeof id !== "string" || !id) throw new Error("تعذر إثبات معرف الوسيلة المحفوظة");
          methodId = id;
          saved.current.uncertain = false;
        }
        saved.current.method = methodId;
        setMessage("حُفظت الوسيلة؛ جارٍ استكمال المنفذ والتحقق من الربط.");
      }
      let outletId = saved.current.outlet;
      if (!outletId) {
        const payload: Row = {
          ...effective,
          methods: Array.from(new Set([...((outlet["methods"] as string[]) ?? []), methodId])),
        };
        // Configuration must never rewrite the employee grants.
        delete payload["users"];
        saved.current.uncertain = true;
        try {
          const id = await call("sf_outlet_save", { _org: orgId, _p: payload });
          if (typeof id !== "string" || !id) throw new Error("تعذر إثبات معرف المنفذ المحفوظ");
          outletId = id;
          saved.current.outlet = id;
          saved.current.uncertain = false;
        } catch (e) {
          if (e && typeof e === "object" && "code" in e) saved.current.uncertain = false;
          throw e;
        }
      }
      const result = (await call("sf_channels_setup", {
        _org: orgId,
      })) as Setup;
      if (
        !result.methods.some(
          (x) =>
            x["id"] === methodId &&
            String(x["name"]).trim() === String(method["name"]).trim() &&
            x["base_method"] === base,
        ) ||
        !result.outlets.some(
          (x) =>
            x["id"] === outletId &&
            String(x["name"]).trim() === String(outlet["name"]).trim() &&
            x["school_id"] === outlet["school_id"] &&
            (x["methods"] as string[]).includes(methodId!),
        )
      )
        throw new Error("حُفظت البيانات ولم يُثبت الربط بعد. أعد التحقق دون تكرار الحفظ.");
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: SF_KEY });
      toast.success("حُفظت وسيلة القبض والمنفذ وتُحقق من ارتباطهما", {
        duration: 5000,
        closeButton: true,
      });
      onClose();
    },
    onError: (e) => {
      const reason = arabicError(e);
      setMessage(
        `${saved.current.method ? "الوسيلة محفوظة. " : ""}${saved.current.outlet ? "المنفذ محفوظ. " : ""}${reason}`,
      );
      toast.error(reason, {
        description: saved.current.method
          ? "احتفظ بالنافذة لاستكمال الجزء المتبقي أو إعادة التحقق؛ لا تُكرر الجزء المحفوظ."
          : "راجع البيانات ثم أعد المحاولة.",
        duration: 5000,
        closeButton: true,
      });
    },
  });
  const verify = useMutation({
    mutationFn: async () => {
      const fresh = (await call("sf_channels_setup", { _org: orgId })) as Setup;
      const methods = fresh.methods.filter(
        (x) =>
          x["id"] === saved.current.method ||
          (!saved.current.method &&
            String(x["code"]).toUpperCase() === String(method["code"]).toUpperCase() &&
            String(x["name"]).trim() === String(method["name"]).trim()),
      );
      if (methods.length !== 1)
        throw new Error("لم تثبت نتيجة الوسيلة؛ راجع السجلات قبل أي إعادة حفظ.");
      const id = String(methods[0]!["id"]);
      saved.current.method = id;
      const outlets = fresh.outlets.filter(
        (x) =>
          (x["id"] === saved.current.outlet ||
            String(x["code"]).toUpperCase() === String(outlet["code"]).toUpperCase()) &&
          String(x["name"]).trim() === String(outlet["name"]).trim() &&
          (x["methods"] as string[]).includes(id),
      );
      if (outlets.length === 1) {
        saved.current.outlet = String(outlets[0]!["id"]);
        saved.current.uncertain = false;
        setMessage(
          "تُحقق بالقراءة من الوسيلة والمنفذ والربط؛ اضغط استكمال للتحقق النهائي دون إعادة حفظ.",
        );
      } else if (saved.current.uncertain)
        throw new Error(
          "الوسيلة محفوظة لكن نتيجة المنفذ غير محسومة. لا تكرر الإرسال؛ راجع السجلات.",
        );
      else setMessage("الوسيلة محفوظة؛ يمكنك استكمال حفظ المنفذ فقط.");
    },
    onError: (e) => toast.error(arabicError(e), { duration: 5000, closeButton: true }),
  });
  const pending = m.isPending || verify.isPending;
  const f = (k: string, label: string, ltr = false) => (
    <div className="space-y-1">
      <Label htmlFor={`ou-${k}`}>{label}</Label>
      <Input
        id={`ou-${k}`}
        dir={ltr ? "ltr" : undefined}
        inputMode={k.startsWith("fee_") ? "decimal" : ltr ? "text" : undefined}
        placeholder={k.startsWith("fee_") ? "مثال: 0.00" : undefined}
        value={outlet[k] ?? ""}
        onChange={(e) => setOutlet(k, e.target.value)}
      />
    </div>
  );
  const accSel = (k: string, label: string) => (
    <div className="space-y-1">
      <Label htmlFor={`ou-${k}`}>{label}</Label>
      <select
        id={`ou-${k}`}
        className={selectCls("w-full")}
        value={outlet[k] ?? ""}
        onChange={(e) => setOutlet(k, e.target.value)}
      >
        <option value="">غير محدد</option>
        {(d.ledger ?? []).map((a) => (
          <option key={`${a["connection"]}-${a["id"]}`} value={a["id"]}>
            {a["code"]} — {a["name"]}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) void close();
      }}
    >
      <DialogContent
        dir="rtl"
        className="channel-editor flex max-h-[92dvh] w-[calc(100%-1rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl border bg-card p-0 shadow-xl sm:w-[calc(100%-3rem)]"
      >
        <DialogHeader className="shrink-0 border-b bg-secondary/40 px-5 py-5 sm:px-6">
          <DialogTitle>
            {initial["id"] ? "تعديل وسيلة القبض ومنفذها" : "إضافة وسيلة قبض"}
          </DialogTitle>
          <DialogDescription>
            حدّد وسيلة الدفع، ثم المنفذ والحسابات. عمولات نقاط البيع تظهر مباشرة عند اختيار
            البطاقات.
          </DialogDescription>
        </DialogHeader>
        <div className="channel-editor-body min-h-0 flex-1 space-y-5 overflow-y-auto bg-muted/30 p-4 sm:p-6">
          <fieldset
            disabled={pending || !!saved.current.method}
            className="channel-input-panel space-y-4"
          >
            <legend className="channel-input-legend">
              <CreditCard aria-hidden className="size-5 text-primary" />
              وسيلة القبض
            </legend>
            <p className="text-xs leading-6 text-muted-foreground">
              الاسم الظاهر للموظفين وتصنيف الدفع والفروع التي يمكنها استخدامه.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="mm-code">الرمز</Label>
                <Input
                  id="mm-code"
                  dir="ltr"
                  disabled={!!method["id"]}
                  value={method["code"]}
                  onChange={(e) => setMethod("code", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mm-name">اسم الوسيلة المخصص داخل ركاز *</Label>
                <Input
                  id="mm-name"
                  required
                  value={method["name"]}
                  onChange={(e) => setMethod("name", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mm-category">فئة الدفع</Label>
                <select
                  id="mm-category"
                  disabled={locked}
                  className={selectCls("w-full")}
                  value={cfg.category ?? ""}
                  onChange={(e) => changeConfig({ category: e.target.value })}
                >
                  <option value="">اختر الفئة</option>
                  {Object.entries(PAYMENT_CATEGORIES).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="mm-type">نوع الدفع</Label>
                <select
                  id="mm-type"
                  disabled={locked || !cfg.category}
                  className={selectCls("w-full")}
                  value={cfg.type ?? ""}
                  onChange={(e) => changeConfig({ ...cfg, type: e.target.value })}
                >
                  <option value="">اختر النوع</option>
                  {Object.entries(PAYMENT_TYPES[cfg.category ?? ""] ?? {}).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              {cfg.category === "cards" && (
                <div className="space-y-1">
                  <Label htmlFor="mm-network">شبكة البطاقة</Label>
                  <select
                    id="mm-network"
                    disabled={locked}
                    className={selectCls("w-full")}
                    value={cfg.network ?? ""}
                    onChange={(e) => changeConfig({ ...cfg, network: e.target.value })}
                  >
                    <option value="">اختر الشبكة</option>
                    {Object.entries(CARD_NETWORKS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {["cards", "wallets", "gateways", "deferred"].includes(cfg.category ?? "") && (
                <div className="space-y-1">
                  <Label htmlFor="mm-provider">مزود الدفع {cfg.category !== "cards" && "*"}</Label>
                  <Input
                    id="mm-provider"
                    disabled={locked}
                    value={cfg.provider ?? ""}
                    onChange={(e) => changeConfig({ ...cfg, provider: e.target.value })}
                  />
                </div>
              )}
              {["wallets", "gateways", "deferred"].includes(cfg.category ?? "") && (
                <div className="space-y-1">
                  <Label htmlFor="mm-settlement">أيام التسوية المتفق عليها</Label>
                  <Input
                    id="mm-settlement"
                    type="number"
                    min={0}
                    max={365}
                    value={cfg.settlement_days ?? ""}
                    onChange={(e) => {
                      const next = { ...cfg };
                      if (e.target.value === "") delete next.settlement_days;
                      else next.settlement_days = Number(e.target.value);
                      changeConfig(next);
                    }}
                  />
                </div>
              )}
              {cfg.category === "deferred" && (
                <div className="space-y-1">
                  <Label htmlFor="mm-terms">شروط الاستحقاق *</Label>
                  <Input
                    id="mm-terms"
                    value={cfg.due_terms ?? ""}
                    onChange={(e) => changeConfig({ ...cfg, due_terms: e.target.value })}
                  />
                </div>
              )}

              <Checks
                label="الفروع المسموح بها (بلا اختيار = جميع الفروع)"
                options={d.schools}
                value={method["school_ids"] as string[]}
                onChange={(x) => setMethod("school_ids", x)}
              />
            </div>
          </fieldset>
          <label className="grid gap-1 text-sm">
            المنفذ المرتبط
            <select
              aria-label="المنفذ المرتبط"
              className={selectCls("w-full")}
              disabled={pending || !!saved.current.outlet || !!initialOutlet}
              value={outlet["id"] ?? ""}
              onChange={(e) => {
                setDirty(true);
                setOutletState(d.outlets.find((o) => o["id"] === e.target.value) ?? blank());
              }}
            >
              <option value="">إضافة منفذ جديد</option>
              {d.outlets
                .filter(
                  (o) => o["kind"] === kind || (o["methods"] as string[]).includes(initial["id"]),
                )
                .map((o) => (
                  <option key={o["id"]} value={o["id"]}>
                    {o["name"]}
                  </option>
                ))}
            </select>
          </label>
          <fieldset
            disabled={pending || !!saved.current.outlet}
            className="channel-input-panel space-y-4"
          >
            <legend className="channel-input-legend">
              <Landmark aria-hidden className="size-5 text-primary" />
              بيانات المنفذ · {KIND[effective["kind"]]}
            </legend>
            <p className="text-xs leading-6 text-muted-foreground">
              أدخل بيانات الفرع والجهاز والحساب الذي يستقبل التحصيل.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ou-code">الرمز</Label>
                <Input
                  id="ou-code"
                  dir="ltr"
                  disabled={!!outlet["id"]}
                  value={outlet["code"]}
                  onChange={(e) => setOutlet("code", e.target.value)}
                />
              </div>
              {f("name", "اسم المنفذ")}
              <div className="space-y-1">
                <Label htmlFor="ou-school">المدرسة أو الفرع</Label>
                <select
                  id="ou-school"
                  disabled={Number(outlet["used"] ?? 0) > 0}
                  className={selectCls("w-full")}
                  value={outlet["school_id"] ?? ""}
                  onChange={(e) => setOutlet("school_id", e.target.value)}
                >
                  {d.schools.map((s) => (
                    <option key={s["id"]} value={s["id"]}>
                      {s["name"]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ou-resp">الموظف المسؤول</Label>
                <select
                  id="ou-resp"
                  className={selectCls("w-full")}
                  value={outlet["responsible_user"] ?? ""}
                  onChange={(e) => setOutlet("responsible_user", e.target.value)}
                >
                  <option value="">—</option>
                  {d.staff.map((s) => (
                    <option key={s["id"]} value={s["id"]}>
                      {s["name"]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ou-starts">تاريخ بدء الاستخدام</Label>
                <Input
                  id="ou-starts"
                  type="date"
                  value={outlet["starts"] ?? ""}
                  onChange={(e) => setOutlet("starts", e.target.value)}
                />
              </div>
              {effective["kind"] === "pos" && (
                <>
                  {f("tid", "رقم الجهاز TID", true)}
                  {f("mid", "رقم التاجر MID", true)}
                </>
              )}
              {(effective["kind"] === "pos" || effective["kind"] === "bank_account") && (
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="ou-bacc">الحساب البنكي في قسم البنوك (للمطابقة)</Label>
                  <select
                    id="ou-bacc"
                    className={selectCls("w-full")}
                    value={outlet["bank_account_id"] ?? ""}
                    onChange={(e) => setOutlet("bank_account_id", e.target.value)}
                  >
                    <option value="">غير مرتبط</option>
                    {(d.bank_accounts ?? []).map((b) => (
                      <option key={b["id"]} value={b["id"]}>
                        {b["name"]}
                        {b["masked"] ? ` — ${b["masked"]}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {(effective["kind"] === "pos" || effective["kind"] === "bank_account") && (
                <>
                  {f("bank_name", "البنك")}
                  {f("bank_account_ref", "الحساب البنكي المرتبط")}
                </>
              )}
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="ou-acc">الحساب المقابل في وافق</Label>
                <select
                  id="ou-acc"
                  className={selectCls("w-full")}
                  value={outlet["wafeq_account_id"] ?? ""}
                  onChange={(e) => setOutlet("wafeq_account_id", e.target.value)}
                >
                  <option value="">غير محدد</option>
                  {d.accounts.map((a) => (
                    <option key={`${a["connection"]}-${a["id"]}`} value={a["id"]}>
                      {a["code"] ? `${a["code"]} — ` : ""}
                      {a["name"]} ({a["connection"]})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  الحسابات من المراجع المتزامنة مع وافق (المفعّل لها السداد). لا يُعتمد أي حساب
                  تلقائيًا للترحيل.
                </p>
              </div>
              {effective["kind"] === "pos" && (
                <section
                  aria-labelledby="pos-commission-heading"
                  className="sm:col-span-2 rounded-xl border border-primary/20 bg-secondary/30 p-4"
                >
                  <div className="mb-4 flex items-start gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <Settings2 aria-hidden className="size-5" />
                    </span>
                    <div>
                      <h3 id="pos-commission-heading" className="font-bold">
                        عمولات جهاز نقاط البيع
                      </h3>
                      <p className="mt-1 text-xs leading-6 text-muted-foreground">
                        عمولة الجهاز الافتراضية؛ التعرفة المؤرخة الخاصة بالوسيلة لها الأولوية عند
                        وجودها. لا تغيّر هذه الإعدادات العمليات السابقة.
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    {f("fee_pct", "نسبة العمولة %", true)}
                    {f("fee_fixed", "عمولة ثابتة لكل عملية", true)}
                    {f("fee_vat_pct", "ضريبة العمولة %", true)}
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {accSel("fee_wafeq_account", "حساب العمولة في وافق")}
                    {accSel("fee_vat_wafeq_account", "حساب ضريبة العمولة في وافق")}
                  </div>
                </section>
              )}
              {effective["kind"] === "cash_box" && (
                <section
                  aria-label="حسابات فروقات الصندوق"
                  className="sm:col-span-2 rounded-xl border bg-muted/30 p-4"
                >
                  <h3 className="mb-3 text-sm font-bold">حسابات فروقات الصندوق</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {accSel("shortage_wafeq_account", "حساب عجز الصندوق في وافق")}
                    {accSel("surplus_wafeq_account", "حساب زيادة الصندوق في وافق")}
                  </div>
                </section>
              )}
            </div>
          </fieldset>
          {effective["kind"] === "pos" && !outlet["id"] && (
            <div className="rounded-xl border bg-secondary/30 p-4 text-sm leading-7">
              <h3 className="font-bold">التعرفة المؤرخة</h3>
              احفظ الوسيلة والجهاز أولًا، ثم افتح تعديل الجهاز لإضافة تعرفة بتاريخ سريان. الحفظ
              الحالي يحفظ العمولة الافتراضية فقط، ولا ينشئ تعرفة مؤرخة تلقائيًا.
            </div>
          )}
          {effective["kind"] === "pos" && outlet["id"] && (
            <WafeqSection title="التعرفات المؤرخة لهذا الجهاز">
              <PosTariffs
                orgId={orgId}
                outlets={[outlet]}
                methods={d.methods.filter((x) =>
                  ((outlet["methods"] as string[]) ?? []).includes(x["id"]),
                )}
              />
            </WafeqSection>
          )}
          {invalidStaff && (
            <p role="alert" className="text-sm text-destructive">
              الفرع المختار لا يتوافق مع صلاحيات الموظفين الحالية. راجع الفرع دون تعديل صلاحياتهم
              هنا.
            </p>
          )}
          {message && (
            <Button variant="outline" disabled={pending} onClick={() => verify.mutate()}>
              التحقق من نتيجة الحفظ
            </Button>
          )}
          {message && (
            <p role="status" className="rounded-lg border p-3 text-sm">
              {message}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t bg-card px-5 py-4 sm:px-6">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck aria-hidden className="size-4 text-primary" />
            يتم التحقق من الوسيلة والمنفذ بعد الحفظ
          </p>
          <div className="flex gap-2">
            <Button
              className="h-11 min-w-28"
              disabled={!methodOk || !outletOk || pending || saved.current.uncertain}
              onClick={() => m.mutate()}
            >
              {pending
                ? "جارٍ الحفظ والتحقق"
                : saved.current.method
                  ? "استكمال الحفظ والتحقق"
                  : "حفظ"}
            </Button>
            <Button
              className="h-11"
              variant="outline"
              disabled={pending}
              onClick={() => void close()}
            >
              إلغاء
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const ISSUE: Record<string, string> = {
  payment_account_missing: "لم يُحدَّد حساب السداد في وافق",
  payment_account_invalid: "حساب السداد غير موجود في مراجع وافق المتزامنة",
  payment_account_not_payable: "حساب السداد غير مفعّل للمدفوعات في وافق",
  commission_account_missing: "حساب العمولة غير محدد أو غير صالح",
  commission_vat_account_missing: "حساب ضريبة العمولة غير محدد أو غير صالح",
  settlement_bank_missing: "الحساب البنكي للتسوية غير مرتبط",
  shortage_account_missing: "حساب عجز الصندوق غير محدد أو غير صالح",
  surplus_account_missing: "حساب زيادة الصندوق غير محدد أو غير صالح",
};
/** Server check (sf_outlet_readiness): posting to Wafeq stays blocked for an outlet while any issue remains. */
function OutletReadiness({ orgId, onEdit }: { orgId: string; onEdit: (id: string) => void }) {
  const q = useQuery({
    queryKey: [...SF_KEY, "outlet-ready", orgId],
    queryFn: async () =>
      (await call("sf_outlet_readiness", { _org: orgId })) as {
        ready: boolean;
        outlets: Row[];
      },
  });
  if (q.isLoading) return <p role="status">جارٍ التحقق من جاهزية المنافذ…</p>;
  if (q.error)
    return <ErrorState message="تعذر التحقق من جاهزية المنافذ" onRetry={() => void q.refetch()} />;
  if (!q.data) return <p role="alert">تعذر التحقق من جاهزية المنافذ.</p>;
  const bad = q.data.outlets.filter((o) => (o["issues"] as string[]).length);
  return (
    <section
      aria-labelledby="ch-r"
      className={`rounded-2xl border p-4 ${bad.length ? "border-amber-300 bg-amber-50" : "bg-card"}`}
    >
      <h3 id="ch-r" className="font-bold">
        جاهزية المنافذ للترحيل إلى وافق
      </h3>
      {!q.data.outlets.length ? (
        <p className="text-xs text-muted-foreground">لا توجد منافذ مفعّلة.</p>
      ) : !bad.length ? (
        <p className="text-xs text-muted-foreground">جميع المنافذ المفعّلة مكتملة الربط.</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {bad.map((o) => (
            <li key={o["id"]}>
              <b>{o["name"]}</b>: {(o["issues"] as string[]).map((i) => ISSUE[i] ?? i).join("، ")}
              <Button variant="outline" className="ms-2" onClick={() => onEdit(String(o["id"]))}>
                فتح إعداد المنفذ
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        لن يُرحَّل أي تحصيل من منفذ غير مكتمل الربط.
      </p>
    </section>
  );
}

const ACT: Record<string, string> = {
  view: "عرض وتقارير",
  collect: "تحصيل",
  discount: "خصم",
  transport: "نقل",
  export: "تصدير",
  approve: "اعتماد",
};
const act = (c: Row) =>
  c["section"] === "wafeq" ? "التكامل المحاسبي (وافق)" : (ACT[c["action"]] ?? c["action"]);
/** Read-only (sf_perm_status → _perm_base/_perm_granted/_perm_denied/_perm_allows_user, the real engine): per school and action. Edits stay in the permissions tree. */
function PermStatus({ orgId }: { orgId: string }) {
  const q = useQuery({
    queryKey: [...SF_KEY, "perm-status", orgId],
    queryFn: async () => (await call("sf_perm_status", { _org: orgId })) as Row[],
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message="تعذر قراءة الصلاحيات الفعلية" onRetry={() => void q.refetch()} />;
  const src = (c: Row) =>
    c["denied"]
      ? "ممنوعة فرديًا"
      : c["granted"]
        ? "ممنوحة فرديًا/قالب"
        : c["base"]
          ? "افتراضية من الدور"
          : "—";
  return (
    <section aria-labelledby="ch-p" className="space-y-2 rounded-2xl border bg-card p-4">
      <h3 id="ch-p" className="font-bold">
        حالة صلاحيات المالية
      </h3>
      <p className="text-xs text-muted-foreground">
        النتيجة الفعلية من محرك الصلاحيات نفسه، لكل فرع. للعرض فقط؛ التعديل من شجرة الصلاحيات وإعداد
        المنافذ.
      </p>
      <WafeqRecords label="عرض الصلاحيات المالية الفعلية">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground">
                <th className="p-2 text-start">الموظف</th>
                <th className="p-2 text-start">الفرع</th>
                <th className="p-2 text-start">الصلاحية</th>
                <th className="p-2 text-start">المصدر</th>
                <th className="p-2 text-start">النتيجة</th>
                <th className="p-2 text-start">المنافذ المصرح بها</th>
              </tr>
            </thead>
            <tbody>
              {q.data.flatMap((r) =>
                r["owner"]
                  ? [
                      <tr key={r["user_id"]} className="border-t">
                        <td className="p-2">{r["name"]}</td>
                        <td className="p-2 text-xs" colSpan={4}>
                          مدير النظام — كل الصلاحيات في كل الفروع
                        </td>
                        <td className="p-2 text-xs">
                          {(r["outlets"] as string[]).join("، ") || "—"}
                        </td>
                      </tr>,
                    ]
                  : ((r["cells"] as Row[]).length ? (r["cells"] as Row[]) : [{}]).map((c, i) => (
                      <tr key={`${r["user_id"]}-${i}`} className="border-t">
                        <td className="p-2">{i === 0 ? r["name"] : ""}</td>
                        <td className="p-2 text-xs">{c["school"] ?? "—"}</td>
                        <td className="p-2 text-xs">
                          {c["section"] ? act(c) : "لا صلاحيات مالية"}
                        </td>
                        <td className="p-2 text-xs">{c["section"] ? src(c) : "—"}</td>
                        <td className="p-2 text-xs">
                          {c["section"] ? (c["effective"] ? "مسموح" : "غير مسموح") : "—"}
                        </td>
                        <td className="p-2 text-xs">
                          {i === 0 ? (r["outlets"] as string[]).join("، ") || "—" : ""}
                        </td>
                      </tr>
                    )),
              )}
            </tbody>
          </table>
        </div>
      </WafeqRecords>
    </section>
  );
}

/** Bank-matching window and allowed difference (sf_match_settings_get/_save, owner). */
function MatchSettings({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const key = [...SF_KEY, "match-settings", orgId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => (await call("sf_match_settings_get", { _org: orgId })) as Row,
  });
  const [v, setV] = useState<{ w: string; t: string } | null>(null);
  const m = useMutation({
    mutationFn: () =>
      call("sf_match_settings_save", {
        _org: orgId,
        _window: Number(v?.w),
        _tolerance: Number(v?.t),
      }),
    onSuccess: () => {
      toast.success("تم الحفظ");
      setV(null);
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  if (!q.data) return null;
  const cur = v ?? {
    w: String(q.data["window"]),
    t: String(q.data["tolerance"]),
  };
  return (
    <section
      aria-labelledby="ch-ms"
      className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4"
    >
      <div className="grow">
        <h3 id="ch-ms" className="font-bold">
          إعدادات المطابقة البنكية
        </h3>
        <p className="text-xs text-muted-foreground">
          نطاق الأيام لاقتراح الحركات البنكية، وحد الفرق المسموح بمراجعته.
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ms-w">نطاق الأيام</Label>
        <Input
          id="ms-w"
          type="number"
          min="0"
          max="60"
          className="w-24"
          value={cur.w}
          onChange={(e) => setV({ ...cur, w: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ms-t">الفرق المسموح (ر.س)</Label>
        <Input
          id="ms-t"
          type="number"
          min="0"
          step="0.01"
          className="w-28"
          value={cur.t}
          onChange={(e) => setV({ ...cur, t: e.target.value })}
        />
      </div>
      <Button disabled={!v || m.isPending} onClick={() => m.mutate()}>
        حفظ
      </Button>
    </section>
  );
}

/** POS tariffs per device + method with validity dates (sf_pos_tariff_*); each card payment freezes the tariff in force. */
function PosTariffs({
  orgId,
  outlets,
  methods,
  readOnly = false,
  onEdit,
}: {
  orgId: string;
  outlets: Row[];
  methods: Row[];
  readOnly?: boolean;
  onEdit?: (outlet: Row) => void;
}) {
  const qc = useQueryClient();
  const key = [...SF_KEY, "pos-tariffs", orgId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => (await call("sf_pos_tariff_list", { _org: orgId })) as Row[],
  });
  const blank = {
    outlet_id: String(outlets[0]?.["id"] ?? ""),
    method_id: "",
    fee_pct: "",
    fee_fixed: "",
    min_fee: "",
    max_fee: "",
    vat_pct: "15",
    vat_inclusive: false,
    starts: new Date().toISOString().slice(0, 10),
    ends: "",
  };
  const [v, setV] = useState<Record<string, string | boolean>>(blank);
  const m = useMutation({
    mutationFn: ({ fn, args }: { fn: string; args: Row }) => call(fn, args),
    onSuccess: () => {
      toast.success("تم الحفظ");
      setV(blank);
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  if (!outlets.length)
    return (
      <p className="text-sm text-muted-foreground">
        لا توجد أجهزة نقاط بيع محفوظة. أضف وسيلة وجهازًا أولًا.
      </p>
    );
  const tariffs = (q.data ?? []).filter((t) =>
    outlets.some((o) => t["outlet_id"] === o["id"] || t["outlet"] === o["name"]),
  );
  const mName = (id: string) => methods.find((x) => x["id"] === id)?.["name"] ?? "—";
  const inp = (k: string, l: string, type = "number") => (
    <div className="space-y-1">
      <Label htmlFor={`pt-${k}`}>{l}</Label>
      <Input
        id={`pt-${k}`}
        type={type}
        step="0.01"
        value={String(v[k] ?? "")}
        onChange={(e) => setV({ ...v, [k]: e.target.value })}
      />
    </div>
  );
  return (
    <section
      aria-labelledby={readOnly ? "ch-pt-register" : "ch-pt-editor"}
      className="space-y-3 rounded-2xl border bg-card p-4"
    >
      <h3 id={readOnly ? "ch-pt-register" : "ch-pt-editor"} className="font-bold">
        تعرفات عمولة أجهزة نقاط البيع
      </h3>
      <p className="text-xs text-muted-foreground">
        تعرفة لكل جهاز ولكل وسيلة (مدى، فيزا، ماستركارد…) بفترة سريان. تُحفظ التعرفة المطبقة مع كل
        عملية وقت تسجيلها، فلا يتغير ماضي العمولات عند تعديل التعرفة. بدون تعرفة تُستخدم عمولة
        الجهاز الافتراضية.
      </p>
      {q.error && <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />}
      {q.isLoading && <LoadingState />}
      {readOnly && (
        <p className="text-sm text-muted-foreground">
          هذا سجل مراجعة فقط. لإضافة تعرفة أو إنهائها، افتح نموذج الوسيلة والجهاز.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="p-2 text-start text-xs font-bold">الأجهزة المسجلة ووسائلها</caption>
          <thead>
            <tr className="text-xs text-muted-foreground">
              {[
                "الجهاز",
                "الحالة",
                "الوسائل المرتبطة",
                "العمولة الافتراضية",
                "التعرفات المسجلة",
                ...(readOnly ? ["إدارة التعرفة"] : []),
              ].map((h) => (
                <th key={h} className="p-2 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {outlets.map((o) => (
              <tr key={o["id"]} className="border-t text-xs">
                <td className="p-2 font-medium">{o["name"]}</td>
                <td className="p-2">{o["active"] ? "مفعّل" : "معطّل"}</td>
                <td className="p-2">
                  {((o["methods"] as string[] | undefined) ?? []).map(mName).join("، ") || "—"}
                </td>
                <td className="p-2">
                  {o["fee_pct"] ?? 0}% + {o["fee_fixed"] ?? 0} (ضريبة {o["fee_vat_pct"] ?? 0}%)
                </td>
                <td className="p-2">
                  {
                    (q.data ?? []).filter(
                      (t) => t["outlet_id"] === o["id"] || t["outlet"] === o["name"],
                    ).length
                  }
                </td>
                {readOnly && (
                  <td className="p-2">
                    <Button size="sm" variant="outline" onClick={() => onEdit?.(o)}>
                      فتح نموذج الوسيلة والجهاز
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <div className="channel-input-panel grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="pt-o">الجهاز</Label>
            <select
              id="pt-o"
              className={selectCls("w-full")}
              value={String(v["outlet_id"])}
              onChange={(e) => setV({ ...v, outlet_id: e.target.value })}
            >
              {outlets
                .filter((o) => o["active"])
                .map((o) => (
                  <option key={o["id"]} value={o["id"]}>
                    {o["name"]}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pt-m">الوسيلة</Label>
            <select
              id="pt-m"
              className={selectCls("w-full")}
              value={String(v["method_id"])}
              onChange={(e) => setV({ ...v, method_id: e.target.value })}
            >
              <option value="">كل الوسائل</option>
              {methods.map((x) => (
                <option key={x["id"]} value={x["id"]}>
                  {x["name"]}
                </option>
              ))}
            </select>
          </div>
          {inp("fee_pct", "النسبة %")}
          {inp("fee_fixed", "مبلغ ثابت لكل عملية")}
          {inp("min_fee", "الحد الأدنى")}
          {inp("max_fee", "الحد الأقصى")}
          {inp("vat_pct", "ضريبة العمولة %")}
          <label className="flex items-end gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              checked={!!v["vat_inclusive"]}
              onChange={(e) => setV({ ...v, vat_inclusive: e.target.checked })}
            />{" "}
            العمولة شاملة الضريبة
          </label>
          {inp("starts", "يسري من", "date")}
          {inp("ends", "حتى (اختياري)", "date")}
          <div className="flex items-end">
            <Button
              disabled={m.isPending || !v["outlet_id"] || !v["starts"]}
              onClick={() =>
                m.mutate({
                  fn: "sf_pos_tariff_save",
                  args: { _org: orgId, _p: v },
                })
              }
            >
              إضافة تعرفة
            </Button>
          </div>
        </div>
      )}
      {tariffs.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                {[
                  "الجهاز",
                  "الوسيلة",
                  "النسبة",
                  "الثابت",
                  "الأدنى/الأقصى",
                  "الضريبة",
                  "السريان",
                  "إجراء",
                ].map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tariffs.map((t) => (
                <tr key={t["id"]} className="border-t text-xs">
                  <td className="p-2">{t["outlet"]}</td>
                  <td className="p-2">{t["method"] ?? "كل الوسائل"}</td>
                  <td className="p-2">{t["fee_pct"]}%</td>
                  <td className="p-2">{t["fee_fixed"]}</td>
                  <td className="p-2">
                    {t["min_fee"] ?? "—"} / {t["max_fee"] ?? "—"}
                  </td>
                  <td className="p-2">
                    {t["vat_pct"]}%{t["vat_inclusive"] ? " (شاملة)" : ""}
                  </td>
                  <td className="p-2">
                    {t["starts"]} → {t["ends"] ?? "مفتوحة"}
                  </td>
                  <td className="p-2">
                    {!readOnly && !t["ends"] && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void (async () => {
                            const d = await askText("تاريخ انتهاء التعرفة (YYYY-MM-DD)", {
                              ok: "إنهاء",
                              initial: new Date().toISOString().slice(0, 10),
                            });
                            if (d)
                              m.mutate({
                                fn: "sf_pos_tariff_end",
                                args: { _org: orgId, _id: t["id"], _ends: d },
                              });
                          })()
                        }
                      >
                        إنهاء
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

const POST_ISSUE: Record<string, string> = {
  outlet_missing: "تحصيل بلا منفذ",
  student_customer_unlinked: "الطالب غير مرتبط بعميل في وافق",
  payment_account_not_asset: "حساب سداد المنفذ ليس حساب أصول",
  outlet_inactive: "المنفذ معطّل",
};
function PostTestRun({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const key = [...SF_KEY, "post-test", orgId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await call("sf_post_test_info", { _org: orgId })) as {
        connections: Row[];
        runs: Row[];
        staged: number;
      },
  });
  const [conn, setConn] = useState("");
  const [res, setRes] = useState<Row | null>(null);
  const prepare = useServerFn(prepareWafeqSyntheticCollections);
  const m = useMutation({
    mutationFn: (connectionId: string) => prepare({ data: { orgId, connectionId } }),
    onSuccess: (r) => {
      setRes(r as Row);
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const d = q.data;
  const c = conn || String(d?.connections[0]?.["id"] ?? "");
  if (!d?.connections.length) return null;
  const items = (res?.["items"] as Row[] | undefined) ?? [];
  return (
    <section aria-labelledby="ch-pt-run" className="space-y-3 rounded-2xl border bg-card p-4">
      <h3 id="ch-pt-run" className="font-bold">
        الترحيل التجريبي المعزول
      </h3>
      <p className="text-xs text-muted-foreground">
        يفحص التحصيلات غير المرحّلة ويجهّز الصالح منها كمعاينة محجوبة. لا يُرسل أي شيء إلى وافق،
        والترحيل العام معطّل.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="pt-conn">الاتصال</Label>
          <select
            id="pt-conn"
            className={selectCls("w-56")}
            value={c}
            onChange={(e) => setConn(e.target.value)}
          >
            {d.connections.map((x) => (
              <option key={x["id"]} value={x["id"]}>
                {x["name"]}
              </option>
            ))}
          </select>
        </div>
        <Button
          disabled={m.isPending}
          onClick={() => {
            setConn(c);
            m.mutate(c);
          }}
        >
          تشغيل الفحص التجريبي
        </Button>
        <span className="text-xs text-muted-foreground">
          المعاينات المجهزة حتى الآن: {d.staged}
        </span>
      </div>
      {res && (
        <div className="space-y-2 text-sm">
          <p>
            جُهّز: <b>{String(res["staged"])}</b> — محجوب: <b>{String(res["blocked"])}</b> — إرسال
            خارجي: <b>لا</b>
          </p>
          <ul className="max-h-48 overflow-auto text-xs">
            {items
              .filter((i) => i["issues"])
              .map((i) => (
                <li key={String(i["collection"])} className="border-t py-1">
                  {String(i["collection"]).slice(0, 8)} —{" "}
                  {((i["issues"] as string[]) ?? []).map((x) => POST_ISSUE[x] ?? x).join("، ")}
                </li>
              ))}
          </ul>
        </div>
      )}
      {d.runs.length ? (
        <div className="text-xs">
          <p className="font-bold">آخر التشغيلات</p>
          {d.runs.map((r, i) => {
            const x = r["data"] as Row;
            return (
              <p key={i}>
                {String(r["at"]).slice(0, 16).replace("T", " ")} — جُهّز {String(x["staged"])}،
                محجوب {String(x["blocked"])}
              </p>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function MethodPermissions({ orgId, d }: { orgId: string; d: Setup }) {
  const qc = useQueryClient();
  const [method, setMethod] = useState("");
  const [outlet, setOutlet] = useState("");
  const [users, setUsers] = useState<string[] | null>(null);
  const selected = d.outlets.find((o) => o["id"] === outlet);
  const access = (d.method_access ?? []).find(
    (a) => a["outlet_id"] === outlet && a["method_id"] === method,
  );
  const current =
    users ??
    (access?.["user_ids"] as string[] | undefined) ??
    (selected?.["users"] as string[] | undefined) ??
    [];
  const staff = d.staff.filter(
    (s) =>
      (s["school_ids"] as (string | null)[] | undefined)?.some(
        (id) => id === null || id === selected?.["school_id"],
      ) || current.includes(s["id"]),
  );
  const save = useMutation({
    mutationFn: () =>
      call("sf_outlet_save", {
        _org: orgId,
        _p: {
          id: outlet,
          method_access: [{ method_id: method, users: current }],
        },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: SF_KEY });
      setUsers(null);
      toast.success("حُفظت صلاحيات الوسيلة والمنفذ");
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  return (
    <section aria-labelledby="method-perms" className="space-y-3 rounded-2xl border bg-card p-4">
      <h3 id="method-perms" className="font-bold">
        صلاحيات القبض
      </h3>
      <p className="text-xs text-muted-foreground">
        اختر الوسيلة ثم المنفذ لتحديد الموظفين. صلاحية التحصيل العامة والفرع تبقيان مطلوبتين؛ مدير
        النظام يحتفظ بصلاحيته.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span>وسيلة القبض وصلاحياتها</span>
          <select
            className={selectCls("w-full")}
            value={method}
            onChange={async (e) => {
              const value = e.target.value;
              if (users !== null && !(await ask("تغيير الوسيلة دون حفظ الصلاحيات؟"))) return;
              setMethod(value);
              setOutlet("");
              setUsers(null);
            }}
          >
            <option value="">اختر الوسيلة</option>
            {d.methods.map((m) => (
              <option key={m["id"]} value={m["id"]}>
                {m["name"]} — {m["active"] ? "مفعّلة" : "معطّلة"}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span>منفذ صلاحيات الوسيلة</span>
          <select
            className={selectCls("w-full")}
            disabled={!method}
            value={outlet}
            onChange={async (e) => {
              const value = e.target.value;
              if (users !== null && !(await ask("تغيير المنفذ دون حفظ الصلاحيات؟"))) return;
              setOutlet(value);
              setUsers(null);
            }}
          >
            <option value="">اختر المنفذ</option>
            {d.outlets
              .filter((o) => (o["methods"] as string[]).includes(method))
              .map((o) => (
                <option key={o["id"]} value={o["id"]}>
                  {o["name"]} — {d.schools.find((s) => s["id"] === o["school_id"])?.["name"]}
                </option>
              ))}
          </select>
        </label>
      </div>
      {selected && (
        <>
          <Checks
            key={`${method}:${outlet}`}
            label="الموظفون المصرح لهم بالوسيلة والمنفذ"
            options={staff}
            value={current}
            onChange={setUsers}
          />
          <p className="text-xs text-muted-foreground">
            {access
              ? "قائمة مستقلة لهذه الوسيلة؛ بلا اختيار = لا موظفين."
              : "تُستخدم صلاحيات المنفذ الحالية حتى تحفظ قائمة مستقلة للوسيلة."}
          </p>
          <Button disabled={users === null || save.isPending} onClick={() => save.mutate()}>
            حفظ الصلاحيات
          </Button>
        </>
      )}
    </section>
  );
}
