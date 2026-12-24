/** Fixed public diagnostics only; never echo SQL or provider response prose. */
const messages: Record<string, string> = {
  import_invoice_manual_required: "فواتير الاستيراد تنتظر إجراء إصدار الفواتير؛ لا تُرسل تلقائيًا.",
  payment_original_invoice_required:
    "السداد ينتظر الفاتورة الأصلية؛ استخدم إصدار الفواتير للمستحق غير المرتبط.",
  invoice_finalize_unknown:
    "بانتظار التحقق من وافق: لم يُحسم اعتماد الفاتورة؛ لا يعاد طلب الاعتماد أو السداد.",

  guardian_sales_fields_unverified:
    "لم تُرسل الفاتورة: تعذر التحقق من حقلي ولي الأمر المخصصين لفواتير البيع في وافق.",
  invoice_academic_source_unverified:
    "لم تُرسل الفاتورة: تعذر التحقق من العام والفصل الأصليين للاستحقاق.",
  operation_terminal_failure:
    "لم يُرسل طلب إلى وافق: العملية متوقفة نهائيًا بسبب رفض سابق. لا تُعد المحاولة؛ يلزم فحص الرفض السابق.",
  service_item_binding_required:
    "لم يُرسل طلب إلى وافق: لا يوجد صنف خدمة معتمد لصف الطالب في هذا العام، أو أن الصنف المرتبط لم يعد موجودًا في وافق.",
  service_item_removed:
    "لم يُرسل طلب إلى وافق: صنف الخدمة في الخريطة المحاسبية حُذف من وافق؛ حدّث ربط الخدمة أولًا.",
  service_item_unverified: "لم يُرسل طلب إلى وافق: تعذر التحقق من صنف الخدمة الآن.",
  invoice_once_approval_consumed:
    "سبق استخدام اعتماد إعادة الإرسال لهذه الفاتورة؛ أي إرسال آخر يحتاج اعتمادًا جديدًا.",
  invoice_once_attempt_exhausted: "استُنفدت إعادة الإرسال الوحيدة المعتمدة لهذه الفاتورة.",
  existing_rejected_invoice_required:
    "هذه العملية ليست الفاتورة المرفوضة المعتمدة لإعادة الإرسال، أو تغيّرت حالتها.",
  approved_invoice_scope_required:
    "إعادة الإرسال متاحة لمدير النظام على اتصال «اختبار» التجريبي فقط.",
  invoice_absence_unproven: "تعذر التأكد من عدم وجود الفاتورة في وافق؛ لم يتغير شيء.",
  fresh_invoice_absence_proof_required: "تعذر التأكد من عدم وجود الفاتورة في وافق؛ لم يتغير شيء.",
  invoice_already_exists: "توجد فاتورة بهذا المرجع في وافق؛ لن تُرسل مرة أخرى.",
  invoice_source_or_mapping_changed:
    "تغيّرت بيانات المستحق أو الخرائط المحاسبية بعد الرفض؛ لم يتغير شيء.",
  approved_invoice_payload_required:
    "الفاتورة الجديدة تختلف عن المرفوضة في غير صنف الخدمة؛ لم يتغير شيء.",
  approved_service_item_required:
    "صنف الخدمة الجديد ليس الصنف المعتمد لصف الطالبة أو لم يعد موجودًا في وافق.",
  dependencies_incomplete:
    "لم يُرسل السداد: الفاتورة المستحقة غير مرتبطة أو لم يكتمل تحققها في وافق.",
  invoice_dependency_unresolved: "السداد ينتظر ربط الفاتورة المستحقة؛ لم يُرسل سند.",
  dependency_official_id_missing: "لم يُرسل السداد: معرف الفاتورة الفعلي غير متحقق.",
  payment_issued_invoice_required:
    "لم يُرسل السداد: يجب أن تكون الفاتورة صادرة ومرتبطة بالطالب نفسه في وافق.",
  payment_exceeds_invoice_balance:
    "لم يُرسل السداد: التخصيص يتجاوز الرصيد المستحق الحالي للفاتورة.",
  existing_payment_requires_readonly_reconciliation:
    "يوجد سند للمرجع نفسه في وافق؛ يلزم استرجاعه بالقراءة دون إصدار سند آخر.",
  complete_payment_search_required:
    "تعذر إكمال البحث عن السندات السابقة؛ لا يمكن السماح بإرسال جديد.",
  accountant_approval_required: "الحوالة البنكية تنتظر اعتماد المحاسب؛ لم يُرسل سند.",
  bank_matching_approval_required:
    "الحوالة المرتبطة بكشف البنك تنتظر اعتماد المطابقة؛ لم يُرسل سند.",
  source_or_mapping_changed:
    "تغير المصدر أو الربط بعد المعاينة؛ لم يُرسل السداد. أعد قراءة المعاينة.",
  payment_source_mismatch:
    "مبلغ السداد أو تاريخه أو مرجعه لا يطابق العملية المحفوظة؛ لم يُرسل سند.",
  payment_account_mismatch: "حساب القبض لا يطابق المنفذ المسجل للعملية؛ لم يُرسل سند.",
  payment_contact_mismatch: "تعذر إثبات جهة اتصال الطالب للسداد؛ لم يُرسل سند.",
  payment_allocation_mismatch: "تخصيصات السداد لا تطابق العملية المحفوظة؛ لم يُرسل سند.",
  payment_currency_mismatch: "عملة السداد لا تطابق الفاتورة؛ لم يُرسل سند.",
  payment_date_required: "تاريخ السداد الفعلي غير مكتمل؛ لم يُرسل سند.",
  scoped_test_operation_required: "العملية خارج نطاق التنفيذ التجريبي المصرح به؛ لم يُرسل سند.",
  policy_or_dependency_missing:
    "العملية تنتظر اكتمال اعتماد إعداداتها أو ارتباط الفاتورة؛ لم يُرسل سند.",
  operation_not_claimable:
    "العملية منفذة أو قيد التنفيذ أو بانتظار موعد إعادة المحاولة؛ لم يُرسل طلب جديد.",
  collection_reversed: "السداد معكوس؛ لا يجوز إصدار سند له.",
  already_accounted: "السداد مرتبط محاسبيًا بالفعل؛ لا يجوز إصدار سند ثانٍ.",
  provider_rejected:
    "رفضت وافق الطلب؛ حُفظت تفاصيل الرفض الآمنة للمراجعة، ولا يُعاد الإرسال تلقائيًا.",
  readback_not_proven:
    "لم يثبت سند القبض وقيده بعد القراءة من وافق؛ تبقى النتيجة غير مؤكدة ولا يُعاد الإرسال.",
  recovery_not_proven: "لم يمكن استرجاع سند مطابق وحيد؛ لا يُعاد إنشاء السند.",
  ambiguous_write: "لم تؤكد وافق نتيجة الإرسال؛ يجب الاسترجاع بالقراءة فقط قبل أي إجراء آخر.",
  response_lost: "انقطع الرد قبل تأكيد النتيجة؛ لا يُكرر الإرسال ويُفحص السند بالقراءة فقط.",
  document_conflict: "رفضت وافق مستندًا متعارضًا؛ يلزم فحص الموجود دون إعادة إنشاء.",
  invalid_contract: "بيانات المستند لا تستوفي واجهة وافق المعتمدة؛ لم يُرسل مستند.",
  rate_limited: "أوقفت وافق الطلب مؤقتًا بسبب حد الطلبات؛ حُفظ موعد إعادة المحاولة الآمنة.",
  financial_posting_disabled: "الترحيل المالي العام غير مفعّل؛ لم يُرسل مستند.",
};
export function wafeqOperationError(code: string) {
  return (
    messages[code] ?? "تعذر الإجراء؛ تحقق من المصدر والصلاحيات وحالة العملية قبل إعادة المحاولة."
  );
}
export function safeWafeqOperationCode(message: string) {
  return Object.hasOwn(messages, message) ? message : "wafeq_operation_failed";
}
