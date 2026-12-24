import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { Plus, Settings2, Plug, Code2, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ErrorState, LoadingState } from "@/components/states";
import type { ServiceKey } from "@/lib/integration-services";
import type { FpMethod } from "@/lib/fingerprint-status";
import { arabicError } from "@/lib/session";
import { runConnectionTest } from "@/lib/connection-test.functions";
import { useKeys } from "./keys";
import { WebhooksTab } from "./panels";
import {
  Badge,
  Json,
  act,
  fmt,
  rpc,
  SecretDialog,
  useCatalog,
  useDirectory,
  type Row,
} from "./shared";
import { connectionResources, connectionScope, type ConnectionPurpose } from "./connection-model";
import { PaymentGatewaySetup } from "./payment-gateway";
import { isConnectionTestClient } from "@/lib/connection-test-policy";
import { WafeqNewConnectionForm } from "./wafeq-new-connection";

const PROVIDERS: {
  key: ServiceKey;
  name: string;
  section: string;
  operation: string;
  methods: { key: string; name: string }[];
}[] = [
  {
    key: "maqsam",
    name: "مقسم",
    section: "الاتصالات",
    operation: "مزامنة المكالمات",
    methods: [{ key: "api", name: "واجهة API" }],
  },
  {
    key: "wati",
    name: "واتي",
    section: "التواصل",
    operation: "رسائل WhatsApp",
    methods: [{ key: "api", name: "واجهة API" }],
  },
  {
    key: "fingerprint",
    name: "أجهزة البصمة",
    section: "الموارد البشرية ← الحضور",
    operation: "استقبال حركات الحضور",
    methods: [
      { key: "adms_bridge", name: "جسر ADMS" },
      { key: "direct_push", name: "الإرسال المباشر" },
    ],
  },
  {
    key: "cpay",
    name: "C-Pay – كلاسيرا للدفع الإلكتروني",
    section: "المالية ← الدفع الإلكتروني",
    operation: "روابط السداد وإشعارات الدفع",
    methods: [{ key: "api", name: "واجهة API — Sandbox" }],
  },
  {
    key: "wafeq",
    name: "وافق Wafeq",
    section: "المالية والمحاسبة",
    operation: "ربط محاسبي وتأسيس المزامنة",
    methods: [
      { key: "api_key", name: "API Key" },
      { key: "oauth", name: "OAuth 2.0 + PKCE" },
    ],
  },
];
const PURPOSES: { key: ConnectionPurpose; name: string }[] = [
  { key: "read", name: "نظام خارجي يقرأ بيانات ركاز" },
  { key: "events", name: "ركاز يرسل أحداثًا إلى نظام خارجي" },
  { key: "receive", name: "نظام خارجي يرسل بيانات إلى ركاز" },
];
type Opt = { id: string; name: string };

export function NewConnection({
  orgId,
  renderReady,
}: {
  orgId: string;
  renderReady: (service: ServiceKey, method: FpMethod) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"ready" | "custom" | "payment">("ready");
  const [provider, setProvider] = useState<ServiceKey>("maqsam");
  const [method, setMethod] = useState("api");
  const [manage, setManage] = useState(false);
  const p = PROVIDERS.find((x) => x.key === provider) ?? PROVIDERS[0];
  return (
    <>
      <Button
        onClick={() => {
          setManage(false);
          setOpen(true);
        }}
      >
        <Plus className="size-4" /> إضافة ربط جديد
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[90vh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>إضافة ربط جديد</DialogTitle>
            <DialogDescription>الخدمات المتصلة — ركاز</DialogDescription>
          </DialogHeader>
          <div role="tablist" aria-label="نوع الربط" className="flex flex-wrap gap-2 border-b pb-3">
            <Button
              role="tab"
              aria-selected={mode === "ready"}
              variant={mode === "ready" ? "default" : "outline"}
              onClick={() => {
                setMode("ready");
                setManage(false);
              }}
            >
              <Plug className="size-4" /> خدمة جاهزة
            </Button>
            <Button
              role="tab"
              aria-selected={mode === "custom"}
              variant={mode === "custom" ? "default" : "outline"}
              onClick={() => {
                setMode("custom");
                setManage(false);
              }}
            >
              <Code2 className="size-4" /> ربط مخصص
            </Button>
            <Button
              role="tab"
              aria-selected={mode === "payment"}
              variant={mode === "payment" ? "default" : "outline"}
              onClick={() => {
                setMode("payment");
                setManage(false);
              }}
            >
              <CreditCard className="size-4" /> بوابة دفع مخصّصة
            </Button>
          </div>
          {mode === "ready" ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="connection-provider">الخدمة والمزوّد</Label>
                  <select
                    id="connection-provider"
                    className={selectCls("w-full")}
                    value={provider}
                    onChange={(e) => {
                      const next = PROVIDERS.find((x) => x.key === e.target.value);
                      if (next) {
                        setProvider(next.key);
                        setMethod(next.methods[0]?.key ?? "api");
                        setManage(false);
                      }
                    }}
                  >
                    {PROVIDERS.map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="connection-method">طريقة الربط</Label>
                  <select
                    id="connection-method"
                    className={selectCls("w-full")}
                    value={method}
                    onChange={(e) => {
                      setMethod(e.target.value);
                      setManage(false);
                    }}
                  >
                    {p?.methods.map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <dl className="grid gap-2 border-y py-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">القسم</dt>
                  <dd>{p?.section}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">العملية</dt>
                  <dd>{p?.operation}</dd>
                </div>
              </dl>
              {provider === "wafeq" && isConnectionTestClient() ? (
                <>
                  <WafeqNewConnectionForm
                    key={method}
                    orgId={orgId}
                    method={method === "oauth" ? "oauth" : "api_key"}
                  />
                  {manage ? (
                    renderReady(provider, "adms_bridge")
                  ) : (
                    <Button variant="outline" onClick={() => setManage(true)}>
                      <Settings2 className="size-4" /> إدارة الاتصالات الحالية
                    </Button>
                  )}
                </>
              ) : (
                <div key={`${provider}:${method}`} className="space-y-2">
                  <h3 className="text-sm font-bold">إعدادات الربط — {p?.name}</h3>
                  {renderReady(provider, method === "direct_push" ? "legacy_push" : "adms_bridge")}
                </div>
              )}
              <ProviderRequest orgId={orgId} />
            </div>
          ) : mode === "payment" ? (
            <>
              <PaymentGatewaySetup orgId={orgId} />
              <ProviderRequest orgId={orgId} />
            </>
          ) : (
            <CustomConnection orgId={orgId} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ProviderRequest({ orgId }: { orgId: string }) {
  const [show, setShow] = useState(false),
    [name, setName] = useState(""),
    [operation, setOperation] = useState("");
  const [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false);
  const options = useQuery({
    queryKey: ["api", "opts", orgId],
    queryFn: () => rpc<{ schools: Opt[] }>("api_key_scope_options", { _org: orgId }),
  });
  const submit = async () => {
    const school = options.data?.schools[0]?.id;
    if (!school || name.trim().length < 2 || operation.trim().length < 2) return;
    setBusy(true);
    const result = await act(
      "support_create",
      {
        _scope: "platform",
        _school: school,
        _title: `طلب إضافة مزوّد: ${name.trim()}`,
        _body: `الخدمة أو النظام: ${name.trim()}\nالعملية المطلوبة: ${operation.trim()}`,
        _priority: "normal",
        _category: null,
        _student: null,
        _client_key: crypto.randomUUID(),
      },
      "تم تسجيل طلب إضافة المزوّد",
    );
    setBusy(false);
    if (result) setSaved(true);
  };
  return (
    <div className="border-t pt-3">
      <Button size="sm" variant="outline" onClick={() => setShow(!show)}>
        طلب إضافة مزوّد أو عملية
      </Button>
      {show && (
        <div className="mt-3 space-y-3">
          {saved ? (
            <Badge cls="bg-success/15 text-success">تم تسجيل الطلب لدى دعم المنصة</Badge>
          ) : (
            <>
              <Input
                aria-label="اسم الخدمة المطلوبة"
                placeholder="اسم الخدمة أو المزوّد"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Textarea
                aria-label="العملية المطلوبة"
                placeholder="العملية المطلوبة والقسم المقصود"
                value={operation}
                onChange={(e) => setOperation(e.target.value)}
              />
              <Button
                disabled={
                  busy ||
                  !options.data?.schools.length ||
                  name.trim().length < 2 ||
                  operation.trim().length < 2
                }
                onClick={() => void submit()}
              >
                إرسال طلب الإضافة
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CustomConnection({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const cat = useCatalog(),
    directory = useDirectory(orgId);
  const options = useQuery({
    queryKey: ["api", "opts", orgId],
    queryFn: () => rpc<{ schools: Opt[] }>("api_key_scope_options", { _org: orgId }),
  });
  const [purpose, setPurpose] = useState<ConnectionPurpose>("read"),
    [name, setName] = useState(""),
    [resource, setResource] = useState("");
  const [schools, setSchools] = useState<string[]>([]),
    [fields, setFields] = useState<string[]>([]);
  const [busy, setBusy] = useState(false),
    [secret, setSecret] = useState<string | null>(null);
  const [execute, setExecute] = useState(false),
    [saved, setSaved] = useState(false);
  const testBackend = isConnectionTestClient();
  const disabled = new Set<string>(
    ((directory.data?.["resources"] ?? []) as Row[])
      .filter((r) => r["enabled"] === false || r["section_on"] === false)
      .map((r) => String(r["key"])),
  );
  const resources = connectionResources(cat.data ?? [], purpose, disabled);
  const selected = resources.find((r) => r.key === resource);
  const groups = [...new Set(resources.map((r) => r.menu ?? r.group))];
  const [group, setGroup] = useState("");
  const available = resources.filter((r) => !group || (r.menu ?? r.group) === group);
  const save = async () => {
    if (
      !selected ||
      purpose === "events" ||
      name.trim().length < 2 ||
      (selected.area !== "central" && !schools.length)
    )
      return;
    setBusy(true);
    const r = await act<{ secret?: string }>(
      "api_key_save",
      {
        _org: orgId,
        _id: null,
        _reason: null,
        _p: {
          name: name.trim(),
          system_name: name.trim(),
          description: JSON.stringify({
            source: "connected-services",
            purpose,
            resource: selected.key,
          }),
          env:
            execute && testBackend && purpose === "receive" && selected.key === "admissions"
              ? "live"
              : "test",
          direction: purpose === "read" ? "out" : "in",
          master: "rikaz",
          on_conflict: "reject",
          scope_type: selected.area === "central" ? "central" : "schools",
          all_schools: false,
          school_ids: selected.area === "central" ? null : schools,
          scopes: {
            [selected.key]: connectionScope(selected, purpose, fields),
          },
          rate_min: 60,
          rate_day: 10000,
          year_ids: null,
          term_ids: null,
          stage_ids: null,
          grade_ids: null,
          section_ids: null,
          starts_at: null,
          expires_at: null,
          ip_allow: [],
        },
      },
      "تم حفظ إعداد الربط التجريبي؛ لم يُتحقق من الاتصال بعد",
    );
    setBusy(false);
    if (r) {
      setSaved(true);
      setSecret(r.secret ?? null);
      void qc.invalidateQueries({ queryKey: ["api"] });
    }
  };
  if (cat.isLoading || directory.isLoading || options.isLoading) return <LoadingState />;
  if (cat.error || directory.error || options.error)
    return <ErrorState message={arabicError(cat.error ?? directory.error ?? options.error)} />;
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor="connection-purpose">الغرض</Label>
        <select
          id="connection-purpose"
          className={selectCls("w-full")}
          value={purpose}
          onChange={(e) => {
            const next = PURPOSES.find((x) => x.key === e.target.value);
            if (next) {
              setPurpose(next.key);
              setResource("");
              setGroup("");
              setFields([]);
            }
          }}
        >
          {PURPOSES.map((x) => (
            <option key={x.key} value={x.key}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      {purpose === "events" ? (
        <WebhooksTab orgId={orgId} />
      ) : (
        <>
          <div className="space-y-1">
            <Label htmlFor="connection-name">اسم النظام</Label>
            <Input id="connection-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="connection-section">القسم</Label>
              <select
                id="connection-section"
                className={selectCls("w-full")}
                value={group}
                onChange={(e) => {
                  setGroup(e.target.value);
                  setResource("");
                  setFields([]);
                }}
              >
                <option value="">اختر القسم</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="connection-operation">العملية</Label>
              <select
                id="connection-operation"
                className={selectCls("w-full")}
                value={resource}
                onChange={(e) => {
                  setResource(e.target.value);
                  setFields([]);
                  setExecute(false);
                  setSaved(false);
                }}
              >
                <option value="">اختر العملية</option>
                {available.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label} — {purpose === "read" ? "قراءة" : "إنشاء"}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {selected?.area === "central" ? (
            <Badge>نطاق المجموعة — بيانات مركزية فقط</Badge>
          ) : (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">المدارس المسموح بها</legend>
              <div className="flex flex-wrap gap-3">
                {options.data?.schools.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={schools.includes(s.id)}
                      onChange={(e) =>
                        setSchools(
                          e.target.checked
                            ? [...schools, s.id]
                            : schools.filter((id) => id !== s.id),
                        )
                      }
                    />
                    {s.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {selected && (
            <>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">
                  {purpose === "read" ? "الحقول المتاحة للقراءة" : "الحقول المقبولة للاستقبال"}
                </legend>
                <div className="flex flex-wrap gap-3">
                  {selected.fields
                    .filter((f) => purpose === "read" || f.c)
                    .map((f) => {
                      const required =
                        purpose === "receive" &&
                        (!!f.r || (f.k === "school_id" && selected.area !== "central"));
                      return (
                        <label key={f.k} className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={fields.includes(f.k) || required}
                            disabled={required}
                            onChange={(e) =>
                              setFields(
                                e.target.checked
                                  ? [...fields, f.k]
                                  : fields.filter((k) => k !== f.k),
                              )
                            }
                          />
                          {f.l}
                          {required ? " *" : ""}
                        </label>
                      );
                    })}
                </div>
              </fieldset>
              <div className="space-y-2">
                <Label>مثال البيانات المطلوبة</Label>
                <Json
                  v={
                    purpose === "read"
                      ? {
                          method: "GET",
                          path: selected.key,
                          school_id: schools[0] ?? "معرّف المدرسة",
                        }
                      : {
                          school_id: schools[0] ?? "معرّف المدرسة",
                          ...Object.fromEntries(
                            selected.fields
                              .filter((f) => f.c && (f.r || fields.includes(f.k)))
                              .map((f) => [f.k, `قيمة ${f.l}`]),
                          ),
                        }
                  }
                />
              </div>
              {selected.note && <p className="text-xs text-muted-foreground">{selected.note}</p>}
              {purpose === "receive" && (
                <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                  المفتاح التجريبي والمستكشف يتحققان دون كتابة بيانات فعلية؛ الحفظ والاختبار لا
                  يعنيان وصول سجل جديد إلى القسم.{" "}
                  {selected.create_mode === "approval"
                    ? "هذه العملية تحتاج مراجعة الطلب الوارد قبل التنفيذ."
                    : ""}
                </p>
              )}
              {testBackend && purpose === "receive" && selected.key === "admissions" && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={execute}
                    onChange={(e) => setExecute(e.target.checked)}
                  />{" "}
                  تفعيل استقبال طلبات القبول داخل بيئة الاختبار فقط
                </label>
              )}
            </>
          )}
          <Button
            disabled={
              busy ||
              saved ||
              !selected ||
              name.trim().length < 2 ||
              (selected.area !== "central" && !schools.length)
            }
            onClick={() => void save()}
          >
            {saved ? "تم حفظ الإعداد" : "حفظ الإعداد التجريبي"}
          </Button>
        </>
      )}
      <ProviderRequest orgId={orgId} />
      <SecretDialog
        secret={secret}
        onClose={() => setSecret(null)}
        title="مفتاح الربط التجريبي"
        note="يظهر مرة واحدة فقط؛ احفظه في مصدر أسرار النظام الخارجي ولا تضعه في السجلات."
      />
    </div>
  );
}

export function CustomConnectionCards({ orgId }: { orgId: string }) {
  const keys = useKeys(orgId);
  const navigate = useNavigate();
  const [manage, setManage] = useState<Row | null>(null);
  const list = (keys.data ?? []).filter((k) => {
    try {
      return JSON.parse(String(k["description"] ?? "{}"))["source"] === "connected-services";
    } catch {
      return false;
    }
  });
  return (
    <>
      {list.map((k) => (
        <section
          key={k["id"]}
          aria-label={`ربط ${k["name"]}`}
          className="min-w-0 space-y-3 rounded-lg border bg-card p-4"
        >
          <h3 className="font-bold">{k["name"]}</h3>
          <div className="flex flex-wrap gap-2">
            <Badge>تم حفظ الإعداد</Badge>
            <Badge>
              {k["env"] === "test"
                ? "تجريبي — دون كتابة فعلية"
                : "استقبال مفعّل على بيانات الاختبار"}
            </Badge>
            <Badge>{k["status"] === "active" ? "المفتاح مفعّل" : "المفتاح موقوف"}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {k["system_name"]} · {Object.keys(k["scopes"] ?? {}).join("، ")} ·{" "}
            {k["scope_type"] === "central" ? "المجموعة" : `${k["school_ids"]?.length ?? 0} مدرسة`}
          </p>
          <ConnectionActivity orgId={orgId} connection={k} />
          <Button size="sm" variant="outline" onClick={() => setManage(k)}>
            <Settings2 className="size-4" /> إدارة التكامل
          </Button>
        </section>
      ))}
      {manage && (
        <Dialog
          open
          onOpenChange={(o) => {
            if (!o) setManage(null);
          }}
        >
          <DialogContent dir="rtl" className="max-h-[85vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{manage["name"]}</DialogTitle>
              <DialogDescription>اختبار الربط التجريبي وسجل عملياته</DialogDescription>
            </DialogHeader>
            <ConnectionActivity orgId={orgId} connection={manage} testable />
            <Button
              variant="outline"
              onClick={() => {
                setManage(null);
                void navigate({
                  to: "/app/integrations",
                  search: { tab: "keys" },
                });
              }}
            >
              إدارة إعدادات المفتاح والنطاق
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function ConnectionActivity({
  orgId,
  connection,
  testable = false,
}: {
  orgId: string;
  connection: Row;
  testable?: boolean;
}) {
  const qc = useQueryClient();
  const executeTest = useServerFn(runConnectionTest);
  const [idem, setIdem] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState("{}"),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<Row | null>(null);
  const logs = useQuery({
    queryKey: ["api", "connection-logs", connection["id"]],
    queryFn: () =>
      rpc<Row[]>("api_requests_list", {
        _org: orgId,
        _key: connection["id"],
        _outcome: null,
        _limit: 10,
      }),
  });
  const last = logs.data?.[0];
  const lastTest = logs.data?.find((l) => l["via"] === "explorer");
  const resource = Object.keys(connection["scopes"] ?? {})[0];
  const run = async () => {
    if (!resource) return;
    let payload: unknown = null;
    if (connection["direction"] === "in") {
      try {
        payload = JSON.parse(body);
      } catch {
        toast.error("البيانات ليست JSON صالحًا");
        return;
      }
    }
    setBusy(true);
    try {
      const r = await rpc<Row>("api_explore", {
        _key: connection["id"],
        _method: connection["direction"] === "in" ? "POST" : "GET",
        _path: resource,
        _q: { school_id: connection["school_ids"]?.[0], per_page: "5" },
        _body: payload,
      });
      setResult(r);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
      void qc.invalidateQueries({
        queryKey: ["api", "connection-logs", connection["id"]],
      });
    }
  };
  const execute = async () => {
    let payload: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(body);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error();
      payload = parsed as Record<string, unknown>;
    } catch {
      toast.error("البيانات ليست JSON صالحًا");
      return;
    }
    setBusy(true);
    try {
      const r = await executeTest({
        data: { orgId, keyId: String(connection["id"]), idem, body: payload },
      });
      setResult({ status: r.status, body: JSON.parse(r.bodyJson) });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
      void qc.invalidateQueries({
        queryKey: ["api", "connection-logs", connection["id"]],
      });
    }
  };
  return (
    <div className="space-y-2 text-xs">
      {logs.error ? (
        <p className="text-destructive">{arabicError(logs.error)}</p>
      ) : (
        <dl className="space-y-1">
          <div>
            آخر اختبار:{" "}
            {lastTest
              ? `${fmt(lastTest["at"])} — ${lastTest["status"]} (اختبار بيانات، لا إثبات اتصال خارجي)`
              : "لم يُختبر"}
          </div>
          <div>
            آخر عملية: {last ? `${fmt(last["at"])} — ${last["resource"]}` : "لا توجد عمليات"}
          </div>
          <div>
            آخر خطأ:{" "}
            {logs.data?.find((l) => Number(l["status"]) >= 400)?.["code"] ?? "لا يوجد خطأ مسجل"}
          </div>
        </dl>
      )}
      {testable && (
        <>
          <Badge>اختبار بيانات دون إرسال خارجي أو كتابة فعلية</Badge>
          {connection["direction"] === "in" && (
            <Textarea
              aria-label="بيانات الاختبار"
              dir="ltr"
              rows={6}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setIdem(crypto.randomUUID());
              }}
            />
          )}
          <Button size="sm" disabled={busy || !resource} onClick={() => void run()}>
            اختبار البيانات التجريبية
          </Button>
          {isConnectionTestClient() &&
            connection["env"] === "live" &&
            resource === "admissions" && (
              <Button size="sm" disabled={busy} onClick={() => void execute()}>
                تنفيذ طلب قبول على بيانات الاختبار
              </Button>
            )}
          {result && <Json v={result} />}
          <ul className="space-y-1">
            {logs.data?.map((l) => (
              <li key={l["id"]} className="border-t py-2">
                {fmt(l["at"])} · {l["resource"]} · HTTP {l["status"]} · {l["code"] ?? l["outcome"]}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
