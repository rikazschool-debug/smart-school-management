import { wafeqReceiverUrl } from "@/lib/integration-origins";
import { WafeqSection as Card, WafeqDetailPanel } from "./wafeq-ui";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import {
  getWafeqSecurity,
  approveWafeqRead,
  revokeWafeqRead,
  setupWafeqWebhook,
  saveWafeqWebhookSecret,
} from "@/lib/wafeq.functions";
import { RESOURCE_LABELS } from "@/lib/wafeq-model";
import { wafeqNames } from "@/lib/wafeq-display";
import {
  READ_APPROVAL_DURATIONS,
  type ReadApprovalDuration,
} from "@/lib/wafeq/read-approval-duration";
import { fmt } from "./shared";

type Row = Record<string, unknown>;
type Props = {
  orgId: string;
  connectionId: string;
  revision: number;
  organization: string;
  organizations: Row[];
  selectedOrganization: string;
  onSelectOrganization: (v: string) => void;
  events: Row[];
  disabled: boolean;
  readOnly?: boolean;
  webhookOnly?: boolean;
  run: (work: () => Promise<unknown>, message?: string) => Promise<void>;
};
export function WafeqConnectionSecurity(p: Props) {
  const get = useServerFn(getWafeqSecurity),
    approve = useServerFn(approveWafeqRead),
    revoke = useServerFn(revokeWafeqRead),
    setup = useServerFn(setupWafeqWebhook),
    manualSave = useServerFn(saveWafeqWebhookSecret);
  const base = { orgId: p.orgId, connectionId: p.connectionId };
  const q = useQuery({
    queryKey: ["wafeq", p.orgId, p.connectionId, "security"],
    queryFn: () => get({ data: base }),
  });
  const approval = q.data?.["read_approval"] as Row | undefined;
  const webhook = q.data?.["webhook"] as Row | undefined;
  const [manual, setManual] = useState(false),
    [secret, setSecret] = useState("");
  const resources = Object.keys(RESOURCE_LABELS);
  const [selectedResources, setResources] = useState<string[]>([]);
  const [duration, setDuration] = useState<ReadApprovalDuration>("30d");
  const span = READ_APPROVAL_DURATIONS.find((item) => item.value === duration)?.label ?? "";
  const receiver =
    typeof window === "undefined" ? "" : wafeqReceiverUrl(window.location.origin, p.connectionId);
  const selected = p.organization || p.selectedOrganization;
  return (
    <div className="space-y-4">
      {!p.webhookOnly && (
        <Card title="تصريح القراءة الآمن">
          <p className="mb-3 text-sm">
            اعتماد قراءة لهذا الاتصال وإصداره والموارد المختارة فقط، للمدة التي يختارها مدير النظام.
            لا يتيح إنشاء مستندات أو إرسالًا ضريبيًا، وتستمر المزامنة التلقائية طوال مدته.
          </p>
          <label className="mb-3 grid max-w-xs gap-1 text-sm">
            مدة تصريح القراءة
            <select
              className={SELECT}
              value={duration}
              disabled={p.disabled}
              onChange={(e) => setDuration(e.target.value as ReadApprovalDuration)}
            >
              {READ_APPROVAL_DURATIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <p className="mb-3 text-sm">
            {q.isPending
              ? "جارٍ التحقق من تصريح القراءة…"
              : q.isError
                ? "تعذر التحقق من تصريح القراءة؛ لا تعني هذه النتيجة عدم وجوده."
                : approval
                  ? approval["duration"] === "until_revoked" && approval["expiresAt"] === null
                    ? "تصريح مستمر حتى الإلغاء؛ لا يمنح أي صلاحية كتابة أو ترحيل."
                    : `تصريح محفوظ حتى ${fmt(approval["expiresAt"] as string)}؛ قد ينتهي أو يُلغى عند تغيير الاتصال.`
                  : "لا يوجد تصريح قراءة محفوظ لهذا الاتصال. حساب مدير النظام يمنح التصريح، ولا يتجاوز اشتراطه."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={p.disabled}
              variant="outline"
              onClick={() =>
                void p.run(async () => {
                  if (
                    await ask(`اعتماد اكتشاف المنشآت فقط لمدة ${span}؟ لا يثبت أن المنشأة تجريبية.`)
                  ) {
                    await approve({
                      data: {
                        ...base,
                        revision: p.revision,
                        organization: p.organization,
                        resources: ["organizations", "oauth"],
                        duration,
                      },
                    });
                    return "حُفظ تصريح اكتشاف المنشآت؛ يمكنك اختبار الاتصال للقراءة.";
                  }
                  return null;
                })
              }
            >
              اعتماد اكتشاف المنشآت
            </Button>
            <Button
              variant="outline"
              disabled={p.disabled || !approval}
              onClick={() =>
                void p.run(async () => {
                  await revoke({ data: base });
                  return "أُلغي تصريح القراءة.";
                })
              }
            >
              إلغاء تصريح القراءة
            </Button>
          </div>
          {!p.organization && p.organizations.length > 0 && (
            <label className="mt-3 grid gap-1 text-sm">
              المنشأة الرسمية المكتشفة
              <select
                className={SELECT}
                value={p.selectedOrganization}
                disabled={p.disabled}
                onChange={(e) => p.onSelectOrganization(e.target.value)}
              >
                <option value="">اختر المنشأة…</option>
                {p.organizations.map((o) => (
                  <option key={String(o["id"])} value={String(o["id"])}>
                    {wafeqNames(o).primary || String(o["id"])}
                  </option>
                ))}
              </select>
            </label>
          )}
          <fieldset className="mt-3 grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold">موارد القراءة المصرح بها</legend>
            {resources.map((resource) => (
              <label key={resource} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedResources.includes(resource)}
                  disabled={p.disabled || !selected}
                  onChange={(e) =>
                    setResources((v) =>
                      e.target.checked ? [...v, resource] : v.filter((x) => x !== resource),
                    )
                  }
                />
                {RESOURCE_LABELS[resource as keyof typeof RESOURCE_LABELS]}
              </label>
            ))}
          </fieldset>
          <Button
            className="mt-3"
            disabled={p.disabled || !selected || !selectedResources.length}
            onClick={() =>
              void p.run(async () => {
                if (
                  await ask(
                    `أؤكد أن المنشأة المختارة تجريبية ومأذون بقراءتها؛ اعتماد الموارد المحددة لمدة ${span}؟`,
                  )
                ) {
                  await approve({
                    data: {
                      ...base,
                      revision: p.revision,
                      organization: selected,
                      resources: [...new Set(["organizations", "oauth", ...selectedResources])],
                      duration,
                    },
                  });
                  return "حُفظ التصريح المحدد؛ أعد اختبار هوية المنشأة قبل استيراد المراجع.";
                }
                return null;
              })
            }
          >
            اعتماد المنشأة والموارد
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">
            لا نطلب معرف منشأة يدويًا، ولا نزيد صلاحيات المفتاح. نجاح قراءة مورد لا يثبت صلاحيات
            الكتابة.
          </p>
        </Card>
      )}
      {!p.readOnly && (
        <Card title="إدارة Webhook">
          <p className="mb-3 text-sm">
            اختياري: عدم إعداده لا يمنع اختبار الاتصال أو المزامنة اليدوية المصرح بها.
          </p>
          <label className="grid min-w-0 gap-1 text-sm">
            رابط الاستقبال
            <Input readOnly dir="ltr" value={receiver} />
          </label>
          <Button
            className="mt-2"
            variant="outline"
            onClick={() =>
              void p.run(async () => {
                await navigator.clipboard.writeText(receiver);
                return "نُسخ رابط الاستقبال.";
              })
            }
          >
            نسخ الرابط
          </Button>
          <dl className="my-3 grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
            <dt>الحالة</dt>
            <dd>
              {q.isError
                ? "تعذر تحميل الإعدادات"
                : webhook?.["status"] === "configured"
                  ? "مُعدّ — وصول الإشعارات غير متحقق"
                  : webhook?.["status"] === "manual_configured"
                    ? "إعداد يدوي محفوظ"
                    : webhook?.["status"] === "setting_up"
                      ? "إعداد جارٍ أو نتيجة غير مؤكدة — لا إعادة إنشاء تلقائية"
                      : "غير مُعدّ"}
            </dd>
            <dt>معرف Webhook لدى وافق</dt>
            <dd className="break-all" dir="ltr">
              {String(webhook?.["id"] ?? "—")}
            </dd>
            <dt>الأحداث المشترك بها</dt>
            <dd className="break-all">
              {Array.isArray(webhook?.["topics"]) ? webhook["topics"].join("، ") : "—"}
            </dd>
            <dt>آخر إشعار مستلم</dt>
            <dd>
              {p.events.length ? fmt(p.events[0]?.["received_at"] as string) : "لم يثبت وصول إشعار"}
            </dd>
            <dt>آخر اختبار</dt>
            <dd>{String(webhook?.["lastTestAt"] ?? "لم يثبت اختبار")}</dd>
            <dt>سجل الأخطاء</dt>
            <dd>
              {webhook?.["reason"]
                ? "الإعداد غير متحقق؛ راجع الصلاحيات والإعداد اليدوي."
                : "لا يوجد خطأ محفوظ"}
            </dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={p.disabled || !p.organization}
              onClick={() =>
                void p.run(async () => {
                  if (
                    !(await ask(
                      `اعتماد إدارة Webhook بهذا الاتصال فقط لمدة ${span} ثم إعداده لدى وافق؟`,
                    ))
                  )
                    return null;
                  await approve({
                    data: {
                      ...base,
                      revision: p.revision,
                      organization: p.organization,
                      resources: [
                        ...new Set(["organizations", "oauth", ...selectedResources, "webhooks"]),
                      ],
                      duration,
                    },
                  });
                  const r = await setup({ data: { ...base, action: "setup" } });
                  if (r.manual) setManual(true);
                  return r.message;
                })
              }
            >
              إعداد Webhook
            </Button>
            <Button
              variant="outline"
              disabled={p.disabled || !webhook?.["id"]}
              onClick={() =>
                void p.run(async () => (await setup({ data: { ...base, action: "test" } })).message)
              }
            >
              اختبار Webhook
            </Button>
            <Button variant="outline" disabled={p.disabled} onClick={() => setManual((v) => !v)}>
              الإعداد اليدوي
            </Button>
          </div>
          {manual && (
            <div className="mt-3 space-y-3 rounded-lg border p-3">
              <p className="text-sm">
                في وافق افتح إعدادات المطور ثم Webhooks؛ ولـOAuth افتح تبويب Webhooks في بوابة
                المطور. سجّل رابط الاستقبال أعلاه والأحداث المطلوبة، ثم انسخ سر التوقيع الذي يصدره
                وافق. لا يلزم استبدال المفتاح المقيد بمفتاح كامل الصلاحيات.
              </p>
              <WafeqDetailPanel title="الإعدادات المتقدمة">
                <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (p.disabled) return;
                    void p.run(async () => {
                      try {
                        await manualSave({
                          data: { ...base, revision: p.revision, secret },
                        });
                        return "حُفظ سر وافق مشفرًا؛ تغير إصدار الاتصال ويلزم تصريح قراءة جديد.";
                      } finally {
                        setSecret("");
                      }
                    });
                  }}
                >
                  <label className="grid gap-1 text-sm">
                    سر توقيع Webhook
                    <Input
                      type="password"
                      autoComplete="new-password"
                      dir="ltr"
                      required
                      value={secret}
                      onChange={(e) => setSecret(e.target.value)}
                      disabled={p.disabled}
                    />
                  </label>
                  <Button type="submit" disabled={p.disabled || !secret}>
                    حفظ سر التوقيع
                  </Button>
                </form>
              </WafeqDetailPanel>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
