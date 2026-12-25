// «C-Pay – كلاسيرا للدفع الإلكتروني»: one card plus one management page over the existing payment-gateway store
// Product authentication and explicit school enrollment remain distinct.
import { cpayMerchantAdmin } from "@/lib/cpay-merchant.functions";
import { useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Copy,
  ExternalLink,
  FlaskConical,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { useLang, useT } from "@/i18n";
import logo from "@/assets/cpay-logo.png.asset.json";
import {
  CPAY_CALLBACK_URL,
  CPAY_RECEIVER_ORIGIN,
  CPAY_WEBHOOK_URL,
  cpayCredentialsReady,
  cpayOperationState,
  type CpayGateway,
  type CpayMerchant,
  type CpayOperation,
  type CpayWorkspaceData,
} from "@/lib/cpay-management";
import {
  checkCpayReceivers,
  cpayWorkspace,
  inquireCpayPayment,
  saveCpayConfiguration,
  testCpayConnection,
} from "@/lib/cpay-management.functions";
import { MerchantPanel, MerchantSummary } from "./cpay-merchant";
import { Badge, fmt } from "./shared";

const TABS = ["overview", "settings", "receivers", "operations", "reconciliation", "logs"] as const;
type Tab = (typeof TABS)[number];
const key = (org: string) => ["cpay", org];
const money = (n: number) => Number(n).toFixed(2);
const readable = (e: unknown, fallback: string) =>
  e instanceof Error && /[\u0600-\u06FF]/.test(e.message) ? e.message : fallback;
const TONE = {
  muted: "bg-muted text-muted-foreground",
  ok: "bg-success/15 text-success",
  warn: "bg-warning/15 text-warning-foreground",
  bad: "bg-destructive/15 text-destructive",
  info: "bg-primary/10 text-primary",
};
const EVENTS: Record<string, [string, string]> = {
  cpay_live_enable: ["فُعّل الدفع للمدرسة", "Payments enabled"],
  cpay_live_disable: ["أُوقف الدفع للمدرسة", "Payments disabled"],
  cpay_live_attest: ["تم التحقق من إثبات التاجر", "Merchant proof verified"],
  cpay_inquiry_paid: ["تأكيد السداد", "Payment confirmed"],
  cpay_inquiry_approved: ["تمت الموافقة دون تحصيل", "Approved, not collected"],
  cpay_inquiry_rejected: ["رُفضت العملية", "Rejected"],
  cpay_inquiry_refunded: ["استرداد قيد المراجعة", "Refund under review"],
  cpay_inquiry_partially_refunded: ["استرداد جزئي قيد المراجعة", "Partial refund under review"],
  cpay_inquiry_not_paid: ["لم يتم السداد", "Not paid"],
  cpay_group_save: ["حُفظ اتصال المجموعة", "Group connection saved"],
  cpay_group_start: ["بدأ اختبار الاتصال المركزي", "Group authentication started"],
  cpay_group_success: ["نجحت مصادقة المجموعة", "Group authenticated"],
  cpay_group_failure: ["فشلت مصادقة المجموعة", "Group authentication failed"],
  cpay_profile_saved: ["حُفظ ملف التاجر", "Merchant saved"],
  cpay_probe_started: ["بدأ فحص المصادقة", "Authentication started"],
  cpay_probe_passed: ["نجح فحص المصادقة", "Authentication passed"],
  cpay_probe_failed: ["فشل فحص المصادقة", "Authentication failed"],
  cpay_configuration_saved: ["حفظ إعداد الاتصال", "Connection settings saved"],
  cpay_test_merchant_bound: ["ربط تاجر بمدرسة", "Merchant linked to school"],
  cpay_connection_test_passed: ["نجاح اختبار الاتصال", "Connection test passed"],
  cpay_connection_test_failed: ["فشل اختبار الاتصال", "Connection test failed"],
  cpay_test_order_bound: ["ربط طلب C-Pay بالفاتورة", "C-Pay order bound to invoice"],
  payment_requested: ["طلب دفع جديد", "Payment requested"],
  verification_paid: ["تأكيد سداد", "Payment confirmed"],
  verification_failed: ["تأكيد فشل", "Failure confirmed"],
  verification_cancelled: ["تأكيد إلغاء", "Cancellation confirmed"],
  verification_pending: ["ما زال معلقًا", "Still pending"],
};

function useCpay(orgId: string) {
  const fn = useServerFn(cpayWorkspace);
  return useQuery({
    queryKey: key(orgId),
    queryFn: () => fn({ data: { orgId } }) as Promise<CpayWorkspaceData>,
    retry: false,
  });
}
function gatewayState(g: CpayGateway | undefined) {
  if (!g) return { k: "cpay.notConfigured", cls: TONE.muted };
  if (g.last_test_ok && g.last_test_at) return { k: "cpay.verified", cls: TONE.ok };
  if (g.last_test_at && g.last_error) return { k: "cpay.failed", cls: TONE.bad };
  return { k: "cpay.configured", cls: TONE.warn };
}
function Logo() {
  const [unavailable, setUnavailable] = useState(false);
  return (
    <span className="grid h-10 w-24 shrink-0 place-items-center rounded-lg border border-border bg-white px-2">
      {unavailable ? (
        <span dir="ltr" role="img" aria-label="C-Pay" className="font-bold text-slate-800">
          C-Pay
        </span>
      ) : (
        <img
          onError={() => setUnavailable(true)}
          src={logo.url}
          alt="C-Pay"
          width={102}
          height={40}
          className="h-7 w-auto object-contain"
        />
      )}
    </span>
  );
}
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}:</dt>
      <dd className="min-w-0 wrap-break-word font-medium">{children}</dd>
    </div>
  );
}
function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold sm:text-base">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
function Td({ children, ltr }: { children: ReactNode; ltr?: boolean }) {
  return (
    <td className="px-3 py-2 align-top" dir={ltr ? "ltr" : undefined}>
      {children}
    </td>
  );
}
function Grid({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-muted/50">
          <tr>
            {head.map((h) => (
              <th
                key={h}
                className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-muted-foreground"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

function latestPayment(data?: CpayWorkspaceData) {
  if (!data?.merchantSetup) return data?.gateways[0]?.last_operation_at;
  return data.gateways
    .map((g) => g.last_operation_at)
    .filter((d): d is string => !!d)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
}
function GroupStatus({ orgId, time = false }: { orgId: string; time?: boolean }) {
  const invoke = useServerFn(cpayMerchantAdmin),
    en = useLang() === "en";
  const q = useQuery({
    queryKey: ["cpay-merchant", orgId],
    queryFn: () => invoke({ data: { orgId, action: "list" } }),
    retry: false,
    gcTime: 0,
  });
  const c = q.data?.connection;
  if (time) return <>{c?.testedAt ? fmt(c.testedAt) : "—"}</>;
  return (
    <Badge cls={c?.ok ? TONE.ok : TONE.info}>
      {q.isError
        ? en
          ? "Unavailable"
          : "تعذّرت القراءة"
        : q.isLoading
          ? "…"
          : c?.ok
            ? en
              ? "Group authenticated"
              : "نجحت مصادقة المجموعة"
            : c
              ? en
                ? "Verify connection"
                : "يلزم التحقق من الاتصال"
              : en
                ? "Not configured"
                : "لم يُعدّ الربط"}
    </Badge>
  );
}
export function CpayCard({ orgId, onManage }: { orgId: string; onManage: () => void }) {
  const t = useT(),
    q = useCpay(orgId);
  const g = q.data?.gateways[0],
    st = gatewayState(g);
  return (
    <section
      aria-label={t("cpay.title")}
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <Logo />
        <div className="min-w-0">
          <h3 className="text-base font-bold">{t("cpay.title")}</h3>
          <p className="text-xs text-muted-foreground">{t("cpay.description")}</p>
        </div>
      </div>
      {q.isLoading ? (
        <LoadingState rows={1} />
      ) : q.error ? (
        <p role="alert" className="rounded-lg bg-muted p-2 text-xs text-muted-foreground">
          {readable(
            q.error,
            t(
              q.error instanceof Error && q.error.message === "Test environment only"
                ? "cpay.productionDisabled"
                : "cpay.loadFailed",
            ),
          )}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {q.data?.merchantSetup ? (
              <GroupStatus orgId={orgId} />
            ) : (
              <Badge cls={st.cls}>{t(st.k)}</Badge>
            )}
            <Badge cls={TONE.info}>
              {t(
                q.data?.access === "sandbox"
                  ? "cpay.environment"
                  : q.data?.merchantSetup
                    ? "cpay.productionSetup"
                    : "cpay.readOnly",
              )}
            </Badge>
          </div>
          <dl className="space-y-1.5">
            <Line label={t("cpay.lastTest")}>
              {q.data?.merchantSetup ? (
                <GroupStatus orgId={orgId} time />
              ) : g?.last_test_at ? (
                fmt(g.last_test_at)
              ) : (
                t("cpay.never")
              )}
            </Line>
            <Line label={t("cpay.lastPayment")}>
              {latestPayment(q.data) ? fmt(latestPayment(q.data)!) : t("cpay.none")}
            </Line>
            <Line label={t("cpay.lastError")}>
              <span className={g?.last_error ? "text-destructive" : ""}>
                {g?.last_error ? g.last_error.slice(0, 160) : t("cpay.none")}
              </span>
            </Line>
          </dl>
        </>
      )}
      <div className="mt-auto pt-1">
        <Button size="sm" onClick={onManage}>
          {t("cpay.manage")}
        </Button>
      </div>
    </section>
  );
}

export function CpayWorkspace({
  orgId,
  tab,
  onTab,
}: {
  orgId: string;
  tab?: string | undefined;
  onTab?: (t: Tab) => void;
}) {
  const t = useT(),
    q = useCpay(orgId);
  const [local, setLocal] = useState<Tab>("overview");
  const current: Tab = onTab ? (TABS.find((x) => x === tab) ?? "overview") : local;
  const go = (x: Tab) => (onTab ? onTab(x) : setLocal(x));
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return (
      <ErrorState
        message={readable(
          q.error,
          t(
            q.error instanceof Error && q.error.message === "Test environment only"
              ? "cpay.productionDisabled"
              : "cpay.loadFailed",
          ),
        )}
        onRetry={() => void q.refetch()}
      />
    );
  const data = q.data,
    g = data.gateways[0],
    st = gatewayState(g);
  return (
    <div key={orgId} className="space-y-4" data-testid="cpay-workspace">
      <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border border-border bg-card p-4">
        <Logo />
        <div className="min-w-0">
          <h2 className="text-lg font-bold sm:text-xl">{t("cpay.title")}</h2>
          <div className="mt-1 flex flex-wrap gap-2">
            {q.data?.merchantSetup ? (
              <GroupStatus orgId={orgId} />
            ) : (
              <Badge cls={st.cls}>{t(st.k)}</Badge>
            )}
            <Badge cls={TONE.info}>
              {t(
                q.data?.access === "sandbox"
                  ? "cpay.environment"
                  : q.data?.merchantSetup
                    ? "cpay.productionSetup"
                    : "cpay.readOnly",
              )}
            </Badge>
          </div>
        </div>
      </header>
      {data.access !== "sandbox" && (
        <p role="note" className="rounded-lg bg-muted p-3 text-sm">
          {t(data.merchantSetup ? "cpay.setupNotice" : "cpay.isolation")}
        </p>
      )}
      <div
        role="tablist"
        aria-label={t("cpay.title")}
        className="flex flex-wrap gap-2 border-b border-border pb-2"
      >
        {TABS.map((x) => (
          <Button
            key={x}
            role="tab"
            aria-selected={current === x}
            size="sm"
            variant={current === x ? "default" : "outline"}
            className="shrink-0"
            onClick={() => go(x)}
          >
            {t(`cpay.${x}`)}
          </Button>
        ))}
      </div>
      {current === "overview" && data.merchantSetup && (
        <MerchantSummary orgId={orgId} schools={data.schools} start={() => go("settings")} />
      )}
      {current === "overview" && (!data.merchantSetup || g) && (
        <Overview data={data} onSetup={() => go("settings")} />
      )}
      {current === "settings" &&
        (data.access === "sandbox" ? (
          <Settings orgId={orgId} data={data} />
        ) : data.merchantSetup ? (
          <MerchantPanel orgId={orgId} schools={data.schools} />
        ) : (
          <ConnectionReview data={data} />
        ))}
      {current === "receivers" &&
        (data.access === "sandbox" || !data.merchantSetup ? (
          <Receivers key={orgId} orgId={orgId} gateway={g} sandbox={data.access === "sandbox"} />
        ) : (
          <Panel title={t("cpay.receivers")}>
            <p>
              روابط الإنتاج لكل مدرسة مستقلة عن الاختبار. تحقّق من جاهزية المستقبل قبل مشاركتها.
            </p>
            {!data.gateways.length && <p>احفظ بيانات التاجر أولًا لتوليد الرابطين.</p>}
            {data.gateways
              .filter((x) => x.config.environment === "production")
              .map((x) => (
                <section key={x.id} className="my-3 rounded-lg border p-3">
                  <strong>
                    {x.merchants[0]?.school_name} · Merchant ID {x.merchants[0]?.merchant_id}
                  </strong>
                  {(["callback", "webhook"] as const).map((route) => (
                    <label key={route} className="block">
                      {route}
                      <input
                        dir="ltr"
                        className="w-full"
                        readOnly
                        value={
                          CPAY_RECEIVER_ORIGIN + "/api/public/payments/" + route + "?cpay=" + x.id
                        }
                      />
                    </label>
                  ))}
                </section>
              ))}
          </Panel>
        ))}
      {current === "operations" && <Operations orgId={orgId} data={data} />}
      {current === "reconciliation" && <Reconciliation data={data} />}
      {current === "logs" && <Logs data={data} orgId={orgId} />}
    </div>
  );
}

function Overview({ data, onSetup }: { data: CpayWorkspaceData; onSetup: () => void }) {
  const t = useT(),
    g = data.gateways[0],
    c = data.counts;
  if (!g)
    return (
      <EmptyState
        title={t("cpay.notConfigured")}
        hint={t(data.access === "sandbox" ? "cpay.noGateway" : "cpay.readOnly")}
        action={
          <Button onClick={onSetup}>
            <Plus className="size-4" />
            {t(data.access === "sandbox" ? "cpay.start" : "cpay.reviewSetup")}
          </Button>
        }
      />
    );
  const check = (ok: boolean, label: string) => (
    <li
      key={label}
      className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-0"
    >
      <span className="min-w-0">{label}</span>
      <Badge cls={ok ? TONE.ok : TONE.warn}>
        {ok ? t("cpay.secretSaved") : t("cpay.secretMissing")}
      </Badge>
    </li>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(
          [
            ["cpay.total", c.total],
            ["cpay.paid", c.paid],
            ["cpay.pending", c.pending],
            ["cpay.failedPayments", c.failed],
            ["cpay.matched", c.matched],
          ] as const
        ).map(([k, n]) => (
          <div key={k} className="rounded-xl border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t(k)}</p>
            <p className="mt-1 text-2xl font-bold" dir="ltr">
              {n}
            </p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t("cpay.status")}>
          <dl className="space-y-1.5 text-sm">
            <Line label={t("cpay.lastTest")}>
              {g.last_test_at
                ? `${fmt(g.last_test_at)} — ${t(g.last_test_ok ? "cpay.verified" : "cpay.failed")}`
                : t("cpay.never")}
            </Line>
            <Line label={t("cpay.lastPayment")}>
              {latestPayment(data) ? fmt(latestPayment(data)!) : t("cpay.none")}
            </Line>
            <Line label={t("cpay.lastError")}>
              <span className={g.last_error ? "text-destructive" : ""}>
                {g.last_error ?? t("cpay.none")}
              </span>
            </Line>
          </dl>
          {data.access === "sandbox" && (
            <ul className="mt-3 text-sm">
              {check(!!g.credentials?.secretKey, t("cpay.secretKey"))}
              {check(!!g.credentials?.productKey, t("cpay.productKey"))}
              {check(!!g.credentials?.tokenKey, t("cpay.tokenKey"))}
            </ul>
          )}
        </Panel>
        <Panel title={t("cpay.merchants")}>
          <MerchantList
            merchants={data.merchantSetup ? data.gateways.flatMap((x) => x.merchants) : g.merchants}
          />
          <p className="mt-3 text-xs text-muted-foreground">{t("cpay.activationNote")}</p>
        </Panel>
      </div>
    </div>
  );
}

function MerchantList({
  merchants,
  onEdit,
}: {
  merchants: CpayMerchant[];
  onEdit?: (m: CpayMerchant) => void;
}) {
  const t = useT();
  if (!merchants.length) return <p className="text-sm text-muted-foreground">{t("cpay.none")}</p>;
  return (
    <ul className="divide-y divide-border text-sm">
      {merchants.map((m) => (
        <li
          key={m.school_id}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2"
        >
          <div className="min-w-0">
            <p className="truncate font-semibold">{m.school_name}</p>
            <p className="truncate text-xs text-muted-foreground" dir="ltr">
              MerchantId {m.merchant_id} · ProductId {m.product_id}
              {m.merchant_name ? ` · ${m.merchant_name}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge cls={m.active ? TONE.ok : TONE.muted}>
              {t(m.active ? "cpay.active" : "cpay.inactive")}
            </Badge>
            {onEdit && (
              <Button
                size="sm"
                variant="outline"
                aria-label={`${t("cpay.editMerchant")} — ${m.school_name}`}
                onClick={() => onEdit(m)}
              >
                <Pencil className="size-4" />
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

const EMPTY = {
  schoolId: "",
  merchantId: "",
  productId: "",
  merchantName: "",
  merchantEmail: "",
  merchantPhone: "",
};
const NO_SECRETS = { secretKey: "", productKey: "", tokenKey: "" };
function ConnectionReview({ data }: { data: CpayWorkspaceData }) {
  const t = useT();
  const merchants = data.gateways.flatMap((g) => g.merchants);
  return (
    <div className="space-y-4">
      <Panel title={t("cpay.keysInfo")}>
        <ul className="list-inside list-disc text-sm">
          {["secretKey", "productKey", "tokenKey"].map((k) => (
            <li key={k}>{t("cpay." + k)}</li>
          ))}
        </ul>
      </Panel>
      <Panel title={t("cpay.merchants")}>
        {!data.schools.length ? (
          <p>{t("cpay.none")}</p>
        ) : (
          data.schools.map((s) => {
            const links = merchants.filter((m) => m.school_id === s.id);
            return (
              <div key={s.id} className="border-b py-3 text-sm">
                <h4 className="font-bold">
                  {s.name}{" "}
                  {s.kind === "branch" && <Badge cls={TONE.info}>{t("cpay.branch")}</Badge>}
                </h4>
                {links.length ? (
                  <MerchantList merchants={links} />
                ) : (
                  <p>{t("cpay.notConfigured")}</p>
                )}
              </div>
            );
          })
        )}
      </Panel>
    </div>
  );
}
function Settings({ orgId, data }: { orgId: string; data: CpayWorkspaceData }) {
  const t = useT(),
    qc = useQueryClient(),
    g = data.gateways[0];
  const saveFn = useServerFn(saveCpayConfiguration),
    testFn = useServerFn(testCpayConnection);
  const [form, setForm] = useState(EMPTY);
  const [secrets, setSecrets] = useState(NO_SECRETS);
  const [busy, setBusy] = useState(false),
    [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const merchantId = Number(form.merchantId),
    productId = Number(form.productId);
  const valid =
    !!form.schoolId &&
    Number.isSafeInteger(merchantId) &&
    merchantId > 0 &&
    Number.isSafeInteger(productId) &&
    productId > 0;
  const save = async () => {
    setBusy(true);
    setResult(null);
    try {
      await saveFn({
        data: {
          orgId,
          gatewayId: g?.id ?? null,
          schoolId: form.schoolId,
          merchantId,
          productId,
          merchantName: form.merchantName,
          merchantEmail: form.merchantEmail,
          merchantPhone: form.merchantPhone,
          secrets,
        },
      });
      setSecrets(NO_SECRETS);
      setForm(EMPTY);
      toast.success(t("cpay.saved"));
      setResult({ ok: true, text: t("cpay.saved") });
      await qc.invalidateQueries({ queryKey: key(orgId) });
    } catch (e) {
      setResult({ ok: false, text: readable(e, t("cpay.saveFailed")) });
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    if (!g) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await testFn({ data: { orgId, gatewayId: g.id } });
      setResult(
        r.ok
          ? { ok: true, text: t("cpay.testPassed") }
          : { ok: false, text: `${t("cpay.testFailed")}: ${r.text}` },
      );
    } catch {
      setResult({ ok: false, text: t("cpay.testFailed") });
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: key(orgId) });
    }
  };
  const field = (
    k: keyof typeof EMPTY,
    label: string,
    props: {
      type?: string;
      ltr?: boolean;
      inputMode?: "numeric" | "email" | "tel";
    } = {},
  ) => (
    <div className="space-y-1">
      <Label htmlFor={`cpay-${k}`}>{label}</Label>
      <Input
        id={`cpay-${k}`}
        type={props.type ?? "text"}
        inputMode={props.inputMode}
        dir={props.ltr ? "ltr" : undefined}
        value={form[k]}
        onChange={(e) => set(k, e.target.value)}
      />
    </div>
  );
  const secretField = (k: keyof typeof NO_SECRETS) => (
    <div className="space-y-1">
      <Label htmlFor={`cpay-${k}`}>{t(`cpay.${k}`)}</Label>
      <Input
        id={`cpay-${k}`}
        type="password"
        autoComplete="new-password"
        dir="ltr"
        value={secrets[k]}
        onChange={(e) => setSecrets((s) => ({ ...s, [k]: e.target.value }))}
      />
      <p className="text-xs text-muted-foreground">
        {t(g?.credentials?.[k] ? "cpay.secretSaved" : "cpay.secretMissing")}
      </p>
    </div>
  );
  const canTest = !!g && cpayCredentialsReady(g) && g.merchants.length > 0;
  return (
    <div className="space-y-4">
      <Panel title={t("cpay.settings")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="cpay-env">{t("cpay.environmentLabel")}</Label>
            <select
              id="cpay-env"
              className={selectCls("w-full")}
              value="test"
              onChange={() => undefined}
            >
              <option value="test">{t("cpay.environment")}</option>
              <option value="production" disabled>
                {t("cpay.productionDisabled")}
              </option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cpay-school">{t("cpay.school")}</Label>
            <select
              id="cpay-school"
              className={selectCls("w-full")}
              value={form.schoolId}
              onChange={(e) => set("schoolId", e.target.value)}
            >
              <option value="">{t("cpay.chooseSchool")}</option>
              {data.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          {field("merchantId", t("cpay.merchantId"), {
            ltr: true,
            inputMode: "numeric",
          })}
          {field("productId", t("cpay.productId"), {
            ltr: true,
            inputMode: "numeric",
          })}
          {field("merchantName", t("cpay.merchantName"))}
          {field("merchantEmail", t("cpay.merchantEmail"), {
            type: "email",
            ltr: true,
            inputMode: "email",
          })}
          {field("merchantPhone", t("cpay.merchantPhone"), {
            type: "tel",
            ltr: true,
            inputMode: "tel",
          })}
        </div>
        <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
          {secretField("secretKey")}
          {secretField("productKey")}
          {secretField("tokenKey")}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{t("cpay.keepSecrets")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={busy || !valid} onClick={() => void save()}>
            <Save className="size-4" />
            {busy ? t("cpay.saving") : t("cpay.save")}
          </Button>
          <Button variant="outline" disabled={busy || !canTest} onClick={() => void test()}>
            <FlaskConical className="size-4" />
            {busy ? t("cpay.testing") : t("cpay.test")}
          </Button>
        </div>
        {!canTest && <p className="mt-2 text-xs text-muted-foreground">{t("cpay.testNeeds")}</p>}
        {result && (
          <p
            role="status"
            className={`mt-3 rounded-lg p-2 text-sm ${result.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}
          >
            {result.text}
          </p>
        )}
      </Panel>
      {g && (
        <Panel title={t("cpay.merchants")}>
          <MerchantList
            merchants={g.merchants}
            onEdit={(m) =>
              setForm({
                schoolId: m.school_id,
                merchantId: String(m.merchant_id),
                productId: String(m.product_id),
                merchantName: m.merchant_name ?? "",
                merchantEmail: m.merchant_email ?? "",
                merchantPhone: m.merchant_phone ?? "",
              })
            }
          />
          <p className="mt-3 text-xs text-muted-foreground">{t("cpay.activationNote")}</p>
        </Panel>
      )}
    </div>
  );
}

type Probe = { reachable: boolean; status: number | null };
function Receivers({
  orgId,
  gateway,
  sandbox,
}: {
  orgId: string;
  gateway: CpayGateway | undefined;
  sandbox: boolean;
}) {
  const t = useT(),
    fn = useServerFn(checkCpayReceivers);
  const [busy, setBusy] = useState(false);
  const [merchantKey, setMerchantKey] = useState("");
  const [res, setRes] = useState<{
    callback: Probe;
    webhook: Probe;
    checkedAt: string;
  } | null>(null);
  const merchants = gateway?.merchants ?? [];
  const merchant = merchants.find((m) => m.school_id === merchantKey) ?? merchants[0];
  const registrationComplete =
    sandbox && !!(merchant?.merchant_name && merchant.merchant_email && merchant.merchant_phone);
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("cpay.copied"));
    } catch {
      toast.error(t("cpay.copyFailed"));
    }
  };
  const copyRegistration = async () => {
    if (!merchant || !registrationComplete) {
      toast.error(t("cpay.registrationNeedsMerchant"));
      return;
    }
    await copy(
      [
        `Merchant Name: ${merchant.merchant_name}`,
        `Email Address: ${merchant.merchant_email}`,
        `Phone Number: ${merchant.merchant_phone}`,
        `Webhook URL: ${CPAY_WEBHOOK_URL}`,
        `Callback URL: ${CPAY_CALLBACK_URL}`,
      ].join("\n"),
    );
  };
  const run = async () => {
    if (!sandbox) return;
    setBusy(true);
    try {
      setRes(await fn({ data: { orgId } }));
    } catch {
      toast.error(t("cpay.unreachable"));
    } finally {
      setBusy(false);
    }
  };
  const row = (k: "callback" | "webhook", url: string) => {
    const r = res?.[k];
    return (
      <div key={k} className="space-y-2 rounded-lg border border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">{t(`cpay.${k}`)}</h4>
          <Badge cls={!r ? TONE.muted : r.reachable ? TONE.info : TONE.bad}>
            {!r ? t("cpay.notChecked") : r.reachable ? t("cpay.reachable") : t("cpay.unreachable")}
          </Badge>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <code
            dir="ltr"
            className="block overflow-x-auto whitespace-nowrap rounded-md bg-muted p-2 text-xs"
          >
            {url}
          </code>
          <Button
            size="sm"
            variant="outline"
            aria-label={`${t("cpay.copy")} — ${k}`}
            onClick={() => void copy(url)}
          >
            <Copy className="size-4" />
            {t("cpay.copy")}
          </Button>
        </div>
        {r?.reachable && (
          <p className="text-xs text-muted-foreground">
            {t("cpay.httpStatus")}: <span dir="ltr">{r.status}</span>
          </p>
        )}
      </div>
    );
  };
  return (
    <Panel
      title={t("cpay.receivers")}
      action={
        <Button size="sm" variant="outline" disabled={busy || !sandbox} onClick={() => void run()}>
          <RefreshCw className="size-4" />
          {busy ? t("cpay.checking") : t("cpay.checkReceivers")}
        </Button>
      }
    >
      <div className="space-y-3">
        {row("callback", CPAY_CALLBACK_URL)}
        {row("webhook", CPAY_WEBHOOK_URL)}
      </div>
      {sandbox ? (
        <div className="mt-4 rounded-lg border border-border bg-muted/20 p-3">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-1">
              <Label htmlFor="cpay-registration-merchant">
                {t("cpay.merchantForRegistration")}
              </Label>
              <select
                id="cpay-registration-merchant"
                className={selectCls("w-full")}
                value={merchant?.school_id ?? ""}
                onChange={(e) => setMerchantKey(e.target.value)}
              >
                {!merchants.length && <option value="">{t("cpay.none")}</option>}
                {merchants.map((m) => (
                  <option key={m.school_id} value={m.school_id}>
                    {m.school_name} — {m.merchant_name || m.merchant_id}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant="outline"
              disabled={!registrationComplete}
              onClick={() => void copyRegistration()}
            >
              <Copy className="size-4" />
              {t("cpay.copyRegistration")}
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {t(registrationComplete ? "cpay.registrationNote" : "cpay.registrationNeedsMerchant")}
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">{t("cpay.testLinksOnly")}</p>
      )}
      {res && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t("cpay.time")}: {fmt(res.checkedAt)}
        </p>
      )}
      {!gateway?.receiverBound && (
        <p className="mt-3 rounded-lg bg-warning/10 p-2 text-xs text-warning-foreground">
          {t("cpay.notPublished")}
        </p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">{t("cpay.receiverNote")}</p>
    </Panel>
  );
}

function StatusBadge({ o }: { o: CpayOperation }) {
  const t = useT(),
    s = cpayOperationState(o);
  const map = {
    matched: ["cpay.matched", TONE.ok],
    review: ["cpay.review", TONE.warn],
    pending: ["cpay.pending", TONE.warn],
    failed: ["cpay.failedPayments", TONE.bad],
    cancelled: ["cpay.failedPayments", TONE.bad],
    approved: ["cpay.approved", TONE.info],
    rejected: ["cpay.rejected", TONE.bad],
    refunded: ["cpay.refunded", TONE.info],
    partially_refunded: ["cpay.partiallyRefunded", TONE.info],
    not_paid: ["cpay.notPaid", TONE.muted],
  } as const;
  const [k, cls] = map[s];
  return <Badge cls={cls}>{t(k)}</Badge>;
}

function Operations({ orgId, data }: { orgId: string; data: CpayWorkspaceData }) {
  const t = useT(),
    qc = useQueryClient(),
    fn = useServerFn(inquireCpayPayment);
  const [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState("");
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.operations.filter(
      (o) =>
        (!status ||
          (status === "failed"
            ? o.status === "failed" || o.status === "cancelled" || o.provider_status === "rejected"
            : status === "paid"
              ? o.status === "paid" &&
                o.provider_status !== "refunded" &&
                o.provider_status !== "partially_refunded"
              : ["approved", "refunded", "partially_refunded", "not_paid"].includes(status)
                ? cpayOperationState(o) === status
                : o.status === status)) &&
        (!needle ||
          [o.student_name, o.student_number, o.invoice_no, o.order_id, o.transaction_id].some((v) =>
            String(v ?? "")
              .toLowerCase()
              .includes(needle),
          )),
    );
  }, [data.operations, q, status]);
  const inquire = async (id: string) => {
    setBusy(id);
    try {
      const r = await fn({ data: { orgId, requestId: id } });
      if (r.ok) toast.success(t("cpay.inquiryDone"));
      else toast.error(r.text);
    } catch {
      toast.error(t("cpay.inquiryFailed"));
    } finally {
      setBusy("");
      void qc.invalidateQueries({ queryKey: key(orgId) });
    }
  };
  return (
    <Panel title={t("cpay.operations")}>
      <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground" />
          <Input
            aria-label={t("cpay.search")}
            placeholder={t("cpay.search")}
            className="ps-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          aria-label={t("cpay.paymentStatus")}
          className={selectCls("w-full")}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{t("cpay.allStatuses")}</option>
          <option value="paid">{t("cpay.paid")}</option>
          <option value="pending">{t("cpay.pending")}</option>
          <option value="approved">{t("cpay.approved")}</option>
          <option value="failed">{t("cpay.failedPayments")}</option>
          <option value="refunded">{t("cpay.refunded")}</option>
          <option value="partially_refunded">{t("cpay.partiallyRefunded")}</option>
          <option value="not_paid">{t("cpay.notPaid")}</option>
        </select>
      </div>
      {!rows.length ? (
        <EmptyState
          title={t(data.merchantSetup ? "cpay.noLiveOperations" : "cpay.noOperations")}
          hint={t("cpay.linksNote")}
        />
      ) : (
        <Grid
          head={[
            t("cpay.student"),
            t("cpay.schoolColumn"),
            t("cpay.invoice"),
            t("cpay.order"),
            t("cpay.amount"),
            t("cpay.paymentStatus"),
            t("cpay.time"),
            t("cpay.paymentLink"),
          ]}
        >
          {rows.map((o) => (
            <tr key={o.id}>
              <Td>
                <p className="font-medium">{o.student_name}</p>
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {o.student_number ?? "—"}
                </p>
              </Td>
              <Td>
                {o.school_name}
                {o.merchant_id && (
                  <span className="block text-xs text-muted-foreground" dir="ltr">
                    Merchant ID · {o.merchant_id}
                  </span>
                )}
              </Td>
              <Td ltr>{o.invoice_no ?? "—"}</Td>
              <Td ltr>{o.order_id ?? o.transaction_id ?? "—"}</Td>
              <Td>
                <span dir="ltr">{money(o.amount)}</span> {t("cpay.currency")}
              </Td>
              <Td>
                <StatusBadge o={o} />
              </Td>
              <Td>{fmt(o.created_at)}</Td>
              <Td>
                <div className="flex flex-wrap gap-2">
                  {data.access === "sandbox" && o.checkout_url && o.status === "pending" && (
                    <Button asChild size="sm" variant="outline">
                      <a href={o.checkout_url} target="_blank" rel="noreferrer noopener">
                        <ExternalLink className="size-4" />
                        {t("cpay.open")}
                      </a>
                    </Button>
                  )}
                  {(data.access === "sandbox" ||
                    (data.merchantSetup &&
                      data.gateways.some(
                        (g) =>
                          g.config.environment === "production" &&
                          g.id === o.gateway_id &&
                          g.last_payment_test_at,
                      ))) &&
                    o.status === "pending" &&
                    o.transaction_id && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!!busy}
                        onClick={() => {
                          if (
                            data.access === "sandbox" ||
                            window.confirm(t("cpay.confirmLiveInquiry"))
                          )
                            void inquire(o.id);
                        }}
                      >
                        {busy === o.id ? t("cpay.inquiring") : t("cpay.inquire")}
                      </Button>
                    )}
                </div>
              </Td>
            </tr>
          ))}
        </Grid>
      )}
    </Panel>
  );
}

function Reconciliation({ data }: { data: CpayWorkspaceData }) {
  const t = useT(),
    paid = data.operations.filter(
      (o) =>
        o.status === "paid" ||
        o.provider_status === "refunded" ||
        o.provider_status === "partially_refunded",
    );
  return (
    <Panel title={t("cpay.reconciliation")}>
      {!paid.length ? (
        <EmptyState title={t("cpay.noPaid")} hint={t("cpay.receiverNote")} />
      ) : (
        <>
          <Grid
            head={[
              t("cpay.student"),
              t("cpay.studentNumber"),
              t("cpay.schoolColumn"),
              t("cpay.feeKind"),
              t("cpay.invoice"),
              t("cpay.amount"),
              t("cpay.paymentStatus"),
              t("cpay.collection"),
            ]}
          >
            {paid.map((o) => (
              <tr key={o.id}>
                <Td>{o.student_name}</Td>
                <Td ltr>{o.student_number ?? "—"}</Td>
                <Td>
                  {o.school_name}
                  {o.merchant_id && (
                    <span className="block text-xs text-muted-foreground" dir="ltr">
                      Merchant ID · {o.merchant_id}
                    </span>
                  )}
                </Td>
                <Td>{o.fee_kind}</Td>
                <Td ltr>{o.invoice_no ?? "—"}</Td>
                <Td>
                  <span dir="ltr">{money(o.amount)}</span> {t("cpay.currency")}
                </Td>
                <Td>
                  <StatusBadge o={o} />
                </Td>
                <Td>
                  <Badge cls={o.collection_id ? TONE.ok : TONE.warn}>
                    {t(o.collection_id ? "cpay.recorded" : "cpay.notRecorded")}
                  </Badge>
                </Td>
              </tr>
            ))}
          </Grid>
          <p className="mt-3 text-xs text-muted-foreground">{t("cpay.receiverNote")}</p>
        </>
      )}
    </Panel>
  );
}

function Logs({ data, orgId }: { data: CpayWorkspaceData; orgId: string }) {
  const invoke = useServerFn(cpayMerchantAdmin);
  const q = useQuery({
    queryKey: ["cpay-merchant", orgId],
    queryFn: () => invoke({ data: { orgId, action: "list" } }),
    enabled: !!data.merchantSetup,
    retry: false,
    gcTime: 0,
  });
  const events = [
    ...data.events,
    ...(q.data?.audit ?? []).map((e) => ({ ...e, gateway_id: null, actor: e.actor ?? "—" })),
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const school = (id: string | null) =>
    id
      ? (data.gateways.find((g) => g.id === id)?.merchants[0]?.school_name ?? "—")
      : en
        ? "Group"
        : "المجموعة";
  const t = useT(),
    en = useLang() === "en",
    g = data.gateways[0];
  return (
    <div className="space-y-4">
      <Panel title={t("cpay.notifications")}>
        {!data.notifications.length ? (
          <p className="text-sm text-muted-foreground">{t("cpay.noNotifications")}</p>
        ) : (
          <Grid head={[t("cpay.time"), t("cpay.schoolColumn"), t("cpay.guid"), t("cpay.result")]}>
            {data.notifications.map((n) => (
              <tr key={n.gateway_id + ":" + n.guid}>
                <Td>{fmt(n.created_at)}</Td>
                <Td>{school(n.gateway_id)}</Td>
                <Td ltr>
                  <span className="font-mono text-xs">{n.guid}</span>
                </Td>
                <Td>
                  {n.status === "paid"
                    ? t("cpay.paid")
                    : (EVENTS["cpay_inquiry_" + n.status]?.[en ? 1 : 0] ?? n.status ?? "—")}
                  {n.duplicate ? ` — ${t("cpay.duplicate")}` : ""}
                </Td>
              </tr>
            ))}
          </Grid>
        )}
      </Panel>
      <Panel title={t("cpay.audit")}>
        {q.isError && data.merchantSetup && (
          <p role="alert">{en ? "Group audit unavailable" : "تعذّرت قراءة سجل اتصال المجموعة"}</p>
        )}
        {!events.length ? (
          <p className="text-sm text-muted-foreground">{t("cpay.noEvents")}</p>
        ) : (
          <Grid head={[t("cpay.time"), t("cpay.schoolColumn"), t("cpay.event"), t("cpay.actor")]}>
            {events.map((e) => (
              <tr key={e.id}>
                <Td>{fmt(e.created_at)}</Td>
                <Td>{school(e.gateway_id)}</Td>
                <Td>{EVENTS[e.event]?.[en ? 1 : 0] ?? e.event}</Td>
                <Td>{e.actor}</Td>
              </tr>
            ))}
          </Grid>
        )}
      </Panel>
      <Panel title={t("cpay.permissions")}>
        <p className="text-sm">{t("cpay.ownerOnly")}</p>
        <p className="mt-2 text-xs text-muted-foreground">{t("cpay.noSecrets")}</p>
        {g?.last_error && (
          <p className="mt-3 rounded-lg bg-destructive/10 p-2 text-sm text-destructive">
            {t("cpay.latestError")}: {g.last_error}
          </p>
        )}
      </Panel>
    </div>
  );
}
