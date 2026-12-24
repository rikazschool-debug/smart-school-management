import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { saveWafeqConnection, testWafeqConnection, startWafeqOAuth } from "@/lib/wafeq.functions";
import { WafeqOAuthRedirectField } from "./wafeq-oauth-redirect";

type Org = { id?: string; name?: string } & Record<string, unknown>;
/** New Wafeq connection inside «إضافة ربط جديد»: the fields follow the chosen auth method; saving reuses
 * saveWafeqConnection and the read-only testWafeqConnection — no financial document is sent from here. */
export function WafeqNewConnectionForm({
  orgId,
  method,
}: {
  orgId: string;
  method: "api_key" | "oauth";
}) {
  const cache = useQueryClient();
  const navigate = useNavigate();
  const save = useServerFn(saveWafeqConnection),
    test = useServerFn(testWafeqConnection),
    oauth = useServerFn(startWafeqOAuth);
  const [name, setName] = useState(""),
    [environment, setEnvironment] = useState<"demo" | "test">("demo");
  const [apiKey, setApiKey] = useState(""),
    [clientId, setClientId] = useState(""),
    [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false),
    [savedId, setSavedId] = useState<string | null>(null);
  const [organizations, setOrganizations] = useState<Org[]>([]),
    [organizationId, setOrganizationId] = useState("");
  const [status, setStatus] = useState("");
  const complete =
    name.trim().length >= 2 &&
    (method === "api_key"
      ? apiKey.trim().length > 0
      : clientId.trim().length > 0 && clientSecret.trim().length > 0);
  const fail = (error: unknown) =>
    toast.error(arabicError(error), {
      description: "لم يُرسل أي مستند مالي.",
      duration: 5000,
      closeButton: true,
    });
  const runTest = async (connectionId: string, organization?: string) => {
    const result = await test({
      data: {
        orgId,
        connectionId,
        ...(organization ? { organizationId: organization } : {}),
      },
    });
    if ("requiresOrganization" in result && result.requiresOrganization) {
      setOrganizations(result.organizations as Org[]);
      setStatus("اختر منشأة وافق ثم أعد الاختبار.");
      return;
    }
    setOrganizations([]);
    if (!result.ok) {
      setStatus(`حُفظ الاتصال، لكن الاختبار لم ينجح: ${String(result.error ?? "راجع المفتاح")}`);
      return;
    }
    setStatus("حُفظ الاتصال ونجح اختبار القراءة.");
  };
  const submit = async () => {
    if (busy || !complete) return;
    if (!(await ask("حفظ الاتصال الجديد مع وافق؟ الحفظ لا يرسل أي مستند مالي."))) return;
    setBusy(true);
    try {
      const { id } = await save({
        data: {
          orgId,
          id: savedId,
          name: name.trim(),
          environment,
          authMethod: method,
          apiKey,
          oauthClientId: clientId,
          oauthClientSecret: clientSecret,
          webhookSecret: "",
        },
      });
      setSavedId(String(id));
      setApiKey("");
      setClientSecret("");
      if (method === "api_key") await runTest(String(id));
      else setStatus("حُفظ الاتصال. أضف عنوان العودة في تطبيق OAuth ثم ابدأ التفويض.");
    } catch (error) {
      setApiKey("");
      setClientSecret("");
      fail(error);
    } finally {
      setBusy(false);
      await cache.invalidateQueries({ queryKey: ["wafeq", orgId] });
    }
  };
  const authorize = async () => {
    if (!savedId || busy || !(await ask("بدء تفويض وافق عبر OAuth؟"))) return;
    setBusy(true);
    try {
      const result = await oauth({ data: { orgId, connectionId: savedId } });
      const url = new URL(result.url);
      if (url.protocol !== "https:" || url.hostname !== "app.wafeq.com")
        throw new Error("unsafe_redirect");
      window.location.assign(url.href);
    } catch (error) {
      fail(error);
      setBusy(false);
    }
  };
  return (
    <form
      className="space-y-3 rounded-lg border p-4"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h3 className="text-sm font-bold">
        بيانات الاتصال الجديد — وافق ({method === "oauth" ? "OAuth 2.0 + PKCE" : "API Key"})
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="wf-new-name">اسم الاتصال</Label>
          <Input
            id="wf-new-name"
            required
            minLength={2}
            maxLength={120}
            disabled={busy}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="wf-new-env">البيئة</Label>
          <select
            id="wf-new-env"
            className={selectCls("w-full")}
            disabled={busy || !!savedId}
            value={environment}
            onChange={(e) => setEnvironment(e.target.value === "test" ? "test" : "demo")}
          >
            <option value="demo">تجريبية Demo</option>
            <option value="test">اختبار — محاكاة فقط</option>
            <option value="live" disabled>
              إنتاج — غير متاح في هذه المرحلة
            </option>
          </select>
        </div>
        {method === "api_key" ? (
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="wf-new-key">مفتاح API</Label>
            <Input
              id="wf-new-key"
              type="password"
              autoComplete="new-password"
              dir="ltr"
              maxLength={4000}
              disabled={busy}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <Label htmlFor="wf-new-client">معرف تطبيق OAuth</Label>
              <Input
                id="wf-new-client"
                type="password"
                autoComplete="new-password"
                dir="ltr"
                maxLength={500}
                disabled={busy}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wf-new-secret">سر تطبيق OAuth</Label>
              <Input
                id="wf-new-secret"
                type="password"
                autoComplete="new-password"
                dir="ltr"
                maxLength={4000}
                disabled={busy}
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <WafeqOAuthRedirectField />
            </div>
          </>
        )}
      </div>
      {organizations.length > 0 && savedId && (
        <div className="space-y-1">
          <Label htmlFor="wf-new-org">منشأة وافق</Label>
          <div className="flex flex-wrap gap-2">
            <select
              id="wf-new-org"
              className={selectCls("min-w-0 flex-1")}
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
            >
              <option value="">اختر المنشأة</option>
              {organizations.map((o) => (
                <option key={String(o.id)} value={String(o.id)}>
                  {String(o.name ?? o.id)}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !organizationId}
              onClick={() => {
                setBusy(true);
                void runTest(savedId, organizationId)
                  .catch(fail)
                  .finally(() => setBusy(false));
              }}
            >
              إعادة الاختبار
            </Button>
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        الأسرار لا تُعرض بعد الحفظ. الحفظ والاختبار قراءة فقط ولا يرسلان مستندات مالية؛ ربط الفروع
        وتصريح القراءة يُستكملان من صفحة وافق.
      </p>
      {status && (
        <p role="status" className="rounded-md bg-muted p-3 text-sm">
          {status}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !complete}>
          {savedId ? "حفظ التعديل" : method === "api_key" ? "حفظ واختبار الاتصال" : "حفظ الاتصال"}
        </Button>
        {savedId && method === "oauth" && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void authorize()}>
            بدء التفويض
          </Button>
        )}
        {savedId && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void navigate({
                to: "/app/integrations",
                search: {
                  tab: "services",
                  svc: "wafeq",
                  wf_connection: savedId,
                  wf_step: "2",
                },
              })
            }
          >
            متابعة إعداد الاتصال
          </Button>
        )}
      </div>
    </form>
  );
}
