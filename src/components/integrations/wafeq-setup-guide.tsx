import { Button } from "@/components/ui/button";
import { WafeqSection } from "./wafeq-ui";
import { setupConnectionReady } from "@/lib/wafeq-phase1";
import { approvalPresentation } from "./wafeq-workspace-context";
import type { WafeqRow } from "@/lib/wafeq-display";

export function setupGuideSteps(
  connection: WafeqRow | undefined,
  monitor: WafeqRow | undefined,
  linked: boolean | undefined,
  readiness: WafeqRow | undefined,
  failed: boolean,
  pending: boolean,
) {
  const known =
    !failed && !pending && !!readiness && typeof readiness["setup_complete"] === "boolean";
  const read = approvalPresentation(monitor, pending, failed);
  return [
    {
      label: "إنشاء الاتصال",
      done: !!connection?.["id"],
      next: "اختر البيئة وطريقة الربط ثم احفظ الحقول الآمنة.",
    },
    {
      label: "التحقق من الاتصال",
      done: setupConnectionReady(connection) && read.startsWith("ساري"),
      next: "منح تصريح القراءة والتحقق من المنشأة؛ حفظ الاتصال وحده لا يكفي.",
    },
    {
      label: "المنشأة وربط المدارس",
      done: linked === true,
      next: "راجع المدرسة وفرع وافق المقابل ثم احفظ واعتمد الربط.",
    },
    {
      label: "الإعداد المحاسبي",
      done: known && readiness["setup_complete"] === true,
      next: "افتح كل نقص في محرره الصحيح ثم عد إلى دليل الإعداد.",
    },
    {
      label: "مراجعة الجاهزية",
      done:
        linked === true &&
        known &&
        readiness["setup_complete"] === true &&
        setupConnectionReady(connection) &&
        read.startsWith("ساري"),
      next: "راجع الاتصال والقراءة والتعيينات والإرسال كحالات مستقلة.",
    },
  ];
}
export function WafeqSetupGuide({
  connection,
  monitor,
  linked,
  readiness,
  pending,
  failed,
  step,
  onStep,
  onStart,
  onManage,
  onFollowUp,
}: {
  connection?: WafeqRow | undefined;
  monitor?: WafeqRow | undefined;
  linked?: boolean | undefined;
  readiness?: WafeqRow | undefined;
  pending: boolean;
  failed: boolean;
  step: number;
  onStep: (step: number) => void;
  onStart: () => void;
  onManage: () => void;
  onFollowUp: () => void;
}) {
  const steps = setupGuideSteps(connection, monitor, linked, readiness, failed, pending);
  const next = Math.max(1, steps.findIndex((s) => !s.done) + 1);
  return (
    <WafeqSection
      title={connection ? "دليل إعداد المدرسة" : "ربط وافق"}
      description="خمس خطوات؛ الإنجاز من الحالة المحفوظة والمتحققة فقط، وليس من فتح الخطوة"
    >
      {!connection ? (
        <>
          <p className="text-sm">
            اختر اتصالًا متاحًا، أو ابدأ ربطًا جديدًا إذا لم يوجد اتصال. لا يُنشأ أي اتصال قبل تأكيد
            الحفظ.
          </p>
          <Button onClick={onStart}>ابدأ الربط</Button>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={steps.every((s) => s.done) ? onFollowUp : () => onStep(next)}>
            {steps.every((s) => s.done) ? "فتح المتابعة" : "متابعة الإعداد"}
          </Button>
          <Button variant="outline" onClick={onManage}>
            إدارة الاتصال
          </Button>
          {step > 0 && (
            <Button variant="ghost" onClick={() => onStep(0)}>
              عرض الاتصال والفروع
            </Button>
          )}
        </div>
      )}
      <ol aria-label="خطوات إعداد وافق" className="grid gap-2 sm:grid-cols-5">
        {steps.map((item, index) => (
          <li key={item.label}>
            <button
              type="button"
              aria-current={step === index + 1 ? "step" : undefined}
              disabled={!connection && index > 0}
              onClick={() => onStep(index + 1)}
              className={`min-h-20 w-full rounded-lg border p-3 text-start text-sm focus-visible:ring-2 focus-visible:ring-ring ${step === index + 1 ? "border-primary bg-secondary" : "bg-muted/20"}`}
            >
              <span className="block font-semibold">
                {index + 1}. {item.label}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {item.done
                  ? "مكتملة من البيانات"
                  : pending
                    ? "جارٍ التحقق"
                    : failed
                      ? "تعذر التحقق"
                      : "تحتاج استكمالًا"}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {step > 0 && (
        <p role="status" className="rounded-lg bg-muted/30 p-3 text-sm">
          الخطوة الحالية: {steps[step - 1]?.label} —{" "}
          {steps[step - 1]?.done
            ? "مكتملة من الحالة المحفوظة؛ انتقل للخطوة التالية أو افتح المتابعة."
            : steps[step - 1]?.next}
        </p>
      )}
      {step === 5 && (
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {[
            [
              "الاتصال",
              setupConnectionReady(connection)
                ? "تم التحقق من الاتصال"
                : connection
                  ? "تم حفظ الاتصال؛ التحقق غير مكتمل"
                  : "غير محفوظ",
            ],
            ["تصريح القراءة", approvalPresentation(monitor, pending, failed)],
            [
              "ربط المدرسة",
              linked === undefined ? "تعذر التحقق" : linked ? "متحقق" : "يحتاج استكمالًا",
            ],
            [
              "التعيينات",
              failed || !readiness || typeof readiness["setup_complete"] !== "boolean"
                ? "تعذر التحقق"
                : readiness["setup_complete"]
                  ? "مكتمل الإعداد المحاسبي"
                  : "يحتاج استكمالًا",
            ],
            [
              "الإرسال",
              connection?.["financial_posting_enabled"] === true
                ? "مفتوح ضمن النطاق المعتمد"
                : connection?.["financial_posting_enabled"] === false
                  ? "مغلق"
                  : "تعذر التحقق",
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </WafeqSection>
  );
}
