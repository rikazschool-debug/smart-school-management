import type {
  BankConnectionView,
  BankReference,
  BankAccountReference,
  ConnectionWorkspace,
  ConnectionIp,
  ConnectionSecretState,
} from "@/lib/banking/connection-view";
// Bank connection settings (phase 8.5): bank-neutral methods, secrets in the secret store, certificates, IP lists,
// notification address and a test that runs through the bank's adapter. The server decides completeness and status.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  KeyRound,
  PlugZap,
  Power,
  ShieldAlert,
  Copy,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { db } from "@/components/crud-page";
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
import { ask, askText } from "@/components/confirm";
import {
  bankConnectionSecretSave,
  bankConnectionTest,
  bankNotifyKeyGenerate,
  bankNotificationAddress,
} from "@/lib/banking/connections.functions";
import {
  bankPreset,
  existingSnbDraft,
  snbProfileDraft,
  snbProfileSchema,
} from "@/lib/banking/snb-profile";
import { SnbSettings } from "./snb-settings";
import { Certificates } from "./certificates";
import {
  AUTH_BY_KIND,
  AUTH_METHODS,
  CONN_STATUS,
  KINDS,
  PEM_SECRETS,
  SECRET_LABELS,
  SETUP_STATUS,
  TEST_CODES,
  bankError,
  fmtDate,
  requirementLabel,
} from "./labels";
import { SyncPanel } from "./sync-panel";

const KEY = "banking";
const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as T;
};
const notifyUrl = (token: string) =>
  `${typeof window === "undefined" ? "" : window.location.origin}/api/public/bank/notify/${token}`;
async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success("تم النسخ");
  } catch {
    toast.error("تعذر النسخ؛ حدد النص وانسخه يدويًا");
  }
}

export function Connections({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [KEY, "conn", orgId],
    queryFn: () => rpc<ConnectionWorkspace>("bank_connections_list", { _org: orgId }),
  });
  const [edit, setEdit] = useState<Partial<BankConnectionView> | null>(null);
  const [secrets, setSecrets] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: [KEY] });
  const halt = useMutation({
    mutationFn: (on: boolean) => rpc("bank_platform_halt", { _on: on }),
    onSuccess: refresh,
    onError: (e) => toast.error(bankError(e)),
  });
  const data = q.data;
  const list: BankConnectionView[] = data?.connections ?? [];
  return (
    <Section
      title="إعدادات الاتصال البنكي"
      desc="إعدادات عامة لأي بنك. الأسرار والشهادات تُحفظ في مخزن الأسرار ولا تُعرض قيمها. التفعيل يتطلب نجاح اختبار الإعدادات الحالية ومحوّل البنك الرسمي."
      action={
        <Button
          onClick={() =>
            setEdit({
              environment: data?.production_configuration_allowed ? "production" : "test",
            })
          }
        >
          <Plus className="size-4" />
          إضافة اتصال
        </Button>
      }
    >
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={bankError(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className="space-y-4">
          {data?.halted && (
            <div
              className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm"
              data-testid="bank-halted"
            >
              <ShieldAlert className="size-4 text-destructive" />
              الاتصالات البنكية موقوفة طارئًا على مستوى المنصة: لا اختبار ولا استقبال إشعارات ولا
              تفعيل.
            </div>
          )}
          {data?.can_halt && (
            <div className="flex justify-end">
              <Button
                size="sm"
                variant={data.halted ? "outline" : "destructive"}
                onClick={async () => {
                  if (
                    await ask(
                      data.halted
                        ? "استئناف الاتصالات البنكية لكل المجموعات؟"
                        : "إيقاف كل الاتصالات البنكية طارئًا لكل المجموعات؟",
                      { destructive: !data.halted },
                    )
                  )
                    halt.mutate(!data.halted);
                }}
              >
                <ShieldAlert className="size-4" />
                {data.halted ? "استئناف كل الاتصالات" : "إيقاف طارئ للمنصة"}
              </Button>
            </div>
          )}
          {(["test", "production"] as const).map((env) => {
            const items = list.filter((c) => c.environment === env);
            return (
              <div key={env} className="space-y-2">
                <h3 className="font-semibold">
                  {env === "test" ? "بيئة الاختبار" : "بيئة الإنتاج"}
                </h3>
                {env === "production" && !data?.production_configuration_allowed && (
                  <p className="text-xs text-muted-foreground">
                    اتصالات الإنتاج تُنشأ وتُختبر على خادم الإنتاج (VPS) فقط، ولا يمكن إنشاؤها من
                    بيئة الاختبار.
                  </p>
                )}
                {!items.length ? (
                  env === "test" ? (
                    <EmptyState
                      title="لا توجد إعدادات اتصال"
                      hint="أضف اتصالًا لكل بنك؛ القيم تُؤخذ من وثائق البنك الرسمية."
                    />
                  ) : null
                ) : (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {items.map((c) => (
                      <ConnectionCard
                        key={c.id}
                        c={c}
                        orgId={orgId}
                        onEdit={() => setEdit(c)}
                        onSecrets={() => setSecrets(c.id)}
                        refresh={refresh}
                        halted={!!data?.halted}
                        productionTransportAllowed={!!data?.production_allowed}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {data?.production_configuration_allowed && !data?.production_allowed && (
        <p className="text-sm text-muted-foreground" data-testid="production-config-only">
          إعدادات الإنتاج والأسرار والشهادات متاحة؛ الاتصال الحقيقي والاستقبال والمزامنة ينتظران
          اعتماد تشغيل مستقل.
        </p>
      )}
      {edit && (
        <ConnectionDialog
          orgId={orgId}
          conn={edit}
          productionAllowed={!!data?.production_configuration_allowed}
          onClose={() => setEdit(null)}
        />
      )}
      {secrets && list.find((c) => c.id === secrets) && (
        <SecretsDialog
          orgId={orgId}
          conn={list.find((c) => c.id === secrets)!}
          onClose={() => setSecrets(null)}
          refresh={refresh}
        />
      )}
    </Section>
  );
}

function ConnectionCard({
  c,
  orgId,
  onEdit,
  onSecrets,
  refresh,
  halted,
  productionTransportAllowed,
}: {
  c: BankConnectionView;
  orgId: string;
  onEdit: () => void;
  onSecrets: () => void;
  refresh: () => void;
  halted: boolean;
  productionTransportAllowed: boolean;
}) {
  const test = useServerFn(bankConnectionTest);
  const [scenario, setScenario] = useState("ok");
  const [busy, setBusy] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const enable = useMutation({
    mutationFn: (on: boolean) => rpc("bank_connection_set_enabled", { _conn: c.id, _on: on }),
    onSuccess: refresh,
    onError: (e) => toast.error(bankError(e)),
  });
  const suspend = useMutation({
    mutationFn: (p: { on: boolean; reason?: string }) =>
      rpc("bank_connection_suspend", {
        _conn: c.id,
        _on: p.on,
        _reason: p.reason ?? null,
      }),
    onSuccess: refresh,
    onError: (e) => toast.error(bankError(e)),
  });
  const set = new Set((c.secrets as ConnectionSecretState[]).map((s) => s.kind));
  const missing: string[] = c.missing ?? [];
  const inbound = (c.ips as ConnectionIp[]).filter((i) => i.direction === "inbound").length;
  const outbound = (c.ips as ConnectionIp[]).length - inbound;
  async function runTest() {
    setBusy(true);
    try {
      const r = await test({
        data: {
          connection_id: c.id,
          ...(c.bank_code === "MOCK" ? { scenario: scenario as "ok" } : {}),
        },
      });
      (r.ok ? toast.success : toast.error)(TEST_CODES[r.code] ?? r.code);
      refresh();
    } catch (e) {
      toast.error(bankError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 rounded-xl border bg-card p-4" data-testid="bank-connection">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{c.name}</div>
          <div className="text-xs text-muted-foreground">
            {c.bank_name} — {KINDS[c.kind] ?? c.kind} —{" "}
            {AUTH_METHODS[c.auth_method] ?? c.auth_method}
          </div>
        </div>
        <Badge variant={c.status === "active" || c.status === "verified" ? "default" : "outline"}>
          {CONN_STATUS[c.status] ?? c.status}
        </Badge>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {c.kind === "sftp" ? (
          <>
            <dt className="text-muted-foreground">خادم SFTP</dt>
            <dd dir="ltr" className="truncate text-start">
              {c.sftp_host ? `${c.sftp_host}:${c.sftp_port ?? 22}` : "—"}
            </dd>
          </>
        ) : (
          <>
            <dt className="text-muted-foreground">عنوان API</dt>
            <dd dir="ltr" className="truncate text-start">
              {c.api_url ?? "—"}
            </dd>
          </>
        )}
        {c.auth_method === "oauth2_client_credentials" && (
          <>
            <dt className="text-muted-foreground">عنوان الرمز</dt>
            <dd dir="ltr" className="truncate text-start">
              {c.token_url ?? "—"}
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">الأسرار المطلوبة</dt>
        <dd>
          {(c.required as string[])
            .filter((r) => r.startsWith("secret:"))
            .map((r) => `${set.has(r.slice(7)) ? "✓" : "✗"} ${requirementLabel(r)}`)
            .join("، ") || "لا يوجد"}
        </dd>
        <dt className="text-muted-foreground">الشهادة الرقمية</dt>
        <dd>
          {c.mtls_required
            ? c.cert_expires_at
              ? `تنتهي ${c.cert_expires_at}`
              : "مطلوبة — غير مرفوعة"
            : "غير مطلوبة"}
        </dd>
        <dt className="text-muted-foreground">عناوين IP</dt>
        <dd>
          صادر {outbound} — وارد {inbound} — {SETUP_STATUS[c.ip_allowlist_status]}
        </dd>
        <dt className="text-muted-foreground">الإشعارات</dt>
        <dd>{c.notify_enabled ? `مفعّلة — ${c.deliveries} إشعار متحقق` : "غير مفعّلة"}</dd>
        <dt className="text-muted-foreground">إصدار الإعدادات</dt>
        <dd>
          {c.config_revision}
          {c.tested_revision ? ` (اختُبر الإصدار ${c.tested_revision})` : ""}
        </dd>
        <dt className="text-muted-foreground">آخر اختبار</dt>
        <dd>
          {c.last_test_at
            ? `${fmtDate(c.last_test_at)} — ${TEST_CODES[c.last_test_code ?? ""] ?? c.last_test_code}`
            : "لم يُختبر"}
        </dd>
        {c.suspended_at && (
          <>
            <dt className="text-muted-foreground">سبب الإيقاف</dt>
            <dd>{c.suspended_reason}</dd>
          </>
        )}
      </dl>
      {missing.length > 0 && (
        <p className="text-xs text-destructive" data-testid="bank-connection-missing">
          ناقص: {missing.map(requirementLabel).join("، ")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Pencil className="size-4" />
          تعديل
        </Button>
        <Button size="sm" variant="outline" onClick={onSecrets}>
          <KeyRound className="size-4" />
          الأسرار والشهادات
        </Button>
        <Button size="sm" variant="outline" onClick={() => setSyncOpen(true)}>
          <RefreshCw className="size-4" />
          المزامنة والمراقبة
        </Button>
        {c.bank_code === "MOCK" && (
          <select
            aria-label="سيناريو المحاكاة"
            className={selectCls()}
            value={scenario}
            onChange={(e) => setScenario(e.target.value)}
          >
            <option value="ok">محاكاة: نجاح</option>
            <option value="auth_failed">محاكاة: فشل المصادقة</option>
            <option value="unavailable">محاكاة: البنك غير متاح</option>
            <option value="certificate_rejected">محاكاة: رفض الشهادة</option>
          </select>
        )}
        <Button
          size="sm"
          disabled={
            busy ||
            halted ||
            !!c.suspended_at ||
            missing.length > 0 ||
            (c.environment === "production" && !productionTransportAllowed)
          }
          title={missing.length ? "أكمل الإعدادات أولًا" : undefined}
          onClick={() => void runTest()}
        >
          <PlugZap className="size-4" />
          اختبار الاتصال
        </Button>
        {(c.status === "verified" || c.status === "active") && (
          <Button
            size="sm"
            variant="outline"
            disabled={
              enable.isPending ||
              (!c.enabled && c.environment === "production" && !productionTransportAllowed)
            }
            onClick={async () => {
              if (await ask(c.enabled ? "إيقاف هذا الاتصال؟" : "تفعيل هذا الاتصال؟"))
                enable.mutate(!c.enabled);
            }}
          >
            <Power className="size-4" />
            {c.enabled ? "إيقاف" : "تفعيل"}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            if (c.suspended_at) {
              if (await ask("استئناف هذا الاتصال؟ سيبقى غير مفعّل حتى تفعّله."))
                suspend.mutate({ on: false });
            } else {
              const reason = await askText("سبب الإيقاف الطارئ (مثال: اشتباه تسرب مفتاح)", {
                required: true,
              });
              if (reason) suspend.mutate({ on: true, reason });
            }
          }}
        >
          <ShieldAlert className="size-4" />
          {c.suspended_at ? "استئناف" : "إيقاف طارئ"}
        </Button>
      </div>
      {syncOpen && (
        <SyncPanel conn={c} orgId={orgId} halted={halted} onClose={() => setSyncOpen(false)} />
      )}
    </div>
  );
}

const linesToIps = (text: string, direction: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [cidr, ...rest] = l.split(/\s+/);
      return { direction, cidr, label: rest.join(" ") };
    });
const ipsToLines = (ips: ConnectionIp[], direction: string) =>
  ips
    .filter((i) => i.direction === direction)
    .map((i) => `${i.cidr}${i.label ? ` ${i.label}` : ""}`)
    .join("\n");

function ConnectionDialog({
  orgId,
  conn,
  productionAllowed,
  onClose,
}: {
  orgId: string;
  conn: Partial<BankConnectionView>;
  productionAllowed: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const banks =
    useQuery({
      queryKey: [KEY, "banks", orgId],
      queryFn: () => rpc<BankReference[]>("bank_banks_list", { _org: orgId }),
    }).data ?? [];
  const accs =
    useQuery({
      queryKey: [KEY, "accounts", orgId, {}],
      queryFn: () => rpc<BankAccountReference[]>("bank_admin_accounts", { _org: orgId, _f: {} }),
    }).data ?? [];
  const [v, setV] = useState({
    id: conn.id,
    bank_id: conn.bank_id ?? "",
    name: conn.name ?? "",
    kind: conn.kind ?? "api",
    environment: conn.environment ?? "test",
    auth_method: conn.auth_method ?? "oauth2_client_credentials",
    mtls_required: !!conn.mtls_required,
    api_url: conn.api_url ?? "",
    token_url: conn.token_url ?? "",
    scopes: conn.scopes ?? "",
    sftp_host: conn.sftp_host ?? "",
    sftp_port: conn.sftp_port ?? "",
    sftp_path: conn.sftp_path ?? "",
    notify_enabled: !!conn.notify_enabled,
    mtls_status: conn.mtls_status ?? "awaiting_bank",
    ip_allowlist_status: conn.ip_allowlist_status ?? "awaiting_bank",
    accounts: conn.accounts ?? [],
    protocol_config: conn.protocol_config ?? {},
    ...existingSnbDraft(conn),
  });
  const [outIps, setOutIps] = useState(ipsToLines(conn.ips ?? [], "outbound"));
  const [inIps, setInIps] = useState(ipsToLines(conn.ips ?? [], "inbound"));
  const bank = banks.find((b) => b.id === v.bank_id);
  const kinds = bank?.code === "MOCK" ? ["api", "sftp", "file", "mock"] : ["api", "sftp", "file"];
  const isApi = v.kind === "api" || v.kind === "mock";
  const snb = v.auth_method === "snb_rsa_mtls";
  const https = (u: string) => !u || /^https:\/\/[^\s]+$/.test(u);
  const err = !v.bank_id
    ? "اختر البنك"
    : v.name.trim().length < 2
      ? "اسم الاتصال مطلوب"
      : !https(v.api_url) || !https(v.token_url)
        ? "العناوين يجب أن تبدأ بـ https://"
        : v.kind === "sftp" &&
            v.sftp_port !== "" &&
            !(Number(v.sftp_port) >= 1 && Number(v.sftp_port) <= 65535)
          ? "منفذ SFTP غير صالح"
          : snb && !snbProfileSchema.safeParse(v.protocol_config).success
            ? "راجع قيم إعداد الأهلي وتواريخ اختبار القراءة"
            : null;
  const save = useMutation({
    mutationFn: () =>
      rpc("bank_connection_save", {
        _org: orgId,
        _p: {
          ...v,
          ...(isApi
            ? { sftp_host: "", sftp_port: "", sftp_path: "" }
            : { api_url: "", token_url: "", scopes: "" }),
          ips: [...linesToIps(outIps, "outbound"), ...linesToIps(inIps, "inbound")],
        },
      }),
    onSuccess: () => {
      toast.success("تم حفظ إعدادات الاتصال");
      void qc.invalidateQueries({ queryKey: [KEY] });
      onClose();
    },
    onError: (e) => toast.error(bankError(e)),
  });
  const setKind = (kind: string) =>
    setV({
      ...v,
      kind,
      auth_method: (AUTH_BY_KIND[kind] ?? ["file_only"]).includes(v.auth_method)
        ? v.auth_method
        : ((AUTH_BY_KIND[kind] ?? ["file_only"])[0] ?? "file_only"),
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{v.id ? "تعديل إعدادات اتصال" : "إضافة إعدادات اتصال"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="cn-bank">البنك</Label>
            <select
              id="cn-bank"
              className={selectCls("w-full")}
              disabled={!!v.id}
              value={v.bank_id}
              onChange={(e) => {
                const preset = bankPreset(banks.find((b) => b.id === e.target.value)?.code ?? "");
                setV({
                  ...v,
                  bank_id: e.target.value,
                  accounts: [],
                  ...(preset ?? {
                    auth_method: "oauth2_client_credentials",
                    mtls_required: false,
                  }),
                  protocol_config: preset ? snbProfileDraft(v.environment) : {},
                });
              }}
            >
              <option value="">اختر البنك</option>
              {banks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name_ar}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cn-name">اسم الاتصال</Label>
            <Input
              id="cn-name"
              value={v.name}
              onChange={(e) => setV({ ...v, name: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cn-env">البيئة</Label>
            <select
              id="cn-env"
              className={selectCls("w-full")}
              disabled={!!v.id}
              value={v.environment}
              onChange={(e) =>
                setV({
                  ...v,
                  environment: e.target.value === "production" ? "production" : "test",
                  ...(snb
                    ? {
                        protocol_config: {
                          ...v.protocol_config,
                          transport:
                            e.target.value === "production" ? "bank-production" : "bank-uat",
                        },
                      }
                    : {}),
                })
              }
            >
              <option value="test" disabled={productionAllowed}>
                بيئة اختبار
              </option>
              <option value="production" disabled={!productionAllowed}>
                إنتاج{productionAllowed ? "" : " (على خادم الإنتاج فقط)"}
              </option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cn-kind">نوع الاتصال</Label>
            <select
              id="cn-kind"
              className={selectCls("w-full")}
              value={v.kind}
              disabled={snb}
              onChange={(e) => setKind(e.target.value)}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {KINDS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cn-auth">طريقة المصادقة</Label>
            <select
              id="cn-auth"
              className={selectCls("w-full")}
              value={v.auth_method}
              disabled={snb}
              onChange={(e) => setV({ ...v, auth_method: e.target.value })}
            >
              {(snb ? ["snb_rsa_mtls"] : (AUTH_BY_KIND[v.kind] ?? ["file_only"])).map((k) => (
                <option key={k} value={k}>
                  {AUTH_METHODS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border p-2">
            <Label htmlFor="cn-mtls-req">يتطلب شهادة رقمية (mTLS)</Label>
            <Switch
              id="cn-mtls-req"
              checked={v.mtls_required}
              disabled={snb}
              onCheckedChange={(x) =>
                setV({
                  ...v,
                  mtls_required: x,
                  mtls_status: x
                    ? v.mtls_status === "not_required"
                      ? "awaiting_bank"
                      : v.mtls_status
                    : "not_required",
                })
              }
            />
          </div>
          {isApi && (
            <>
              <div className="space-y-1">
                <Label htmlFor="cn-api">عنوان API</Label>
                <Input
                  id="cn-api"
                  dir="ltr"
                  value={v.api_url}
                  onChange={(e) => setV({ ...v, api_url: e.target.value })}
                  placeholder="من وثائق البنك الرسمية"
                />
              </div>
              {v.auth_method === "oauth2_client_credentials" && (
                <div className="space-y-1">
                  <Label htmlFor="cn-token">عنوان إصدار الرمز (Token URL)</Label>
                  <Input
                    id="cn-token"
                    dir="ltr"
                    value={v.token_url}
                    onChange={(e) => setV({ ...v, token_url: e.target.value })}
                  />
                </div>
              )}
              {v.auth_method === "oauth2_client_credentials" && (
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="cn-scopes">النطاقات (Scopes)</Label>
                  <Input
                    id="cn-scopes"
                    dir="ltr"
                    value={v.scopes}
                    onChange={(e) => setV({ ...v, scopes: e.target.value })}
                    placeholder="كما يحددها البنك، مفصولة بمسافات"
                  />
                </div>
              )}
            </>
          )}
          {snb && (
            <>
              {Object.keys(existingSnbDraft(conn)).length > 0 && (
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  جُهّزت مسودة الاتصال القديم بحقول الأهلي الموثقة. لا تتغير الإعدادات المحفوظة أو
                  الأسرار قبل الضغط على حفظ.
                </p>
              )}
              <SnbSettings
                environment={v.environment}
                value={v.protocol_config}
                onChange={(protocol_config) => setV({ ...v, protocol_config })}
              />
            </>
          )}
          {v.kind === "sftp" && (
            <>
              <div className="space-y-1">
                <Label htmlFor="cn-sftp-host">خادم SFTP</Label>
                <Input
                  id="cn-sftp-host"
                  dir="ltr"
                  value={v.sftp_host}
                  onChange={(e) => setV({ ...v, sftp_host: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cn-sftp-port">المنفذ</Label>
                <Input
                  id="cn-sftp-port"
                  dir="ltr"
                  inputMode="numeric"
                  value={v.sftp_port}
                  onChange={(e) => setV({ ...v, sftp_port: e.target.value })}
                  placeholder="22"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cn-sftp-path">مسار الملفات</Label>
                <Input
                  id="cn-sftp-path"
                  dir="ltr"
                  value={v.sftp_path}
                  onChange={(e) => setV({ ...v, sftp_path: e.target.value })}
                />
              </div>
            </>
          )}
          <div className="flex items-center justify-between gap-2 rounded-lg border p-2 sm:col-span-2">
            <Label htmlFor="cn-notify-on">استقبال الإشعارات البنكية الفورية</Label>
            <Switch
              id="cn-notify-on"
              checked={v.notify_enabled}
              onCheckedChange={(x) => setV({ ...v, notify_enabled: x })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cn-mtls">حالة الشهادة لدى البنك</Label>
            <select
              id="cn-mtls"
              className={selectCls("w-full")}
              value={v.mtls_status}
              disabled={!v.mtls_required}
              onChange={(e) => setV({ ...v, mtls_status: e.target.value })}
            >
              {(v.mtls_required ? ["awaiting_bank", "configured"] : ["not_required"]).map((k) => (
                <option key={k} value={k}>
                  {SETUP_STATUS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cn-ip">حالة قائمة IP لدى البنك</Label>
            <select
              id="cn-ip"
              className={selectCls("w-full")}
              value={v.ip_allowlist_status}
              onChange={(e) => setV({ ...v, ip_allowlist_status: e.target.value })}
            >
              {["awaiting_bank", "requested", "approved", "not_required"].map((k) => (
                <option key={k} value={k}>
                  {SETUP_STATUS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cn-ip-out">عناوين الخادم الصادرة (تُعطى للبنك)</Label>
            <Textarea
              id="cn-ip-out"
              dir="ltr"
              rows={3}
              value={outIps}
              onChange={(e) => setOutIps(e.target.value)}
              placeholder="203.0.113.10/32 VPS"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cn-ip-in">عناوين البنك المسموح لها بالإشعارات</Label>
            <Textarea
              id="cn-ip-in"
              dir="ltr"
              rows={3}
              value={inIps}
              onChange={(e) => setInIps(e.target.value)}
              placeholder={snb ? "عناوين البنك الأساسية والاحتياطية — مطلوبة" : "حسب البنك"}
            />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            عنوان واحد في كل سطر بصيغة CIDR مع وصف اختياري. العناوين الخاصة والنطاقات الواسعة
            مرفوضة.
          </p>
          <div className="space-y-1 sm:col-span-2">
            <Label>الحسابات المرتبطة</Label>
            <div className="grid gap-1 sm:grid-cols-2">
              {accs
                .filter((a) => a.bank_id === v.bank_id)
                .map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={v.accounts.includes(a.id)}
                      onChange={(e) =>
                        setV({
                          ...v,
                          accounts: e.target.checked
                            ? [...v.accounts, a.id]
                            : v.accounts.filter((x: string) => x !== a.id),
                        })
                      }
                    />
                    {a.school_name} —{" "}
                    <span dir="ltr" className="font-mono text-xs">
                      {a.iban.slice(-4)}
                    </span>
                  </label>
                ))}
              {!accs.some((a) => a.bank_id === v.bank_id) && (
                <span className="text-xs text-muted-foreground">لا توجد حسابات لهذا البنك.</span>
              )}
            </div>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            تغيير أي إعداد يرفع إصدار الإعدادات ويوقف الاتصال حتى يُختبر من جديد. الأسرار تُدخل من
            زر «الأسرار والشهادات».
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

function SecretsDialog({
  conn,
  orgId,
  onClose,
  refresh,
}: {
  conn: BankConnectionView;
  orgId: string;
  onClose: () => void;
  refresh: () => void;
}) {
  const snb = conn.auth_method === "snb_rsa_mtls";
  const addressFn = useServerFn(bankNotificationAddress);
  const address = useQuery({
    queryKey: [KEY, "callback", conn.id, orgId],
    enabled: snb && !!conn.notify_enabled,
    queryFn: () => addressFn({ data: { org_id: orgId, connection_id: conn.id } }),
  });
  const kinds = Array.from(
    new Set([
      ...(conn.required as string[]).filter((r) => r.startsWith("secret:")).map((r) => r.slice(7)),
      ...(conn.mtls_required ? ["ca_bundle"] : []),
    ]),
  );
  const byKind = new Map((conn.secrets as ConnectionSecretState[]).map((s) => [s.kind, s]));
  const [shown, setShown] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>الأسرار والشهادات — {conn.name}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          تُرسل القيمة مرة واحدة إلى الخادم وتُحفظ مشفرة في مخزن الأسرار. لا تُعرض أي قيمة بعد
          الحفظ؛ لاستبدالها أدخل قيمة جديدة.
        </p>
        {!kinds.length && <EmptyState title="لا توجد أسرار مطلوبة لهذه الطريقة" />}
        <div className="space-y-3">
          {kinds
            .filter(
              (k) =>
                k !== "transport_key" &&
                (!snb ||
                  ![
                    "certificate",
                    "private_key",
                    "signing_certificate",
                    "signing_private_key",
                  ].includes(k)),
            )
            .map((k) => (
              <SecretRow key={k} conn={conn} kind={k} state={byKind.get(k)} refresh={refresh} />
            ))}
        </div>
        {snb && <Certificates connectionId={conn.id} refresh={refresh} secrets={conn.secrets} />}
        {conn.notify_enabled && (
          <div className="space-y-2 rounded-xl border p-3" data-testid="bank-notify">
            <div className="font-medium">عنوان استقبال الإشعارات</div>
            {(snb ? address.data?.url : conn.notify_token) ? (
              <div className="flex items-center gap-2">
                <code
                  dir="ltr"
                  className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs"
                >
                  {snb ? address.data?.url : notifyUrl(conn.notify_token ?? "")}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void copy(snb ? address.data!.url! : notifyUrl(conn.notify_token ?? ""))
                  }
                >
                  <Copy className="size-4" />
                  نسخ
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {snb
                  ? "عنوان بوابة الاختبار لم يُعدّ على هذا الخادم؛ لن نستخدم عنوان المعاينة بديلًا عنه."
                  : "يظهر العنوان بعد ضبط مفتاح التحقق."}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              العنوان يعمل فقط على الخادم الذي يخدم بيئة الاتصال. في الإنتاج استخدم نطاق خادم
              الإنتاج.
            </p>
            {snb ? (
              <p className="text-xs">
                يتحقق الأهلي بواسطة شهادة مرسل البنك وmTLS وعناوينه المعتمدة؛ لا يُولّد مفتاح HMAC
                بديل عن عقد البنك.
              </p>
            ) : (
              <NotifyKeyGenerate conn={conn} onKey={setShown} refresh={refresh} />
            )}
            {shown && (
              <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
                <div>انسخ المفتاح الآن وسلّمه للبنك؛ لن يظهر مرة أخرى.</div>
                <div className="flex items-center gap-2">
                  <code
                    dir="ltr"
                    className="min-w-0 flex-1 break-all"
                    data-testid="bank-notify-key"
                  >
                    {shown}
                  </code>
                  <Button size="sm" variant="outline" onClick={() => void copy(shown)}>
                    <Copy className="size-4" />
                    نسخ
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setShown(null);
              onClose();
            }}
          >
            إغلاق
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NotifyKeyGenerate({
  conn,
  onKey,
  refresh,
}: {
  conn: BankConnectionView;
  onKey: (k: string) => void;
  refresh: () => void;
}) {
  const gen = useServerFn(bankNotifyKeyGenerate);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        if (
          conn.notify_key_source &&
          !(await ask("استبدال مفتاح التحقق الحالي؟ الإشعارات الموقعة بالمفتاح القديم ستُرفض."))
        )
          return;
        setBusy(true);
        try {
          const r = await gen({ data: { connection_id: conn.id } });
          onKey(r.key);
          refresh();
        } catch (e) {
          toast.error(bankError(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <KeyRound className="size-4" />
      توليد مفتاح تحقق من ركاز
    </Button>
  );
}

function SecretRow({
  conn,
  kind,
  state,
  refresh,
}: {
  conn: BankConnectionView;
  kind: string;
  state: ConnectionSecretState | undefined;
  refresh: () => void;
}) {
  const saveFn = useServerFn(bankConnectionSecretSave);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const pem = PEM_SECRETS.includes(kind);
  const id = `sec-${kind}`;
  const clear = useMutation({
    mutationFn: () => rpc("bank_connection_secret_clear", { _conn: conn.id, _kind: kind }),
    onSuccess: () => {
      toast.success("تم حذف القيمة من مخزن الأسرار");
      refresh();
    },
    onError: (e) => toast.error(bankError(e)),
  });
  async function save() {
    setBusy(true);
    try {
      await saveFn({
        data: { connection_id: conn.id, kind: kind as "client_id", value },
      });
      setValue("");
      toast.success("تم الحفظ في مخزن الأسرار");
      refresh();
    } catch (e) {
      toast.error(
        e instanceof Error && /[\u0600-\u06FF]/.test(e.message) ? e.message : bankError(e),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-1 rounded-lg border p-3" data-testid={`bank-secret-${kind}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <Label htmlFor={id}>{SECRET_LABELS[kind] ?? kind}</Label>
        <Badge variant={state ? "default" : "outline"}>
          {state ? `مُعد — إصدار ${state.version}` : "غير مُعد"}
        </Badge>
      </div>
      {kind === "certificate" && conn.cert_subject && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-xs">
          <dt className="text-muted-foreground">الجهة</dt>
          <dd dir="ltr" className="truncate text-start">
            {conn.cert_subject}
          </dd>
          <dt className="text-muted-foreground">المُصدر</dt>
          <dd dir="ltr" className="truncate text-start">
            {conn.cert_issuer}
          </dd>
          <dt className="text-muted-foreground">الصلاحية</dt>
          <dd>
            {fmtDate(conn.cert_not_before)} ← {conn.cert_expires_at}
          </dd>
          <dt className="text-muted-foreground">البصمة</dt>
          <dd dir="ltr" className="truncate text-start font-mono">
            {conn.cert_fingerprint}
          </dd>
        </dl>
      )}
      {pem ? (
        <>
          <Textarea
            id={id}
            dir="ltr"
            rows={3}
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="-----BEGIN ...-----"
          />
          <Input
            type="file"
            accept=".pem,.crt,.cer,.key,.txt"
            aria-label={`ملف ${SECRET_LABELS[kind]}`}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                if (f.size > 20000) toast.error("الملف أكبر من المسموح");
                else setValue(await f.text());
              }
              e.target.value = "";
            }}
          />
        </>
      ) : (
        <Input
          id={id}
          type="password"
          dir="ltr"
          autoComplete="new-password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      )}
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || !value.trim()} onClick={() => void save()}>
          {state ? "استبدال" : "حفظ"}
        </Button>
        {state && (
          <Button
            size="sm"
            variant="ghost"
            disabled={clear.isPending}
            onClick={async () => {
              if (
                await ask(
                  "حذف هذه القيمة من مخزن الأسرار؟ سيعود الاتصال إلى «بانتظار بيانات البنك».",
                  { destructive: true },
                )
              )
                clear.mutate();
            }}
          >
            <Trash2 className="size-4" />
            حذف
          </Button>
        )}
      </div>
    </div>
  );
}
