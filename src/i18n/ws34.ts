// Web batch 34: English for the supervision builder's new field types (checks, table, participation chart, typed
// signature), 1–5 ratings with weights and the weighted total. Keys are the Arabic text passed to tl().
import { registerDict } from "./core";

const en: Record<string, string> = {
  "الوزن": "Weight", "ملاحظات": "Notes", "الإجمالي": "Total", "بندًا مقيّمًا": "items rated", "أخرى": "Other", "السبورة": "Board", "مقعد": "Seat", "إنقاص": "Decrease",
  "مجموع المشاركات": "Total participations", "طلاب شاركوا": "Students who took part", "تصفير المخطط": "Clear the chart", "الاسم": "Name", "التاريخ": "Date", "التوقيع": "Signature",
  "التوقيع هنا إقرار مكتوب بالاسم والتاريخ، وليس توقيعًا مرسومًا.": "This signature is a typed acknowledgement with name and date, not a drawn signature.",
  "خانة «أخرى» يكتبها المعبّئ": "\"Other\" box filled in by the user", "عنوان خانة «أخرى»": "Title of the \"Other\" box", "أعمدة الجدول (عمود في كل سطر)": "Table columns (one per line)",
  "صفوف المقاعد": "Seat rows", "مقاعد في كل صف": "Seats per row", "الصيغة: الرمز | النص | ما يُلاحظ | المجال | الوزن": "Format: code | text | look for | domain | weight",
  "خانة ملاحظات لكل بند": "Notes box for each item", "إظهار الإجمالي الموزون (مستويات رقمية)": "Show the weighted total (numeric levels)",
  "اختيارات متعددة": "Multiple choice", "جدول": "Table", "مخطط مشاركات الطلاب": "Student participation chart", "توقيع": "Signature", "م": "#", "عناصر التقويم": "Evaluation items",
};
registerDict("en", en);
