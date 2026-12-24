import { snbProfileDraft, type SnbProfile } from "@/lib/banking/snb-profile";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";

/** Values come from enrollment, never from a sample account in the ISD. Secrets have their own server form. */
export function SnbSettings({
  value,
  onChange,
  environment = "test",
}: {
  value: Partial<SnbProfile>;
  onChange: (value: SnbProfile) => void;
  environment?: "test" | "production";
}) {
  const p = { ...snbProfileDraft(environment), ...value };
  const set = <K extends keyof SnbProfile>(k: K, v: SnbProfile[K]) => onChange({ ...p, [k]: v });
  const input = (
    k:
      | "corporateId"
      | "identifier"
      | "sender"
      | "receiver"
      | "ackSender"
      | "ackReceiver"
      | "probeFrom"
      | "probeTo",
    title: string,
    type = "text",
  ) => (
    <div className="space-y-1" key={k}>
      <Label htmlFor={`snb-${k}`}>{title}</Label>
      <Input
        id={`snb-${k}`}
        type={type}
        dir="ltr"
        value={p[k]}
        onChange={(e) => set(k, e.target.value)}
      />
    </div>
  );
  const pick = (
    k:
      | "transport"
      | "service"
      | "schema"
      | "signingPart"
      | "padding"
      | "notificationIdentity"
      | "statementIdentity"
      | "statementReversalOriginal"
      | "reversalField",
    title: string,
    choices: [string, string][],
  ) => (
    <div className="space-y-1" key={k}>
      <Label htmlFor={`snb-${k}`}>{title}</Label>
      <select
        id={`snb-${k}`}
        className={selectCls("w-full")}
        value={p[k]}
        onChange={(e) =>
          onChange({
            ...p,
            [k]: e.target.value,
            ...(k === "service" && e.target.value === "MT940" ? { schema: "isd-table" } : {}),
          })
        }
      >
        {choices.map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
  const refs: [string, string][] = [
    "TransactionReference",
    "UTIReferenceNo",
    "CorpRefNumber",
    "UniqueRefNo",
  ].map((k) => [k, k]);
  return (
    <fieldset className="space-y-3 rounded-xl border p-3 sm:col-span-2" data-testid="snb-settings">
      <legend className="px-2 font-semibold">الأهلي — ISD 7269</legend>
      <p className="text-xs text-muted-foreground">
        المصادقة: x-ibm-client-id وx-ibm-client-secret + توقيع RSA/SHA‑256 + mTLS. لا يحتاج OAuth.
        يجوز حفظ مسودة ناقصة؛ الاختبار والتفعيل يظلان مغلقين. إعداد النقل الحقيقي يحتاج اعتماد تشغيل
        مستقل ولا يُفعّل من هذه الشاشة وحدها.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {pick(
          "transport",
          "وجهة التنفيذ",
          environment === "production"
            ? [["bank-production", "إنتاج الأهلي — إعداد فقط حتى اعتماد التشغيل"]]
            : [
                ["bank-uat", "بيئة UAT المعتمدة لدى الأهلي"],
                ["simulator", "محاكي معزول فقط — لا يعمل على السحابة المتصلة"],
              ],
        )}
        {input("corporateId", "Corporate ID لدى الأهلي")}
        {pick("service", "خدمة كشف الحساب", [
          ["MT940", "MT940 — كشف يومي بتاريخ إنشاء الكشف"],
          ["MT942", "MT942 — كشف خلال اليوم"],
        ])}
        {input("identifier", "Identifier لخدمة MT940")}
        {pick("schema", "مخطط الاستجابة المعتمد من البنك", [
          ["isd-table", "أسماء الحقول حسب جدول ISD"],
          ...(p.service === "MT942"
            ? [["isd-mt942-sample", "أسماء مثال MT942"] as [string, string]]
            : []),
        ])}
        {pick("signingPart", "الجزء الموقّع حسب عينة البنك", [
          ["root-value", "قيمة الجذر فقط"],
          ["root-member", "اسم الجذر وقيمته"],
        ])}
        {pick("padding", "RSA padding المعتمد", [
          ["RSASSA-PKCS1-v1_5", "PKCS#1 v1.5 / SHA-256"],
          ["RSA-PSS", "RSA-PSS / SHA-256"],
        ])}
        {p.padding === "RSA-PSS" && (
          <div>
            <Label htmlFor="snb-salt">PSS salt length</Label>
            <Input
              id="snb-salt"
              type="number"
              min={0}
              max={64}
              value={p.pssSaltLength}
              onChange={(e) => set("pssSaltLength", Number(e.target.value))}
            />
          </div>
        )}
        <div>
          <Label htmlFor="snb-days">أقصى أيام لكل طلب حسب البنك</Label>
          <Input
            id="snb-days"
            type="number"
            min={1}
            max={93}
            value={p.maxDays}
            onChange={(e) => set("maxDays", Number(e.target.value))}
          />
        </div>
        {input("probeFrom", "اختبار قراءة الكشف — من", "date")}
        {input("probeTo", "إلى", "date")}
        {input("sender", "Sender في إشعار البنك")}
        {input("receiver", "Receiver في إشعار البنك")}
        {input("ackSender", "Sender في تأكيد الاستلام")}
        {input("ackReceiver", "Receiver في تأكيد الاستلام")}
        {pick("notificationIdentity", "معرّف الحركة في الإشعار", refs)}
        {pick("statementIdentity", "المعرّف المطابق في SWIFT", [
          ["bankReference", "مرجع البنك بعد //"],
          ["customerReference", "مرجع العميل قبل //"],
        ])}
        {pick("statementReversalOriginal", "مرجع الأصل عند العكس في SWIFT — حسب تأكيد البنك", [
          ["bankReference", "مرجع البنك بعد //"],
          ["customerReference", "مرجع العميل قبل //"],
        ])}
        {pick("reversalField", "مرجع الحركة الأصلية عند العكس", refs)}
      </div>
      <p className="text-xs text-muted-foreground">
        لا يُستخدم المبلغ أو التاريخ أو SequenceNumber كهوية حركة. لا تُعتمد اكتمالية كشف البنك
        تلقائيًا من تساوي الأرصدة. لا تنفذ هذه الخدمات تحويلًا ماليًا.
      </p>
      <div className="grid gap-2 text-sm">
        {(
          [
            [
              "specificationConfirmed",
              "أكد البنك تفعيل الخدمات والحسابات والعناوين وفق هذه الوثيقة",
            ],
            ["signingVectorConfirmed", "طابقت عينة توقيع البنك مع الجزء وpadding المختارين"],
            ["identityConfirmed", "أكد البنك تطابق هوية الحركة والعكس بين الإشعار والكشف"],
            ["notificationMtlsConfirmed", "أكد البنك mTLS وشهادة مرسل الإشعارات وحقول ACK"],
          ] as const
        ).map(([k, title]) => (
          <label key={k} className="flex gap-2">
            <input type="checkbox" checked={p[k]} onChange={(e) => set(k, e.target.checked)} />
            {title}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
