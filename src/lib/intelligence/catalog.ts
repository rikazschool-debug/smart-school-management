/** Fixed phase-two navigation, not fabricated specialist implementations. */
export const DOMAINS = [
  ["financial", "الذكاء المالي"], ["academic", "الذكاء الأكاديمي"], ["admissions", "ذكاء القبول والتسجيل"],
  ["hr", "ذكاء الموارد البشرية"], ["schedule", "الجداول الدراسية الذكية"], ["transport", "ذكاء النقل المدرسي"],
  ["marketing", "ذكاء التسويق"], ["assets", "ذكاء الصيانة والأصول"], ["procurement", "ذكاء المشتريات والمخزون"],
  ["support", "ذكاء خدمة العملاء والدعم"], ["audit", "الرقابة والتدقيق الذكي"], ["technical", "الذكاء التقني"],
  ["strategy", "التخطيط الاستراتيجي"], ["executive", "الإدارة العليا ومقارنة المدارس"], ["market", "رصد المنافسين وتحليل السوق"],
] as const;
export const TOOLS = [
  ["dashboard", "لوحة القيادة الذكية"], ["decisions", "مركز دعم اتخاذ القرار"], ["simulation", "محاكي القرارات"],
  ["pricing", "التسعير الذكي"], ["forecast", "التوقعات المستقبلية"], ["early", "الإنذار المبكر"],
  ["recommendations", "التوصيات الذكية"], ["history", "سجل القرارات"], ["followup", "متابعة تنفيذ القرارات"],
  ["impact", "قياس النتائج والأثر"], ["quality", "جودة البيانات"], ["algorithms", "إدارة الخوارزميات"],
] as const;
export const TEMPLATES = ["زيادة/تخفيض الرسوم", "زيادة الخصومات", "افتتاح مدرسة", "التوسع الجغرافي", "إضافة مرحلة", "فتح/دمج شعب", "زيادة الطاقة", "التوظيف وتوزيع HR", "زيادة الرواتب", "شراء/استئجار حافلات", "زيادة ميزانية التسويق", "شراء/استبدال الأصول", "تطوير المرافق", "خفض المصروفات", "ضعف أداء فرع", "الاستثمار والتوسع", "دراسة مخصصة"] as const;
export const DECISION_STEPS = ["إنشاء الدراسة", "المشكلة والهدف ومقياس النجاح", "النطاق والفترة والسنة", "المصادر المصرح بها", "خط الأساس", "البيانات الناقصة", "البدائل وبديل لا تغيير", "المحاكاة", "التكلفة والعائد والمخاطر", "الحساسية وعدم اليقين", "الترتيب والأوزان", "التوصية أو الامتناع", "ملاحظات المراجعة", "الاعتماد أو الإعادة", "خطة التنفيذ", "المسؤوليات والمواعيد", "عقد الأتمتة", "المتابعة", "الفعلي مقابل المتوقع", "النتائج والأثر", "الإغلاق والدروس"] as const;
export const ACTIONS = ["view", "indicators", "run", "create", "simulate", "review", "approve", "manage", "export", "stop"] as const;
export type IeAction = (typeof ACTIONS)[number];
export type Algorithm = "data_completeness" | "occupancy" | "synthetic_forecast" | "break_even";
export type Provenance = "synthetic" | "unclassified" | "actual";
export type Quality = "qualified" | "missing" | "partial" | "stale" | "forbidden" | "failed";
export type IeRun = { id: string; code: Algorithm; version: number; state: string; result: Record<string, unknown> | null; school_id: string | null; year_id: string | null; created_at: string; elapsed_ms: number | null; failure: string | null };
/** Future boundaries carry references only; there is deliberately no sender, timer or operational writer. */
export type AutomationContract = { source: "intelligence_run"; runId: string; requiresCurrentAuthorization: true; humanApprovalRequired: true; activated: false };
export type SanadContract = { language: "ar"; aggregateOnly: true; allowExternalPersonalData: false; runId: string; verifiedExplanation: string };
