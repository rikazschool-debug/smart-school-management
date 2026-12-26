import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useLang, useT } from "@/i18n";
import { Button } from "@/components/ui/button";
import {
  CPAY_CALLBACK_URL,
  CPAY_WEBHOOK_URL,
  CPAY_RECEIVER_ORIGIN,
  type CpayWorkspaceData,
} from "@/lib/cpay-management";
import { checkCpayReceivers } from "@/lib/cpay-management.functions";
import { cpayMerchantAdmin } from "@/lib/cpay-merchant.functions";
import { fmt } from "./shared";

const urls = { Webhook: CPAY_WEBHOOK_URL, Callback: CPAY_CALLBACK_URL };
const summary = [
  "C-Pay | Sandbox",
  "Webhook URL: " + urls.Webhook,
  "Callback URL: " + urls.Callback,
].join("\n");

export function ReceiverLinks({
  orgId,
  schools,
  canManage,
  sandbox,
  children,
}: {
  canManage: boolean;
  sandbox: { gateway: CpayWorkspaceData["gateways"][number] | undefined } | undefined;
  children?: React.ReactNode;
  orgId: string;
  schools: CpayWorkspaceData["schools"];
}) {
  const en = useLang() === "en",
    t = useT();
  const check = useServerFn(checkCpayReceivers),
    list = useServerFn(cpayMerchantAdmin);
  const [contact, setContact] = useState({ name: "", email: "", phone: "" });
  const [manual, setManual] = useState("");
  const merchant = useQuery({
    queryKey: ["cpay-merchant", orgId],
    queryFn: () => list({ data: { orgId, action: "list" } }),
    enabled: canManage && !sandbox,
    gcTime: 0,
    retry: false,
  });
  const health = useQuery({
    queryKey: ["cpay-test-paths", orgId, !!sandbox],
    queryFn: () => check({ data: { orgId } }),
    enabled: false,
    retry: false,
  });
  const status = health.isError || health.isFetching ? undefined : health.data;
  const group = canManage && !sandbox ? merchant.data?.connection : undefined;
  const https = status?.callback.reachable && status.webhook.reachable;
  const ready = status?.callback.confirmed && status.webhook.confirmed;
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setManual("");
      toast.success(t("cpay.copied"));
    } catch {
      setManual(text);
      toast.error(t("cpay.copyFailed"));
    }
  }
  function link(label: string, value: string) {
    return (
      <div className="min-w-0 space-y-2 rounded-lg border bg-card p-3" key={label}>
        <div className="flex items-center justify-between gap-2">
          <strong dir="ltr">{label}</strong>
          {sandbox && (
            <span className="text-xs">
              {!status
                ? t("cpay.notChecked")
                : status[label === "Callback" ? "callback" : "webhook"].reachable
                  ? t("cpay.reachable")
                  : t("cpay.unreachable")}
            </span>
          )}
          {sandbox && status && (
            <span className="text-xs">
              {status[label === "Callback" ? "callback" : "webhook"].status}
            </span>
          )}
          <Button
            size="sm"
            variant="outline"
            aria-label={t("cpay.copy") + " — " + (sandbox ? label.toLowerCase() : label)}
            onClick={() => void copy(value)}
          >
            <Copy className="size-4" />
            {t("cpay.copy")}
          </Button>
        </div>
        <code className="block select-all break-all text-left text-xs" dir="ltr">
          {value}
        </code>
      </div>
    );
  }
  const unknown = en ? "Not checked" : "لم يُفحص";
  return (
    <div className="space-y-4 text-sm">
      <section className="space-y-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">
            {en ? "Sandbox · Classera registration" : "الاختبار · بيانات الربط مع كلاسيرا"}
          </h3>
          <Button
            onClick={() =>
              void copy(
                [
                  contact.name.trim() && "Merchant Name: " + contact.name.trim(),
                  contact.email.trim() && "Email Address: " + contact.email.trim(),
                  contact.phone.trim() && "Phone Number: " + contact.phone.trim(),
                  summary,
                ]
                  .filter(Boolean)
                  .join("\n"),
              )
            }
          >
            <Copy className="size-4" />
            {en ? "Copy all Sandbox details" : "نسخ بيانات الاختبار لكلاسيرا"}
          </Button>
        </div>
        <p>
          {en
            ? "Shared test links. No merchant or keys required. Add optional contact details below to include them in the copy."
            : "رابطان مشتركان للاختبار قبل استلام المفاتيح. يمكنك إضافة بيانات التواصل اختياريًا لنسخها مع الرابطين."}
        </p>
        <div className="grid gap-3 lg:grid-cols-2">
          {link("Webhook", urls.Webhook)}
          {link("Callback", urls.Callback)}
        </div>
        <details className="rounded-lg border bg-card px-3 py-2">
          <summary className="cursor-pointer text-xs font-semibold">
            {en
              ? "Merchant contact for copying only · not saved"
              : "بيانات التاجر للنسخ فقط · لا تُحفظ"}
          </summary>
          <div className="grid gap-3 pt-3 sm:grid-cols-3">
            {(["name", "email", "phone"] as const).map((k) => (
              <label className="text-xs" key={k}>
                {
                  (en
                    ? { name: "Merchant name", email: "Email", phone: "Phone" }
                    : { name: "اسم التاجر", email: "البريد الإلكتروني", phone: "رقم الهاتف" })[k]
                }
                <input
                  autoComplete="off"
                  type={k === "phone" ? "tel" : k === "email" ? "email" : "text"}
                  dir="auto"
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  maxLength={100}
                  value={contact[k]}
                  onChange={(e) => {
                    setManual("");
                    setContact({ ...contact, [k]: e.target.value });
                  }}
                />
              </label>
            ))}
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span>
            HTTPS ·{" "}
            {status
              ? https
                ? en
                  ? "Verified"
                  : "تم التحقق"
                : en
                  ? "Not confirmed"
                  : "لم يتأكد"
              : unknown}
          </span>
          <span>
            {en ? "Test receiver" : "مستقبل الاختبار"} ·{" "}
            {status
              ? ready
                ? en
                  ? "Responding, unpaired"
                  : "يستجيب دون ربط تاجر"
                : en
                  ? "Not verified"
                  : "لم يتم التحقق من المسارين"
              : unknown}
          </span>
          <span>
            {en ? "Last path check in this session" : "آخر فحص للمسارات في الجلسة"} ·{" "}
            {status ? fmt(status.checkedAt) : unknown}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={!canManage || health.isFetching}
            onClick={() => void health.refetch()}
          >
            <RefreshCw className="size-4" />
            {health.isFetching ? t("cpay.checking") : t("cpay.checkReceivers")}
          </Button>
        </div>
        {health.isError && <p role="alert">{t("cpay.unreachable")}</p>}
        <p className="text-muted-foreground text-xs">
          {en
            ? "Checks the two HTTPS routes only. It does not authenticate with Classera or create a payment."
            : "يفحص المسارين عبر HTTPS فقط، دون مصادقة مع كلاسيرا أو إنشاء دفعة."}
        </p>
      </section>
      {manual && (
        <textarea
          readOnly
          dir="ltr"
          className="w-full border p-3"
          rows={4}
          aria-label={t("cpay.copy")}
          value={manual}
          onFocus={(e) => e.target.select()}
        />
      )}
      {sandbox ? (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <h3 className="font-semibold">
            {en ? "Sandbox · group connection" : "الاختبار · اتصال المجموعة"}
          </h3>
          <p>
            {en ? "Last group authentication" : "آخر اختبار اتصال للمجموعة"} ·{" "}
            {sandbox.gateway?.last_test_at
              ? fmt(sandbox.gateway.last_test_at) +
                " · " +
                (sandbox.gateway.last_test_ok ? t("cpay.verified") : t("cpay.failed"))
              : en
                ? "No test yet"
                : "لم يُجرَ بعد"}
          </p>
          {children}
          <p>
            {en
              ? "Production links are managed separately in Rikaz production."
              : "تُدار روابط الإنتاج لكل مدرسة وفرع من ركاز الإنتاج فقط."}
          </p>
          <p className="text-xs text-muted-foreground">{t("cpay.receiverNote")}</p>
        </section>
      ) : (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <h3 className="font-semibold">
            {en
              ? "Production · separate links per school"
              : "الإنتاج · روابط مستقلة لكل مدرسة وفرع"}
          </h3>
          <p>
            {en ? "Last group authentication" : "آخر اختبار اتصال للمجموعة"} ·{" "}
            {!canManage || merchant.isError
              ? en
                ? "Unavailable"
                : "تعذّر التحقق"
              : merchant.isLoading
                ? "…"
                : group?.testedAt
                  ? fmt(group.testedAt) +
                    " · " +
                    (group.ok ? (en ? "Passed" : "ناجح") : en ? "Failed" : "لم ينجح")
                  : en
                    ? "No test yet"
                    : "لم يُجرَ بعد"}
          </p>
          {schools.map((s) => {
            const p = canManage
              ? merchant.data?.profiles.find((m) => m.schoolId === s.id)
              : undefined;
            const gatewayId = p?.gatewayId;
            const available =
              gatewayId &&
              canManage &&
              !merchant.isError &&
              p?.receiverReady &&
              p.verified &&
              p.ok &&
              group?.ok &&
              p.productId === group.productId;
            return (
              <article key={s.id} className="space-y-2 border-t pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{s.name}</strong>
                  <span className="text-xs text-muted-foreground">
                    {merchant.isLoading
                      ? "…"
                      : !canManage || merchant.isError
                        ? en
                          ? "Status unavailable"
                          : "تعذّر تحديد الحالة"
                        : !p
                          ? en
                            ? "Merchant not configured"
                            : "لم يُضف تاجر"
                          : !available
                            ? en
                              ? "Production links not ready"
                              : "روابط الإنتاج غير جاهزة"
                            : p.enabled
                              ? en
                                ? "Payment enabled"
                                : "الدفع مفعّل"
                              : en
                                ? "Payment off"
                                : "الدفع متوقف"}
                  </span>
                </div>
                {p && (
                  <p dir="ltr" className="text-xs">
                    Merchant ID · {p.merchantId}
                  </p>
                )}
                {available && p && (
                  <div className="grid gap-2 lg:grid-cols-2">
                    {["webhook", "callback"].map((route) =>
                      link(
                        route + " · " + s.name,
                        CPAY_RECEIVER_ORIGIN +
                          "/api/public/payments/" +
                          route +
                          "?cpay=" +
                          encodeURIComponent(gatewayId),
                      ),
                    )}
                  </div>
                )}
              </article>
            );
          })}
          <p className="text-xs text-muted-foreground">
            {en
              ? "Live URLs require a verified connection, merchant proof and a ready production receiver. Never register Sandbox links for live payments."
              : "تظهر روابط الإنتاج بعد التحقق من الاتصال والتاجر وجاهزية مستقبل الإنتاج. لا تستخدم روابط الاختبار للتحصيل الحقيقي."}
          </p>
        </section>
      )}
    </div>
  );
}
