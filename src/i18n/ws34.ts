// Web batch 34: English for the supervision builder's new field types (checks, table, participation chart, typed
// signature), 1–5 ratings with weights and the weighted total. Keys are the Arabic text passed to tl().
import { registerDict } from "./core";

const en: Record<string, string> = {
  "إظهار تفاصيل الدعم الصفي": "Show classroom support details",
  "إتاحة النموذج للمدارس": "Form availability for schools", "الإتاحة محفوظة": "Availability saved", "المدارس التي تستخدم النموذج": "Schools using this form", "من يعبّئ النموذج": "Who fills in the form", "تعبئة": "Fill in", "مدير المدرسة": "School principal", "مدير النظام": "System manager", "رئيس القسم": "Department head", "المفوض بالاعتماد": "Approval delegate", "من يراجع النموذج": "Who reviews the form", "من يعتمد النموذج": "Who approves the form", "حفظ الإتاحة": "Save availability", "حُفظت إتاحة النموذج": "Form availability saved",
  "الوزن": "Weight", "ملاحظات": "Notes", "الإجمالي": "Total", "بندًا مقيّمًا": "items rated", "أخرى": "Other", "السبورة": "Board", "مقعد": "Seat", "إنقاص": "Decrease",
  "مجموع المشاركات": "Total participations", "طلاب شاركوا": "Students who took part", "تصفير المخطط": "Clear the chart", "الاسم": "Name", "التاريخ": "Date", "التوقيع": "Signature",
  "التوقيع هنا إقرار مكتوب بالاسم والتاريخ، وليس توقيعًا مرسومًا.": "This signature is a typed acknowledgement with name and date, not a drawn signature.",
  "خانة «أخرى» يكتبها المعبّئ": "\"Other\" box filled in by the user", "عنوان خانة «أخرى»": "Title of the \"Other\" box", "أعمدة الجدول (عمود في كل سطر)": "Table columns (one per line)",
  "صفوف المقاعد": "Seat rows", "مقاعد في كل صف": "Seats per row", "الصيغة: الرمز | النص | ما يُلاحظ | المجال | الوزن": "Format: code | text | look for | domain | weight",
  "خانة ملاحظات لكل بند": "Notes box for each item", "إظهار الإجمالي الموزون (مستويات رقمية)": "Show the weighted total (numeric levels)",
  "اختيارات متعددة": "Multiple choice", "جدول": "Table", "مخطط مشاركات الطلاب": "Student participation chart", "توقيع": "Signature", "م": "#", "عناصر التقويم": "Evaluation items",
  "محالة لخطة علاجية": "Referred to a remedial plan", "الخطة العلاجية المرتبطة:": "Linked remedial plan:", "غير متاحة لك": "not available to you", "ربط بخطة علاجية": "Link to a remedial plan", "الخطة العلاجية": "Remedial plan", "اختر الخطة العلاجية": "Choose the remedial plan", "سبب الربط": "Reason for linking", "لا توجد خطط علاجية متاحة في هذه المدرسة": "No remedial plans available in this school", "رُبطت التوصية بالخطة العلاجية": "Recommendation linked to the remedial plan", "حفظ الربط": "Save link",
  "خطة علاجية:": "Remedial plan:", "المدرسة": "School", "المعلم": "Teacher", "المشرف": "Supervisor", "الموعد": "Time", "حالة الزيارة": "Visit status", "التوصية": "Recommendation", "حالة التوصية": "Recommendation status", "رد المعلم": "Teacher reply", "الإغلاق أو الربط": "Closure or link", "التقرير الأسبوعي للإشراف": "Weekly supervision report", "أسبوع يبدأ": "Week starting", "طباعة": "Print", "لا توجد زيارات في هذا الأسبوع": "No visits this week", "الزيارات:": "Visits:", "التوصيات:": "Recommendations:", "مغلقة:": "Closed:", "محالة لخطة علاجية:": "Referred to remedial plan:", "مفتوحة:": "Open:", "التقرير الأسبوعي": "Weekly report",
};
registerDict("en", en);
