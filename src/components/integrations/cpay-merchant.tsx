import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { useLang } from "@/i18n";
import {
  cpayMerchantAdmin,
  type MerchantProfile,
  type ProfileInput,
} from "@/lib/cpay-merchant.functions";
import type { CpayWorkspaceData } from "@/lib/cpay-management";
export function MerchantSummary({ orgId, schools, start }: Props & { start: () => void }) {
  const en = useLang() === "en";
  const invoke = useServerFn(cpayMerchantAdmin);
  const q = useQuery({
    queryKey: ["cpay-merchant", orgId],
    queryFn: () => invoke({ data: { orgId, action: "list" } }),
    gcTime: 0,
    retry: false,
  });
  const profiles = q.data?.profiles;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          [en ? "Schools and branches" : "المدارس والفروع", schools.length],
          [en ? "Saved merchants" : "التجار المحفوظون", profiles?.length],
          [
            en ? "Verified merchants" : "التجار الذين نجحت مصادقتهم",
            profiles?.filter((p) => p.ok && p.testedAt).length,
          ],
        ].map(([label, value]) => (
          <div className="rounded-xl border p-4" key={label}>
            <p className="text-sm text-muted-foreground">{label}</p>
            <strong className="text-2xl">{value ?? "—"}</strong>
          </div>
        ))}
      </div>
      {q.isError && <p role="alert">{en ? "Could not read merchants." : "تعذّرت قراءة التجار."}</p>}
      <Button onClick={start}>{en ? "Manage merchants and keys" : "إدارة التجار والمفاتيح"}</Button>
    </div>
  );
}
type Props = { orgId: string; schools: CpayWorkspaceData["schools"] };
export function MerchantPanel({ orgId, schools }: Props) {
  const en = useLang() === "en";
  const [env, setEnv] = useState("production");
  const [school, setSchool] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const invoke = useServerFn(cpayMerchantAdmin);
  const client = useQueryClient();
  const queryKey = ["cpay-merchant", orgId];
  const q = useQuery({
    queryKey,
    queryFn: () => invoke({ data: { orgId, action: "list" } }),
    retry: false,
    gcTime: 0,
    enabled: env === "production",
  });
  const saved = q.data?.profiles.find((p) => p.schoolId === school);
  async function commit(input: ProfileInput) {
    if (busy) return;
    setMessage("");
    setBusy(true);
    try {
      const result = await invoke({ data: input });
      setMessage(
        result.outcome === "saved"
          ? en
            ? "Saved encrypted. No payment was created."
            : "حُفظت البيانات مشفّرة دون إنشاء دفعة."
          : result.outcome === "verified"
            ? en
              ? "Authentication verified. Collection is still off."
              : "نجحت المصادقة. التحصيل ما زال متوقفًا."
            : en
              ? "Authentication failed. No payment was created."
              : "تعذّرت المصادقة. لم تُنشأ دفعة.",
      );
    } catch {
      setMessage(
        en
          ? "Could not confirm. Check merchant details and refresh. Wait a minute before retrying authentication."
          : "لم يتأكد الإجراء. راجع بيانات التاجر وحدّث الصفحة. انتظر دقيقة قبل تكرار المصادقة.",
      );
    } finally {
      await Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({ queryKey: ["cpay", orgId] }),
      ]);
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-sm">
      <label className="block">
        {en ? "Environment" : "البيئة"}
        <select
          className={selectCls()}
          value={env}
          disabled={busy}
          onChange={(e) => {
            setEnv(e.target.value);
            setSchool("");
            setMessage("");
          }}
        >
          <option value="production">
            {en ? "Production · collection disabled" : "الإنتاج · التحصيل مغلق"}
          </option>
          <option value="test">{en ? "Independent sandbox" : "الاختبار المستقل"}</option>
        </select>
      </label>
      {env === "test" ? (
        <div className="space-y-2">
          <p>
            {en
              ? "Sandbox has its own login, schools and credentials. No production information is shared."
              : "للاختبار جلسة ومدارس ومفاتيح مستقلة. لا تنتقل بيانات الإنتاج إليه."}
          </p>
          <Button asChild>
            <a
              rel="noopener noreferrer"
              target="_blank"
              href="https://kalmalki.lovable.app/app/integrations?tab=services&svc=cpay&cp=settings"
            >
              {en ? "Open sandbox in a new tab" : "فتح إدارة التجربة في تبويب مستقل"}
            </a>
          </Button>
        </div>
      ) : q.isLoading ? (
        <p>{en ? "Loading merchants…" : "جارٍ تحميل التجار…"}</p>
      ) : q.isError || !q.data ? (
        <p role="alert">{en ? "Unable to read merchants" : "تعذّرت قراءة التجار"}</p>
      ) : (
        <>
          <h3 className="font-bold">
            {en ? "Merchants by school and branch" : "التجار حسب المدرسة والفرع"}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {schools.map((s) => {
              const p = q.data.profiles.find((x) => x.schoolId === s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className="rounded-lg border p-3 text-start aria-pressed:border-primary aria-pressed:bg-muted"
                  aria-pressed={school === s.id}
                  disabled={busy}
                  onClick={() => {
                    setSchool(s.id);
                    setMessage("");
                  }}
                >
                  <strong>{s.name}</strong>
                  <span className="block text-xs">
                    {p ? p.merchantName + " · " + p.merchantId : en ? "Add merchant" : "إضافة تاجر"}
                  </span>
                  {p && (
                    <span className="text-xs">
                      {p.testedAt
                        ? (p.ok
                            ? en
                              ? "Verified"
                              : "نجحت المصادقة"
                            : en
                              ? "Failed"
                              : "فشلت المصادقة") +
                          " · " +
                          new Date(p.testedAt).toLocaleString(en ? "en" : "ar-SA")
                        : en
                          ? "Not tested"
                          : "لم يُختبر"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {!schools.length && (
            <p>{en ? "No active schools or branches" : "لا توجد مدارس أو فروع نشطة"}</p>
          )}
          {school && (
            <MerchantForm
              key={school + "-" + (saved?.revision ?? 0)}
              schoolId={school}
              orgId={orgId}
              saved={saved}
              busy={busy}
              commit={commit}
              en={en}
            />
          )}
          {!q.data.testReady && (
            <p role="note">
              {en
                ? "Production authentication awaits the verified Classera API address."
                : "اختبار المصادقة ينتظر اعتماد عنوان خادم الإنتاج من كلاسيرا."}
            </p>
          )}
          {saved && (
            <Button
              disabled={busy || !q.data.testReady}
              type="button"
              variant="outline"
              onClick={() => {
                if (
                  window.confirm(
                    en
                      ? "Authenticate the saved production merchant with Classera without a payment?"
                      : "اختبار مصادقة التاجر المحفوظ لدى كلاسيرا دون إنشاء دفعة؟",
                  )
                )
                  void commit({
                    action: "probe",
                    orgId,
                    schoolId: school,
                    revision: saved.revision,
                  });
              }}
            >
              {en ? "Test saved connection" : "اختبار الاتصال المحفوظ"}
            </Button>
          )}
          {message && <p role="status">{message}</p>}
        </>
      )}
    </section>
  );
}
function MerchantForm({
  schoolId,
  orgId,
  saved,
  busy,
  en,
  commit,
}: {
  schoolId: string;
  orgId: string;
  saved: MerchantProfile | undefined;
  busy: boolean;
  en: boolean;
  commit: (p: ProfileInput) => Promise<void>;
}) {
  const [invalid, setInvalid] = useState(false);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    const str = (k: string) => String(f.get(k) ?? "");
    const merchantId = Number(str("merchantId")),
      productId = Number(str("productId"));
    const secretKey = str("secretKey"),
      productKey = str("productKey"),
      tokenKey = str("tokenKey");
    if (
      (saved?.merchantId !== merchantId || saved?.productId !== productId) &&
      (!secretKey.trim() || !productKey.trim() || !tokenKey.trim())
    ) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (
      !window.confirm(
        en
          ? "Save production merchant without enabling collection?"
          : "حفظ تاجر الإنتاج دون تفعيل التحصيل؟",
      )
    )
      return;
    for (const el of form.querySelectorAll<HTMLInputElement>('input[type="password"]'))
      el.value = "";
    void commit({
      action: "save",
      orgId,
      schoolId,
      revision: saved?.revision ?? 0,
      merchantId,
      productId,
      merchantName: str("merchantName"),
      merchantEmail: str("merchantEmail"),
      merchantPhone: str("merchantPhone"),
      secretKey,
      productKey,
      tokenKey,
    });
  }
  return (
    <form autoComplete="off" method="post" onSubmit={submit}>
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={busy}>
        {(
          [
            ["merchantName", en ? "Merchant name" : "اسم التاجر", "text"],
            ["merchantEmail", en ? "Merchant email" : "بريد التاجر", "email"],
            ["merchantPhone", en ? "Merchant phone" : "هاتف التاجر", "tel"],
            ["merchantId", "Merchant ID", "number"],
            ["productId", "Product ID", "number"],
          ] as const
        ).map(([id, label, type]) => (
          <label key={id}>
            {label}
            <Input
              name={id}
              type={type}
              min={type === "number" ? 1 : undefined}
              maxLength={type === "tel" ? 25 : type === "email" ? 254 : 100}
              required
              defaultValue={saved?.[id] ?? ""}
            />
          </label>
        ))}
        <p className="sm:col-span-2">
          {en
            ? "Use production credentials only. Empty keys keep saved values for the same merchant and product."
            : "أدخل مفاتيح الإنتاج فقط. ترك المفتاح فارغًا يحتفظ بالمحفوظ لنفس التاجر والمنتج."}
        </p>
        {(
          [
            ["secretKey", "SecretKey"],
            ["productKey", "ProductKey (HMAC)"],
            ["tokenKey", "TokenKey"],
          ] as const
        ).map(([name, label]) => (
          <label key={name}>
            {label}
            <Input
              type="password"
              name={name}
              maxLength={4000}
              required={!saved}
              autoComplete="new-password"
              dir="ltr"
            />
          </label>
        ))}
        {invalid && (
          <p role="alert">
            {en
              ? "All three keys are required for a different merchant or product."
              : "أدخل المفاتيح الثلاثة عند تغيير التاجر أو المنتج."}
          </p>
        )}
        <Button type="submit" className="sm:col-span-2">
          {en ? "Save encrypted settings" : "حفظ الإعدادات مشفّرة"}
        </Button>
      </fieldset>
    </form>
  );
}
