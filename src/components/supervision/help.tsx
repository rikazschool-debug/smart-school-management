import { AlertTriangle, CheckCircle2, ChevronDown, FileCheck2 } from "lucide-react";
import type { SvSearch } from "./model";

type Guide = {
  id: string;
  title: string;
  open: SvSearch;
  openLabel: string;
  before?: string[];
  steps: string[];
  note?: string;
};

// Static, read-only guide. It explains the flow only; permissions are still decided by the server.
const GUIDES: Guide[] = [
  {
    id: "forms",
    title: "قبل أي شيء: اعتماد النماذج",
    open: { tab: "forms" },
    openLabel: "مكتبة النماذج",
    steps: [
      "افتح «مكتبة النماذج» واختر النموذج المطلوب (بطاقة متابعة، زيارة صفية، خطة…).",
      "اضغط «اعتماد للمجموعة» ليصبح نسخة خاصة بمجموعتك.",
      "إذا عدّلت النموذج يرسَل للمراجعة، ويعتمده شخص آخر غير من عدّله.",
      "بعد النشر يظهر النموذج للمشرفين، ويمكن تحديد المدارس المتاح لها.",
    ],
    note: "كل خطة أو زيارة أو سجل يُبنى على نموذج محدد. إن لم يكن النموذج معتمدًا ومنشورًا ومتاحًا لمدرستك فلن يظهر لك عند الإنشاء.",
  },
  {
    id: "assign",
    title: "تكليف المشرف",
    open: { tab: "assign" },
    openLabel: "التكليفات",
    steps: [
      "افتح «التكليفات» واختر المشرف والمدرسة.",
      "حدّد المعلمين أو المواد التي يتابعها.",
      "حدّد تاريخ البداية والنهاية ثم احفظ.",
    ],
    note: "بدون تكليف ساري لا يرى المشرف أي معلم ولا يستطيع إنشاء خطة أو زيارة.",
  },
  {
    id: "plan",
    title: "إعداد الخطة الإشرافية",
    open: { tab: "work", view: "plans" },
    openLabel: "الخطط والزيارات",
    before: ["نموذج الخطة معتمد ومتاح لمدرستك", "تكليف ساري للمشرف"],
    steps: [
      "افتح «الخطط والزيارات» ثم «الخطط» واضغط «خطة جديدة».",
      "اختر المدرسة والفترة واكتب الأهداف والأنشطة ومسؤول كل نشاط.",
      "احفظ كمسودة متى شئت، ثم اضغط «إرسال للاعتماد».",
      "يعتمدها المدير؛ لا يمكنك اعتماد خطتك بنفسك.",
      "بعد الاعتماد تصبح للقراءة فقط، والتعديل يكون بطلب «مراجعة» جديدة.",
    ],
  },
  {
    id: "visit",
    title: "جدولة زيارة وتنفيذها",
    open: { tab: "work", view: "visits" },
    openLabel: "الزيارات",
    before: ["نموذج الزيارة معتمد ومتاح لمدرستك", "المعلم ضمن تكليفك"],
    steps: [
      "من «الزيارات» اضغط «زيارة جديدة» واختر المعلم والموعد والنموذج.",
      "في يوم الزيارة افتحها واضغط «تنفيذ» لبدء تعبئة النموذج.",
      "عبّئ المؤشرات والملاحظات والتوصيات؛ يمكنك الحفظ والعودة لاحقًا.",
      "اضغط «إرسال». إن ظهرت رسالة بالنواقص فأكمل الحقول المذكورة ثم أرسل مجددًا.",
      "يطّلع المعلم على النتيجة والتوصيات ويكتب رده من حسابه.",
    ],
  },
  {
    id: "round",
    title: "جولة جديدة / متابعة لاحقة",
    open: { tab: "work", view: "visits" },
    openLabel: "الزيارات",
    steps: [
      "افتح الزيارة السابقة للمعلم وراجع التوصيات.",
      "أنشئ زيارة متابعة جديدة بنفس الطريقة.",
      "سجّل ما تحقق من التوصيات؛ ويمكن ربط خطة علاجية عند الحاجة.",
    ],
  },
  {
    id: "record",
    title: "تعبئة نموذج (سجل) مستقل",
    open: { tab: "records" },
    openLabel: "السجلات",
    before: ["النموذج منشور ومتاح لمدرستك"],
    steps: [
      "من «السجلات» اضغط «سجل جديد» واختر النموذج والمعلم.",
      "عبّئ الحقول؛ الحقول الإلزامية عليها علامة.",
      "أرسل السجل، ثم ينتظر الاعتماد إن كان النموذج يتطلب اعتمادًا.",
    ],
  },
  {
    id: "pd",
    title: "خطط التطوير المهني والبرامج",
    open: { tab: "pd" },
    openLabel: "المعلمون والتطوير",
    steps: [
      "حدّد احتياج المعلم، ويراجعه شخص غير منشئه.",
      "أنشئ خطة تطوير وأرسلها؛ يعتمدها المدير ثم يراها المعلم.",
      "سجّل حضور البرامج؛ الساعات تُحسب من الحضور الفعلي فقط.",
    ],
  },
  {
    id: "outcomes",
    title: "مخرجات التعلم",
    open: { tab: "outcomes" },
    openLabel: "مخرجات التعلم",
    steps: [
      "أضف قياسًا (اختبار في ركاز أو نتيجة خارجية).",
      "أنشئ إجراء تحسين من القياس واعتمده.",
      "بعد التنفيذ أضف قياسًا لاحقًا لنفس المادة لحساب الأثر.",
    ],
  },
  {
    id: "resources",
    title: "الموارد والنشرات",
    open: { tab: "resources" },
    openLabel: "الموارد والتقارير",
    steps: [
      "أنشئ نشرة أو موردًا وأرسله للمراجعة.",
      "يتيحه المدير في مكتبة ركاز؛ لا يتيح المنشئ مورده بنفسه.",
    ],
  },
];

const MISSING = [
  [
    "لا يظهر لي أي نموذج عند الإنشاء",
    "النموذج غير معتمد للمجموعة أو غير متاح لمدرستك — راجع مكتبة النماذج.",
  ],
  ["لا يظهر المعلم في القائمة", "المعلم ليس ضمن تكليفك أو انتهى التكليف — راجع التكليفات."],
  [
    "زر الإرسال يرفض ويعرض نواقص",
    "أكمل الحقول المذكورة في الرسالة؛ المسودة تُحفظ ناقصة لكن الإرسال يتطلب اكتمالها.",
  ],
  ["لا أستطيع الاعتماد", "لا يعتمد أحد ما كتبه بنفسه؛ يعتمده المدير أو من فُوّض بالاعتماد."],
];

export function SupervisionHelp({ go }: { go: (s: SvSearch, replace?: boolean) => void }) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-card p-4">
        <h2 className="text-lg font-bold">دليل استخدام الإشراف التربوي</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          الترتيب الصحيح: اعتماد النموذج ← التكليف ← الخطة ← الزيارة ← المتابعة. افتح أي خطوة لرؤية
          التفاصيل.
        </p>
      </div>
      <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <FileCheck2 className="mt-0.5 size-5 shrink-0" />
        <p>
          <b>مهم:</b> الخطة والزيارة والسجل تقوم كلها على نموذج محدد، ولا بد أن يكون هذا النموذج
          معتمدًا ومتاحًا لمدرستك قبل البدء.
        </p>
      </div>
      <div className="space-y-2">
        {GUIDES.map((g, i) => (
          <details key={g.id} className="group rounded-2xl border bg-card" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{g.title}</span>
              <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-3 border-t p-4 text-sm">
              {g.before && (
                <div className="rounded-xl bg-muted/50 p-3">
                  <p className="mb-1 font-semibold">قبل أن تبدأ تأكد من:</p>
                  <ul className="space-y-1">
                    {g.before.map((b) => (
                      <li key={b} className="flex gap-2">
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <ol className="list-decimal space-y-1.5 ps-5">
                {g.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {g.note && (
                <p className="flex gap-2 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  {g.note}
                </p>
              )}
              <button
                type="button"
                onClick={() => go(g.open, false)}
                className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-muted"
              >
                الانتقال إلى «{g.openLabel}»
              </button>
            </div>
          </details>
        ))}
      </div>
      <div className="rounded-2xl border bg-card p-4">
        <h3 className="mb-2 font-bold">لماذا لا أستطيع المتابعة؟ (النواقص الشائعة)</h3>
        <dl className="space-y-2 text-sm">
          {MISSING.map(([q, a]) => (
            <div key={q}>
              <dt className="font-semibold">{q}</dt>
              <dd className="text-muted-foreground">{a}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
