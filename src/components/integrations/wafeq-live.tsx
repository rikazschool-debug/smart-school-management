import { integrationOrigins } from "@/lib/integration-origins";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { Card, rpc } from "./shared";
import {
  approveWafeqRead,
  revokeWafeqRead,
  saveWafeqConnection,
  setWafeqConnectionDisabled,
  startWafeqOAuth,
  syncWafeqReference,
  testWafeqConnection,
} from "@/lib/wafeq.functions";
import { WAFEQ_OAUTH_CALLBACK_PATH } from "@/lib/wafeq-oauth";

const references = [
  "organization",
  "branches",
  "accounts",
  "bankAccounts",
  "paymentAccounts",
  "costCenters",
  "taxRates",
  "customers",
  "suppliers",
  "items",
  "financial_settings",
] as const;
const documents = [
  "invoices",
  "payments",
  "creditNotes",
  "debitNotes",
  "bills",
  "expenses",
  "purchaseOrders",
  "journals",
] as const;
type Row = Record<string, unknown>;
type Organization = { id: string; name: string | null };
export function LiveConnection({
  orgId,
  connection,
  refresh,
  select,
}: {
  orgId: string;
  connection: Row | undefined;
  refresh: () => Promise<unknown>;
  select: (v: string) => void;
}) {
  const connectionId = String(connection?.["id"] ?? "");
  const scope = { orgId, connectionId };
  const locked = String(connection?.["wafeq_organization_id"] ?? "");
  const oauth = connection?.["auth_method"] === "oauth";
  const disabled = connection?.["status"] === "disabled";
  const [open, setOpen] = useState(false);
  const [write, setWrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState<"new" | "edit" | null>(null);
  const [method, setMethod] = useState<"oauth" | "api_key">("api_key");
  const [choices, setChoices] = useState<Organization[]>([]);
  const [choice, setChoice] = useState("");
  const [docs, setDocs] = useState(false);
  const save = useServerFn(saveWafeqConnection),
    grant = useServerFn(approveWafeqRead),
    revoke = useServerFn(revokeWafeqRead),
    authorize = useServerFn(startWafeqOAuth),
    probe = useServerFn(testWafeqConnection),
    sync = useServerFn(syncWafeqReference),
    disable = useServerFn(setWafeqConnectionDisabled);
  const eligible =
    !!connectionId &&
    connection?.["environment"] === "live" &&
    connection?.["status"] !== "archived";
  const selected = locked || choice;
  const run = async (action: () => Promise<string>, reload = true) => {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const msg = await action();
      setNotice(msg);
      if (reload) await refresh();
    } catch {
      setNotice(
        "تعذر إتمام الإجراء. تحقق من الصلاحية وبيانات الاتصال وتصريح القراءة ثم راجع سجل الاتصال.",
      );
    } finally {
      setBusy(false);
    }
  };
  const start = (mode: "new" | "edit") => {
    setForm(mode);
    setMethod(mode === "edit" && oauth ? "oauth" : "api_key");
    setNotice("");
  };
  const prepare = () =>
    run(async () => {
      const access = await rpc<Row>("wf_access", { _org: orgId });
      if (access?.["manage"] !== true || access["owner"] !== true)
        return "إدارة الاتصال لمدير النظام المخوّل فقط.";
      setOpen(true);
      if (!connectionId) start("new");
      return "";
    }, false);
  const update = async (data: FormData) => {
    const str = (key: string) => String(data.get(key) ?? "").trim();
    const result = await save({
      data: {
        orgId,
        id: form === "edit" ? connectionId : null,
        name: str("name"),
        environment: "live",
        authMethod: method,
        apiKey: str("apiKey"),
        oauthClientId: str("client"),
        oauthClientSecret: str("secret"),
        webhookSecret: str("webhook"),
      },
    });
    setForm(null);
    setChoices([]);
    setChoice("");
    setDocs(false);
    select(result.id);
    return "حُفظ الاتصال. امنح تصريح القراءة قبل الاختبار.";
  };
  const permission = () =>
    run(async () => {
      const resources: string[] = [
        "organizations",
        ...(oauth ? ["oauth"] : []),
        ...(selected ? references : []),
        ...(selected && docs ? documents : []),
      ];
      await grant({
        data: {
          ...scope,
          revision: Number(connection?.["revision"]),
          organization: selected,
          resources,
          duration: "30d",
        },
      });
      return selected
        ? "مُنح تصريح القراءة للمنشأة المحددة لمدة 30 يومًا. أعد الاختبار للتأكد من هويتها."
        : "مُنح تصريح اكتشاف المنشآت لمدة 30 يومًا. أكمل التفويض إن لزم ثم اختبر الاتصال.";
    });
  const test = () =>
    run(async () => {
      const result = await probe({
        data: { ...scope, ...(selected ? { organizationId: selected } : {}) },
      });
      if (result.ok) return "نجح الاتصال وتطابقت هوية المنشأة.";
      if (result.requiresOrganization && result.organizations.length) {
        setChoices(result.organizations);
        setChoice("");
        return "اختر المنشأة، ثم امنح تصريح قراءتها وأعد الاختبار.";
      }
      return "تعذر التحقق من المنشأة. راجع الاعتماد وتصريح القراءة وسجل الاتصال.";
    });
  const pull = (financial: boolean) =>
    run(async () => {
      const result = await sync({
        data: { ...scope, resources: financial ? [...documents] : [...references] },
      });
      const count = Object.values(result.results).reduce((a, b) => a + b, 0);
      return result.ok
        ? "اكتملت القراءة. عدد السجلات المعالجة " + count
        : "لم تكتمل القراءة. راجع سجل المزامنة قبل إعادة المحاولة.";
    });
  return (
    <Card title="إدارة اتصال وافق على الإنتاج">
      <p className="mb-3 text-sm">
        عرض سجلات ركاز لا يتصل بوافق. يبدأ الاتصال بإجراء صريح بعد منح تصريح القراءة. الإرسال المالي
        يتطلب موافقة منفصلة على المدارس والأعوام.
      </p>
      <fieldset disabled={busy} className="space-y-3">
        {!open ? (
          <Button onClick={prepare}>إدارة بيانات الربط والتفويض</Button>
        ) : form ? (
          <form
            key={form + method}
            autoComplete="off"
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              void run(() => update(d));
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                اسم الاتصال
                <Input
                  name="name"
                  defaultValue={form === "edit" ? String(connection?.["name"] ?? "") : ""}
                  minLength={2}
                  maxLength={120}
                  required
                />
              </label>
              <label>
                المصادقة
                <select
                  className={SELECT}
                  value={method}
                  disabled={form === "edit"}
                  onChange={(e) => setMethod(e.target.value === "oauth" ? "oauth" : "api_key")}
                >
                  <option value="api_key">مفتاح API</option>
                  <option value="oauth">OAuth</option>
                </select>
              </label>
              {method === "oauth" ? (
                <>
                  <label>
                    معرّف تطبيق OAuth
                    <Input
                      name="client"
                      dir="ltr"
                      maxLength={500}
                      required
                      defaultValue={
                        form === "edit" ? String(connection?.["oauth_client_id"] ?? "") : ""
                      }
                    />
                  </label>
                  <label>
                    سر التطبيق
                    <Input
                      name="secret"
                      type="password"
                      autoComplete="new-password"
                      maxLength={4000}
                      required
                    />
                  </label>
                  <p className="break-all" dir="ltr">
                    {integrationOrigins.app + WAFEQ_OAUTH_CALLBACK_PATH}
                  </p>
                </>
              ) : (
                <label>
                  مفتاح API
                  <Input
                    name="apiKey"
                    type="password"
                    autoComplete="new-password"
                    maxLength={4000}
                    required={form === "new"}
                  />
                </label>
              )}
              <label>
                سر الإشعارات إن توفر
                <Input
                  name="webhook"
                  type="password"
                  autoComplete="new-password"
                  maxLength={4000}
                />
              </label>
            </div>
            <p className="text-sm">
              لن تظهر الأسرار بعد الحفظ. يتطلب تعديل البيانات تصريحًا جديدًا واختبارًا جديدًا.
            </p>
            <div className="flex gap-2">
              <Button type="submit">حفظ بيانات الاتصال</Button>
              <Button type="button" variant="outline" onClick={() => setForm(null)}>
                إلغاء
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => start("new")}>إضافة اتصال</Button>
              {eligible && (
                <>
                  <Button variant="outline" disabled={disabled} onClick={() => start("edit")}>
                    تعديل بيانات الاتصال
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      run(async () => {
                        await disable({
                          data: {
                            ...scope,
                            disabled: !disabled,
                            reason: "إدارة الاتصال من لوحة المؤسسة",
                          },
                        });
                        return disabled
                          ? "أعيد فتح الإعداد. تحقق من تصريح القراءة."
                          : "أوقف الاتصال.";
                      })
                    }
                  >
                    {disabled ? "إعادة فتح الإعداد" : "إيقاف الاتصال"}
                  </Button>
                </>
              )}
            </div>
            {eligible && !disabled && (
              <>
                {!locked && choices.length > 0 && (
                  <label>
                    منشأة وافق
                    <select
                      className={SELECT}
                      value={choice}
                      onChange={(e) => setChoice(e.target.value)}
                    >
                      <option value="">اختر المنشأة</option>
                      {choices.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name || c.id}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p>
                  {selected
                    ? "يشمل التصريح قراءة المنشأة والفروع والحسابات والأصناف والضرائب وحسابات الدفع وجهات الاتصال."
                    : "اكتشاف أسماء المنشآت المتاحة لهذا الاتصال فقط."}
                </p>
                {selected && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={docs}
                      onChange={(e) => setDocs(e.target.checked)}
                    />
                    تضمين قراءة الفواتير والمدفوعات والإشعارات الدائنة والمدينة والمشتريات والقيود
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={permission}>
                    {selected ? "تصريح قراءة المنشأة 30 يومًا" : "تصريح اكتشاف المنشآت 30 يومًا"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      run(async () => {
                        await revoke({ data: scope });
                        setChoices([]);
                        setChoice("");
                        return "ألغي تصريح القراءة.";
                      })
                    }
                  >
                    إلغاء التصريح
                  </Button>
                  {oauth && locked && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={write}
                        onChange={(e) => setWrite(e.target.checked)}
                      />
                      طلب صلاحية كتابة الفواتير والسندات عند التفويض دون تفعيل الإرسال
                    </label>
                  )}
                  {oauth && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        run(async () => {
                          const r = await authorize({
                            data: { ...scope, write: !!locked && write },
                          });
                          const u = new URL(r.url);
                          if (u.origin !== integrationOrigins.wafeqOAuth) throw new Error("origin");
                          window.location.assign(u.href);
                          return "الانتقال إلى وافق";
                        }, false)
                      }
                    >
                      تفويض OAuth أو تجديده
                    </Button>
                  )}
                  <Button variant="outline" onClick={test}>
                    اختبار اتصال وافق
                  </Button>
                  {locked && connection?.["status"] === "connected" && (
                    <>
                      <Button variant="outline" onClick={() => pull(false)}>
                        مزامنة البيانات المرجعية
                      </Button>
                      <Button variant="outline" disabled={!docs} onClick={() => pull(true)}>
                        قراءة المستندات المالية
                      </Button>
                    </>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </fieldset>
      {notice && (
        <p role="status" className="mt-2 text-sm">
          {notice}
        </p>
      )}
    </Card>
  );
}
