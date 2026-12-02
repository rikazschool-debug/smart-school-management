// Web batch 33: English for the regrouped custody / purchases / supplier / payment-request forms, the previous-balance
// side panel and the guardian «الحسابات المالية» page. Keys are the Arabic text passed to tl().
import { registerDict } from "./core";

const en: Record<string, string> = {
  "أدخل مبلغ التعزيز بقيمة أكبر من صفر": "Enter a top-up amount greater than zero", "بيانات العهدة": "Custody details", "اختر نوع العهدة": "Choose the custody type",
  "أدخل قيمة العهدة بمبلغ أكبر من صفر": "Enter a custody amount greater than zero", "راجع الحقول المحددة بالأحمر": "Check the fields marked in red",
  "الحقول المعلّمة بنجمة مطلوبة": "Fields marked with a star are required", "مستدامة: تُعزَّز دوريًا · استثنائية: لغرض محدد": "Sustainable: topped up regularly · Exceptional: for one purpose",
  "اكتب الغرض من العهدة": "Enter the purpose of the custody", "حدّد موعد التسوية": "Set the settlement date", "موعد التسوية يجب ألا يسبق اليوم": "The settlement date cannot be before today",
  "المسؤول عن العهدة": "Custody holder", "التسوية والفروع المستفيدة": "Settlement and benefiting branches", "أول تسوية": "First settlement", "طريقة التسوية": "Settlement method",
  "عدد الأيام": "Number of days", "قيمة العهدة": "Custody amount", "اختر نوع الطلب": "Choose the request type", "اختر الجهة": "Choose the party", "أدخل مبلغ البند": "Enter the line amount",
  "بيانات الطلب": "Request details", "بنود الطلب": "Request lines", "بند": "line(s)", "بند بمبلغ": "line(s) with an amount", "من": "of", "مصدر الصرف": "Paid from",
  "المورد والفاتورة": "Supplier and invoice", "الرقم الضريبي يظهر تلقائيًا بجوار المورد المختار": "The VAT number appears automatically beside the chosen supplier", "المبالغ": "Amounts",
  "معاينة — يحسب الخادم القيمة النهائية عند الحفظ": "Preview — the server computes the final value on save", "المبلغ قبل الضريبة": "Amount before VAT", "ضريبة القيمة المضافة": "VAT",
  "اختر العهدة التي يُخصم منها": "Choose the custody to deduct from", "أدخل مبلغ بند واحد على الأقل": "Enter the amount of at least one line", "المورد المسجّل سابقًا": "Previously recorded supplier",
  "البنود والمبالغ": "Lines and amounts", "تفاصيل ومرفقات": "Details and attachments", "اختر العهدة": "Choose the custody", "أدخل مبلغًا أكبر من صفر": "Enter an amount greater than zero",
  "اختر المستلم الجديد": "Choose the new holder", "العهدة والمبلغ": "Custody and amount", "العهدة": "Custody", "الرصيد قبل العملية": "Balance before", "مبلغ التسوية": "Adjustment amount",
  "الرصيد بعد العملية": "Balance after", "الرصيد قبل التعزيز": "Balance before top-up", "الرصيد بعد التعزيز": "Balance after top-up", "يُعبَّأ تلقائيًا عند اختيار المورد": "Filled automatically when a supplier is chosen",
  "اكتب اسم المورد": "Enter the supplier name", "الرقم الضريبي 15 رقمًا": "The VAT number has 15 digits", "يُولَّد تلقائيًا إذا تُرك فارغًا": "Generated automatically if left empty",
  "يظهر تلقائيًا بجوار المورد عند تسجيل المشتريات": "Shown automatically beside the supplier when recording purchases", "أرقام التواصل": "Contact numbers", "بيانات المورد": "Supplier details",
  "نوع الطلب": "Request type", "التفاصيل": "Details", "فاتورة": "invoice(s)", "الإجمالي": "Total",
  "ملخص الأسرة": "Family summary", "الأبناء": "Children", "اختر ابنًا لعرض رسومه وسنداته": "Choose a child to see his fees and receipts", "المتبقي من رسوم العام": "Remaining of this year's fees",
  "غير مهيّأة": "Not set up", "رسوم": "Fees of", "رسوم العام غير مهيّأة": "This year's fees are not set up", "دائن": "Credit", "عرض التفاصيل": "View details", "مواصلات": "Transport", "دراسة": "Tuition",
  "تفاصيل الرصي�� السابق": "Previous balance details", "تفصيل الإجمالي حسب": "Total split by", "المبلغ المعروض": "Amount shown", "مجموع البنود": "Sum of items",
  "مطابق للمبلغ المعروض": "Matches the amount shown", "يختلف عن المبلغ المعروض — حدّث الصفحة": "Differs from the amount shown — refresh the page",
  "رصيد دائن سابق (لصالح ولي الأمر)": "Previous credit (in the guardian's favour)", "لا يوجد رصيد سابق.": "No previous balance.", "غير مرتبط": "Not linked", "العودة إلى": "Back to",
  "رصيد دائن": "Credit balance", "مسدد": "Paid", "رصيد مدين": "Debit balance", "العام الأصلي": "Original year", "المبلغ الأصلي": "Original amount", "الخصم": "Discount", "المسدد": "Paid",
  "الرصيد الدائن": "Credit balance", "المتبقي": "Remaining", "السدادات والسندات": "Payments and receipts", "سند القبض": "Receipt voucher", "سند قبض": "Receipt", "ملغى": "Cancelled", "ولي الأمر": "Guardian",
  "الحسابات المالية — ركاز": "Financial accounts — Rikaz", "ملخص رسوم الأسرة ورسوم كل ابن وأرصدته السابقة وسندات القبض.": "Family fee summary, each child's fees, previous balances and receipt vouchers.",
  "غير معتمد": "Not approved", "عدم اعتماد بند": "Line not approved", "تاريخ الطلب": "Request date", "تاريخ الاعتماد": "Approval date", "عُلّم البند غير معتمد": "Line marked not approved", "اعتمد بندًا واحدًا على الأقل": "Approve at least one line", "البنود غير المعتمدة لا تدخل في المبلغ المعتمد": "Lines that are not approved are left out of the approved amount", "عدم اعتماد البند": "Do not approve line", "عدم اعتماد": "Do not approve",
  "الحسابات المالية": "Financial accounts", "ملخص الأسرة، ثم رسوم كل ابن ورصيده السابق وسنداته.": "Family summary, then each child's fees, previous balance and receipts.", "المالية": "Finance",
};
registerDict("en", en);
