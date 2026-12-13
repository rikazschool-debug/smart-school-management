import { z } from "zod";
import type { Algorithm, Quality } from "./catalog";
const finite = z.number().finite();
export const simulationSchema = z.object({
  fixed: finite.min(0).max(1e12), price: finite.min(0).max(1e9), variable: finite.min(0).max(1e9),
  capacity: z.number().int().min(1).max(1_000_000), seed: z.number().int().min(0).max(2147483647),
}).strict();
export const forecastSchema = z.object({ series: z.array(finite.min(-1e12).max(1e12)).min(6).max(50_000), seed: z.number().int().min(0).max(2147483647) }).strict();
export const studySchema = z.object({
  title: z.string().trim().min(3).max(160), problem: z.string().trim().min(3).max(2000), goal: z.string().trim().min(3).max(2000),
  template: z.number().int().min(0).max(16), start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  assumptions: z.string().max(4000), missing: z.string().max(4000), alternatives: z.array(z.object({ name: z.string().trim().min(1).max(160), weight: finite.min(0).max(1) })).min(1).max(20),
}).strict().refine(x => x.end >= x.start, "نهاية الفترة تسبق بدايتها").refine(x => x.alternatives.some(a => a.name === "لا تغيير"), "بديل لا تغيير إلزامي").refine(x => Math.abs(x.alternatives.reduce((s,a)=>s+a.weight,0)-1)<1e-8, "مجموع الأوزان يجب أن يساوي واحدًا");
export function canRecommend(quality: Quality, provenance: string): boolean { return quality === "qualified" && provenance === "actual"; }
export function explain(code: Algorithm, result: Record<string, unknown>, at: string): string[] {
  const synthetic = result["provenance"] === "synthetic";
  const status = String(result["quality"] ?? "missing");
  return [
    synthetic ? "تجربة اصطناعية معزولة — ليست توقعًا فعليًا للمدرسة ولا تغير الرسوم أو الأرصدة." : "قراءة مجمعة من المصدر الرسمي ضمن المدرسة والسنة المحددتين؛ مصدر السجلات غير محسوم ما لم يوثق.",
    `المصدر: ${String(result["source"] ?? "غير متاح")} · جودة البيانات: ${status}`,
    code === "occupancy" ? "طريقة الحساب: الطلاب المسكنون ÷ الطاقة الاستيعابية × 100؛ السعة المفقودة لا تعامل كصفر." : code === "data_completeness" ? "طريقة الحساب: الحقول المكتملة ÷ جميع الحقول المطلوبة؛ لا تُعرض بيانات الطلاب الفردية." : code === "break_even" ? "نقطة التعادل = سقف (التكلفة الثابتة ÷ (السعر − التكلفة المتغيرة)). مساهمة غير موجبة تمنع النتيجة." : "انحدار خطي محلي مقابل خط أساس آخر قيمة؛ MAE خارج التدريب وفاصل تجريبي من أخطاء التحقق، وليس ضمانًا إحصائيًا.",
    `تاريخ التشغيل: ${at} · صلاحية العرض: إعادة التحقق من التفويض وجودة المصدر عند الفتح أو التصدير.`,
    "لا توصية تشغيلية تلقائية؛ الاعتماد البشري لا يصدر حوالة أو سندًا أو تكليفًا.",
  ];
}
