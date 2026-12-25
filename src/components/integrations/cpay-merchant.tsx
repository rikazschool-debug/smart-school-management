import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, ShieldCheck, Building2 } from "lucide-react";
import type { GroupConnection } from "@/lib/cpay-merchant.functions";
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
  const c = q.data?.connection;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl border bg-card p-4">
        <strong>{en ? "Group connection" : "اتصال المجموعة"}</strong>
        <span>
          {c?.ok
            ? en
              ? "Verified"
              : "نجحت المصادقة"
            : c
              ? en
                ? "Requires verification"
                : "بانتظار التحقق"
              : en
                ? "Not configured"
                : "غير مُعدّ"}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          [en ? "Schools and branches" : "المدارس والفروع", schools.length],
          [en ? "Saved merchants" : "التجار المحفوظون", profiles?.length],
          [
            en ? "Schools accepting payments" : "المدارس المفعّل لها الدفع",
            profiles?.filter((p) => p.enabled).length,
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
        result.outcome === "enabled"
          ? en
            ? "Enabled for this school"
            : "تم التفعيل لهذه المدرسة"
          : result.outcome === "disabled"
            ? en
              ? "New payments stopped"
              : "توقفت طلبات الدفع الجديدة"
            : result.outcome === "attested"
              ? en
                ? "Order verified. No payment created."
                : "تم التحقق من الطلب دون إنشاء دفعة."
              : result.outcome === "saved"
                ? en
                  ? "Saved encrypted. No payment was created."
                  : "حُفظت البيانات مشفّرة دون إنشاء دفعة."
                : result.outcome === "verified"
                  ? en
                    ? "Group authenticated. No payment settings changed."
                    : "نجحت مصادقة المجموعة. لم تتغير حالة الدفع في أي مدرسة."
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
  const central = q.data?.connection;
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
            {en ? "Production · school controls" : "الإنتاج · تحكم لكل مدرسة"}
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
              {en ? "Open separate sandbox" : "فتح بيئة الاختبار المستقلة"}
            </a>
          </Button>
          <p>
            {en
              ? "Manage test merchants in the separate sandbox. No live API calls here."
              : "تُدار بيانات الاختبار في بيئتها المستقلة. لا يُرسل هذا الخيار أي بيانات إليها."}
          </p>
        </div>
      ) : q.isLoading ? (
        <p>{en ? "Loading merchants…" : "جارٍ تحميل التجار…"}</p>
      ) : q.isError || !q.data ? (
        <p role="alert">{en ? "Unable to read merchants" : "تعذّرت قراءة التجار"}</p>
      ) : (
        <>
          <ConnectionForm
            key={orgId + ":" + (central?.revision ?? 0)}
            en={en}
            current={central}
            orgId={orgId}
            ready={q.data.testReady}
            busy={busy}
            commit={commit}
            active={q.data.profiles.some((p) => p.enabled)}
          />
          {message && (
            <p role="status" className="rounded-lg bg-muted p-3">
              {message}
            </p>
          )}
          <h3 className="flex items-center gap-2 font-bold">
            <Building2 size={18} />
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
                  <span className="flex items-center justify-between gap-2">
                    <strong>{s.name}</strong>
                    <span
                      className={
                        "rounded-full px-2 py-1 text-xs " +
                        (p?.enabled
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground")
                      }
                    >
                      {p?.enabled
                        ? en
                          ? "Payments on"
                          : "الدفع مفعّل"
                        : en
                          ? "Payments off"
                          : "الدفع متوقف"}
                    </span>
                  </span>
                  <span className="block text-xs">
                    {p ? p.merchantName + " · " + p.merchantId : en ? "Add merchant" : "إضافة تاجر"}
                  </span>
                  {p && (
                    <span className="text-xs text-muted-foreground">
                      {p.verified
                        ? en
                          ? "Merchant verified"
                          : "تم التحقق من إثبات التاجر"
                        : en
                          ? "Merchant proof pending"
                          : "بانتظار إثبات التاجر"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {!schools.length && (
            <p>{en ? "No active schools or branches" : "لا توجد مدارس أو فروع نشطة"}</p>
          )}
          {!central && (
            <p>
              {en
                ? "Save the group connection before assigning merchants."
                : "احفظ اتصال المجموعة أولًا، ثم اختر المدرسة لتخصيص التاجر."}
            </p>
          )}
          {school && central && (
            <MerchantForm
              connectionRevision={central.revision}
              key={school + "-" + (saved?.revision ?? 0)}
              schoolId={school}
              orgId={orgId}
              saved={saved}
              busy={busy || !!saved?.enabled}
              commit={commit}
              en={en}
            />
          )}
          {saved && (
            <section key={school + saved.revision} className="space-y-2 rounded-lg border p-3">
              <strong>
                {saved.enabled
                  ? en
                    ? "Payments enabled"
                    : "الدفع مفعّل"
                  : en
                    ? "Payments off"
                    : "الدفع متوقف"}
              </strong>
              {saved.gatewayId &&
                (["webhook", "callback"] as const).map((route) => (
                  <label key={route} className="block">
                    {route}{" "}
                    <input
                      className="w-full"
                      dir="ltr"
                      readOnly
                      value={
                        "https://cpay.kalmalki.com/api/public/payments/" +
                        route +
                        "?cpay=" +
                        saved.gatewayId
                      }
                    />
                  </label>
                ))}
              {!saved.receiverReady && (
                <p>
                  {en
                    ? "Production receiver pending independent verification."
                    : "مستقبل الإنتاج ينتظر فحص الجاهزية. لا تُرسل هذه الروابط قبل اعتماده."}
                </p>
              )}
              {!saved.verified && saved.ok && saved.checkout && (
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    if (
                      window.confirm(
                        en
                          ? "Read the provider’s existing proof without collecting money?"
                          : "استعلام موقّع عن إثبات سابق من كلاسيرا دون إنشاء دفعة؟",
                      )
                    )
                      void commit({
                        action: "attest",
                        orgId,
                        schoolId: school,
                        revision: saved.revision,
                        order: Number(f.get("order")),
                        invoice: String(f.get("invoice")),
                        amountHalalas: Math.round(Number(f.get("amount")) * 100),
                      });
                  }}
                >
                  <label>
                    Order ID
                    <Input required name="order" type="number" min={1} />
                  </label>
                  <label>
                    Invoice No
                    <Input required name="invoice" maxLength={25} pattern="[A-Za-z0-9]+" />
                  </label>
                  <label>
                    {en ? "Amount in SAR" : "المبلغ بالريال"}
                    <Input required name="amount" type="number" step="0.01" min="0.01" />
                  </label>
                  <Button type="submit" disabled={busy}>
                    {en ? "Verify provider proof" : "التحقق من إثبات كلاسيرا"}
                  </Button>
                </form>
              )}
              <Button
                disabled={
                  busy ||
                  (!saved.enabled &&
                    (!saved.receiverReady || !saved.verified || !saved.ok || !saved.checkout))
                }
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      saved.enabled
                        ? en
                          ? "Stop new payment requests?"
                          : "إيقاف طلبات الدفع الجديدة لهذه المدرسة؟"
                        : en
                          ? "Enable real payments for this school?"
                          : "تفعيل التحصيل المالي الحقيقي لهذه المدرسة؟",
                    )
                  )
                    void commit({
                      orgId,
                      schoolId: school,
                      revision: saved.revision,
                      confirm: true,
                      action: saved.enabled ? "disable" : "enable",
                    });
                }}
              >
                {saved.enabled
                  ? en
                    ? "Stop payments"
                    : "إيقاف الدفع"
                  : en
                    ? "Enable payments"
                    : "تفعيل الدفع"}
              </Button>
            </section>
          )}
          {!q.data.testReady && (
            <p role="note">
              {en
                ? "Production authentication awaits the verified Classera API address."
                : "اختبار المصادقة ينتظر اعتماد عنوان خادم الإنتاج من كلاسيرا."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
function MerchantForm({
  connectionRevision,
  schoolId,
  orgId,
  saved,
  busy,
  en,
  commit,
}: {
  connectionRevision: number;
  schoolId: string;
  orgId: string;
  saved: MerchantProfile | undefined;
  busy: boolean;
  en: boolean;
  commit: (p: ProfileInput) => Promise<void>;
}) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    const str = (k: string) => String(f.get(k) ?? "");
    const merchantId = Number(str("merchantId"));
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
      connectionRevision,
      ...(str("invoiceTypeId")
        ? {
            checkout: {
              invoiceTypeId: Number(str("invoiceTypeId")),
              methodId: Number(str("methodId")),
              replies: {
                methodsMessage: str("methodsMessage"),
                orderMessage: str("orderMessage"),
                methodsPath: str("methodsPath"),
                methodIdPath: str("methodIdPath"),
                orderPath: str("orderPath"),
                linkPath: str("linkPath"),
              },
            },
          }
        : {}),
      merchantName: str("merchantName"),
      merchantEmail: str("merchantEmail"),
      merchantPhone: str("merchantPhone"),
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
        <details className="sm:col-span-2">
          <summary>
            {en ? "Payment contract from Classera" : "بيانات دورة الدفع من كلاسيرا"}
          </summary>
          <p>
            {en
              ? "Use the provider's confirmed response field names and message IDs."
              : "أدخل معرّفات الرد ومسارات حقول الاستجابة التي تؤكدها كلاسيرا. لا تضع مفاتيح هنا."}
          </p>
          <label>
            Invoice Type ID
            <Input
              type="number"
              name="invoiceTypeId"
              min={1}
              defaultValue={saved?.checkout?.invoiceTypeId}
            />
          </label>
          <label>
            PSP Payment Method ID
            <Input type="number" name="methodId" min={1} defaultValue={saved?.checkout?.methodId} />
          </label>
          {(
            [
              ["methodsMessage", "رقم رسالة رد طرق الدفع"],
              ["orderMessage", "رقم رسالة رد إنشاء الطلب"],
              ["methodsPath", "مسار قائمة الوسائل"],
              ["methodIdPath", "مسار معرّف الوسيلة داخل العنصر"],
              ["orderPath", "مسار رقم الطلب"],
              ["linkPath", "مسار رابط الدفع"],
            ] as const
          ).map(([k, label]) => (
            <label key={k}>
              {en ? k : label}
              <Input dir="ltr" name={k} defaultValue={saved?.checkout?.replies[k]} />
            </label>
          ))}
        </details>
        <Button type="submit" className="sm:col-span-2">
          {en ? "Save merchant" : "حفظ بيانات التاجر"}
        </Button>
      </fieldset>
    </form>
  );
}
function ConnectionForm({
  en,
  current,
  orgId,
  busy,
  ready,
  active,
  commit,
}: {
  en: boolean;
  current: GroupConnection | undefined;
  orgId: string;
  busy: boolean;
  ready: boolean;
  active: boolean;
  commit: (input: ProfileInput) => Promise<void>;
}) {
  const [edit, setEdit] = useState(!current);
  const [invalid, setInvalid] = useState(false);
  const labels = { secretKey: "SecretKey", productKey: "ProductKey (HMAC)", tokenKey: "TokenKey" };
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || active) return;
    const f = new FormData(e.currentTarget);
    const value = (k: string) => String(f.get(k) ?? "");
    const keys = {
      secretKey: value("secretKey"),
      productKey: value("productKey"),
      tokenKey: value("tokenKey"),
    };
    if (!Object.values(keys).some((k) => k.trim())) {
      setInvalid(true);
      return;
    }
    if (
      !window.confirm(
        current
          ? en
            ? "Update the shared keys? All merchant proofs must be verified again."
            : "تحديث المفاتيح المشتركة؟ سيلزم إعادة مصادقة الاتصال والتحقق من إثبات كل تاجر."
          : en
            ? "Save the group connection without enabling payments?"
            : "حفظ اتصال المجموعة دون تفعيل الدفع؟",
      )
    )
      return;
    const productId = Number(value("productId"));
    e.currentTarget.reset();
    setInvalid(false);
    void commit({ action: "connect", orgId, revision: current?.revision ?? 0, productId, ...keys });
  }
  return (
    <section className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold">
          <KeyRound size={18} />
          {en ? "Group API connection" : "اتصال API المركزي للمجموعة"}
        </h3>
        <span className="inline-flex items-center gap-1 rounded-full border bg-card px-3 py-1 text-xs">
          <ShieldCheck size={14} />
          {current?.ok
            ? en
              ? "Authenticated"
              : "نجحت المصادقة"
            : current?.testedAt
              ? en
                ? "Authentication failed"
                : "فشلت المصادقة"
              : current
                ? en
                  ? "Not tested"
                  : "لم يُختبر"
                : en
                  ? "Not configured"
                  : "غير مُعدّ"}
        </span>
      </div>
      <p className="text-sm">
        {en
          ? "One product and key set for all authorized merchants. Verify each merchant before enabling payments."
          : "منتج واحد ومفاتيح مشتركة للتجار الذين تعتمدهم كلاسيرا. يلزم التحقق من كل تاجر قبل تفعيل الدفع."}
      </p>
      {current && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <b dir="ltr">Product ID · {current.productId}</b>
          <span>{en ? "Keys encrypted" : "المفاتيح مشفّرة"}</span>
          {current.testedAt && (
            <span>
              {en ? "Last test" : "آخر اختبار"} ·{" "}
              {new Date(current.testedAt).toLocaleString(en ? "en" : "ar-SA")}
            </span>
          )}
        </div>
      )}
      {edit ? (
        <form autoComplete="off" method="post" onSubmit={save} className="space-y-3">
          <fieldset disabled={busy || active} className="grid gap-3 sm:grid-cols-2">
            <label>
              Product ID
              <Input
                dir="ltr"
                name="productId"
                type="number"
                required
                min={1}
                readOnly={!!current}
                defaultValue={current?.productId}
              />
            </label>
            {Object.entries(labels).map(([name, label]) => (
              <label key={name}>
                {label}
                <Input
                  dir="ltr"
                  name={name}
                  autoComplete="new-password"
                  type="password"
                  required={!current}
                  maxLength={4000}
                  placeholder={current ? (en ? "Keep existing key" : "احتفظ بالمفتاح الحالي") : ""}
                />
              </label>
            ))}
          </fieldset>
          {current && (
            <p>
              {en
                ? "Blank keys keep their current values. Finish pending orders first."
                : "الحقول الفارغة تحتفظ بمفاتيحها الحالية. أكمل الطلبات المعلقة أولًا."}
            </p>
          )}
          {invalid && <p role="alert">{en ? "Enter a new key" : "أدخل مفتاحًا جديدًا"}</p>}
          <Button disabled={busy || active} type="submit">
            {en ? "Encrypt and save" : "حفظ الاتصال مشفّرًا"}
          </Button>{" "}
          {current && (
            <Button variant="outline" type="button" onClick={() => setEdit(false)}>
              {en ? "Cancel" : "إلغاء"}
            </Button>
          )}
        </form>
      ) : (
        current && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={!ready || busy}
              onClick={() => {
                if (
                  window.confirm(
                    en
                      ? "Authenticate only, without a payment?"
                      : "اختبار المصادقة مع كلاسيرا دون إنشاء عملية دفع؟",
                  )
                )
                  void commit({ action: "probe", orgId, revision: current.revision });
              }}
            >
              {en ? "Test group connection" : "اختبار الاتصال المركزي"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={active || busy}
              onClick={() => setEdit(true)}
            >
              {en ? "Rotate keys" : "تحديث المفاتيح"}
            </Button>
          </div>
        )
      )}
      {active && (
        <p className="text-xs">
          {en
            ? "Pause all schools and settle pending payments before rotating keys."
            : "لتحديث المفاتيح، أوقف الدفع في جميع المدارس وأكمل الطلبات المعلقة أولًا."}
        </p>
      )}
    </section>
  );
}
