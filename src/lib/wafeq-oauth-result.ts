/** Fixed public messages only: never render provider responses or credentials. */
export const OAUTH_MESSAGES: Record<string, string> = {
  invalid_callback: "لم يصل رمز التفويض من وافق. أعد بدء OAuth من إعدادات الاتصال.",
  invalid_state:
    "تعذر مطابقة جلسة التفويض أو انتهت صلاحيتها. افتح ركاز في نافذة مستقلة ثم أعد بدء OAuth في النافذة نفسها.",
  access_denied: "أُلغي التفويض في وافق. لم يتغير الاتصال؛ يمكنك بدء OAuth مجددًا.",
  unapproved_callback:
    "عنوان العودة أو إعدادات الاتصال تغيرت. تحقق من تطابق Redirect URI ثم جدد تصريح القراءة وأعد التفويض.",
  token_failed:
    "رفض وافق استبدال رمز التفويض. تحقق من Client ID وClient Secret وتطابق Redirect URI ثم أعد OAuth.",
  token_timeout: "انتهت مهلة الاتصال بوافق أثناء استبدال الرمز. أعد بدء OAuth للحصول على رمز جديد.",
  incomplete_token: "لم يُرجع وافق رموز وصول وتحديث صالحة. أعد التفويض؛ لم يُحفظ رد غير مكتمل.",
  store_failed:
    "تعذر حفظ التفويض بأمان؛ قد يكون تصريح القراءة أو إصدار الاتصال تغير. جدد تصريح القراءة ثم أعد OAuth.",
  discovery_failed:
    "حُفظ التفويض، لكن تعذر اكتشاف المنشآت. استخدم اختبار الاتصال للقراءة لمعرفة السبب وإعادة المحاولة دون تغيير الاعتمادات.",
  no_organizations:
    "حُفظ التفويض، لكن وافق لم تُرجع أي منشأة متاحة. تأكد أنك مالك أو مدير للمنشأة المختارة وأن باقتها تشمل API، ثم أعد اختبار الاتصال دون إعادة OAuth.",
  select_organization:
    "حُفظ تفويض OAuth بأمان واكتُشفت المنشآت. اضغط اختبار الاتصال للقراءة، واختر المنشأة ثم اعتمد قراءتها وأعد الاختبار.",
  connected: "اكتمل تفويض OAuth والتحقق من هوية المنشأة. الترحيل المالي ما زال معطّلًا.",
  oauth_failed: "تعذر إكمال تفويض وافق. أعد بدء OAuth من إعدادات الاتصال.",
};
export function oauthMessage(code: unknown): string {
  return typeof code === "string" ? (OAUTH_MESSAGES[code] ?? OAUTH_MESSAGES["oauth_failed"]!) : "";
}
