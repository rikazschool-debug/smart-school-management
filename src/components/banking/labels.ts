// Arabic labels and error wording for the banking admin section. Server messages are mapped, never shown raw.
export const ACCOUNT_STATUS: Record<string, string> = {
  not_connected: "غير مربوط",
  pending: "بانتظار الربط",
  connected: "مربوط إلكترونيًا",
  error: "خطأ في الربط",
  disabled: "موقوف",
};
export const CONN_STATUS: Record<string, string> = {
  awaiting_bank: "بانتظار بيانات البنك",
  disabled: "موقوف",
  configured: "مكتمل — لم يُختبر",
  verified: "متحقق — غير مفعّل",
  active: "يعمل",
  error: "فشل الاختبار",
  suspended: "موقوف طارئًا",
};
export const AUTH_METHODS: Record<string, string> = {
  snb_rsa_mtls: "الأهلي — Client ID/Secret + RSA + mTLS",
  oauth2_client_credentials: "OAuth 2.0 (Client Credentials)",
  api_key: "مفتاح API",
  hmac_signature: "توقيع HMAC",
  basic: "اسم مستخدم وكلمة مرور",
  sftp_key: "مفتاح SFTP",
  file_only: "ملفات كشف فقط",
};
export const AUTH_BY_KIND: Record<string, string[]> = {
  api: ["oauth2_client_credentials", "api_key", "hmac_signature", "basic"],
  mock: ["oauth2_client_credentials", "api_key", "hmac_signature", "basic"],
  sftp: ["sftp_key"],
  file: ["file_only"],
};
export const SECRET_LABELS: Record<string, string> = {
  signing_certificate: "شهادة توقيع RSA",
  signing_private_key: "مفتاح توقيع RSA",
  bank_client_certificate: "شهادة عميل البنك المرسل للإشعارات",
  client_id: "Client ID / اسم المستخدم",
  client_secret: "Client Secret",
  api_key: "مفتاح API",
  hmac_key: "مفتاح توقيع HMAC",
  basic_password: "كلمة المرور",
  sftp_key: "مفتاح SFTP الخاص",
  certificate: "الشهادة الرقمية (PEM)",
  private_key: "المفتاح الخاص للشهادة (PEM)",
  ca_bundle: "سلسلة الثقة لخادم البنك",
  notify_key: "مفتاح التحقق من الإشعارات",
};
export const PEM_SECRETS = [
  "certificate",
  "private_key",
  "ca_bundle",
  "sftp_key",
  "signing_certificate",
  "signing_private_key",
  "bank_client_certificate",
];
export const REQUIREMENT_LABELS: Record<string, string> = {
  snb_profile: "إعداد بروتوكول الأهلي",
  snb_evidence: "بيانات وتأكيدات عقد البنك",
  snb_accounts: "الحسابات المرتبطة",
  snb_inbound_ips: "عناوين البنك الأساسية والاحتياطية",
  api_url: "عنوان API",
  token_url: "عنوان إصدار الرمز (Token URL)",
  sftp_host: "خادم SFTP",
  certificate_expired: "الشهادة منتهية",
};
export const requirementLabel = (r: string) =>
  r.startsWith("secret:") ? (SECRET_LABELS[r.slice(7)] ?? r) : (REQUIREMENT_LABELS[r] ?? r);
export const TEST_CODES: Record<string, string> = {
  ok: "نجح الاختبار",
  incomplete: "الإعدادات غير مكتملة",
  adapter_pending: "بانتظار محوّل البنك الرسمي — لم يُتصل بالبنك",
  auth_failed: "فشلت المصادقة",
  unavailable: "البنك غير متاح",
  certificate_rejected: "رُفضت الشهادة",
  certificate_expired: "الشهادة منتهية",
  environment_refused: "هذا الخادم لا يخدم بيئة هذا الاتصال",
  stale: "تغيرت الإعدادات أثناء الاختبار",
  adapter_error: "خطأ في المحوّل",
};
export const SETUP_STATUS: Record<string, string> = {
  awaiting_bank: "بانتظار بيانات البنك",
  configured: "مُعد",
  not_required: "غير مطلوب",
  requested: "تم الطلب",
  approved: "معتمد",
};
TEST_CODES["snb_simulator_ok"] = "نجح اختبار بروتوكول الأهلي عبر المحاكي المعزول";
TEST_CODES["snb_uat_ok"] = "نجح اختبار قراءة الأهلي UAT";
export const INTEGRATIONS: Record<string, string> = {
  api: "واجهة API",
  file: "استيراد كشف",
  webhook: "إشعارات فورية",
  sftp: "نقل ملفات SFTP",
};
export const KINDS: Record<string, string> = {
  api: "واجهة API",
  sftp: "SFTP",
  file: "ملفات كشف",
  mock: "محاكاة",
};
export const LEGACY_STATUS: Record<string, string> = {
  ready: "جاهز للترحيل",
  migrated: "تم ترحيله",
  incomplete: "بانتظار استكمال البيانات",
  invalid: "آيبان غير صالح",
  duplicate: "مكرر في الحسابات",
  unknown_bank: "البنك غير محدد",
};
export const ACTIONS: Record<string, string> = {
  insert: "إضافة",
  update: "تعديل",
  bank_save: "حفظ بنك",
  bank_delete: "حذف بنك",
  account_save: "حفظ حساب",
  account_activate: "تفعيل حساب",
  account_deactivate: "إيقاف حساب",
  account_delete: "حذف حساب",
  connection_save: "حفظ إعدادات اتصال",
  legacy_migrate: "ترحيل حساب قديم",
  legacy_migrate_result: "نتيجة الترحيل",
  conflict: "تعارض حركة",
  logo_update: "تحديث شعار البنك",
  import_begin: "بدء استيراد",
  import_complete: "اكتمال استيراد",
  import_failed: "فشل استيراد",
  template_save: "حفظ قالب استيراد",
  test_path_set: "حفظ ربط الاختبار المالي",
};
export const ENTITIES: Record<string, string> = {
  banks: "البنوك",
  bank_accounts: "الحسابات",
  account: "الحسابات",
  bank_connections: "الاتصالات",
  legacy: "الترحيل",
  bank_transactions: "الحركات",
};

const ERRORS: [RegExp, string][] = [
  [/production connections are configured only/i, "اتصالات الإنتاج تُضبط على خادم الإنتاج فقط."],
  [
    /keeps its bank, group and environment/i,
    "لا يمكن تغيير بنك الاتصال أو بيئته بعد إنشائه؛ أنشئ اتصالًا منفصلًا للبيئة الأخرى.",
  ],
  [/enabled only after a passed test/i, "لا يُفعَّل الاتصال إلا بعد نجاح اختبار إعداداته الحالية."],
  [
    /activation needs the official bank adapter/i,
    "التفعيل يتطلب محوّل البنك الرسمي المبني من وثائقه.",
  ],
  [/connections are halted/i, "الاتصالات البنكية موقوفة طارئًا."],
  [/suspension reason is required/i, "اكتب سبب الإيقاف الطارئ."],
  [/IP range .* is private or too broad/i, "نطاق IP خاص أو واسع جدًا؛ استخدم عناوين عامة محددة."],
  [/invalid IP address/i, "عنوان IP غير صالح."],
  [/ticket invalid or expired/i, "انتهت صلاحية العملية؛ أعد المحاولة."],
  [/bank_connections_name_env_uq/i, "يوجد اتصال بنفس الاسم لهذا البنك في هذه البيئة."],
  [/bank_connections_auth_kind_check/i, "طريقة المصادقة لا تناسب نوع الاتصال."],
  [/invalid IBAN|iban_check/i, "الآيبان غير صالح. تحقق من الأرقام (24 خانة تبدأ بـ SA)."],
  [/bank_accounts_iban_uq|duplicate key.*iban/i, "هذا الآيبان مسجّل مسبقًا في حساب آخر."],
  [/banks_code_scope_uq/i, "رمز البنك مستخدم مسبقًا."],
  [/invalid account number/i, "رقم الحساب غير صالح (أرقام وحروف لاتينية فقط، 4–34 خانة)."],
  [/beneficiary required/i, "اسم المستفيد مطلوب."],
  [/names required/i, "اسم البنك بالعربية والإنجليزية مطلوب."],
  [/bank not available/i, "البنك غير متاح أو موقوف."],
  [
    /linked accounts or connections/i,
    "لا يمكن حذف بنك مرتبط بحسابات أو اتصالات. يمكنك إيقافه بدلًا من ذلك.",
  ],
  [
    /account has linked records/i,
    "لا يمكن حذف حساب مرتبط بحركات أو عمليات. يمكنك إيقافه بدلًا من ذلك.",
  ],
  [/school\/bank of an account cannot change/i, "لا يمكن تغيير مدرسة الحساب أو بنكه."],
  [/IBAN of a used account/i, "لا يمكن تغيير آيبان حساب مرتبط بحركات."],
  [
    /activation is disabled|production connections|marked active/i,
    "تفعيل الاتصال وبيئة الإنتاج غير متاحين في هذه المرحلة.",
  ],
  [/another bank or group/i, "أحد الحسابات المحددة لا يتبع هذا البنك أو المجموعة."],
  [/file already imported/i, "سبق استيراد هذا الملف للحساب المختار؛ راجع سجل الاستيراد."],
  [
    /preview expired or changed/i,
    "انتهت المعاينة أو تغيّر الملف أو الربط؛ أعد المعاينة قبل التأكيد.",
  ],
  [/simulator is preview-only/i, "المحاكي للمعاينة فقط ولا يحفظ حركات."],
  [/not allowed|42501/i, "لا تملك صلاحية هذا الإجراء."],
];
export function bankError(e: unknown): string {
  const m =
    e instanceof Error
      ? e.message
      : typeof e === "object" && e && "message" in e
        ? String((e as { message: unknown }).message)
        : String(e);
  return ERRORS.find(([re]) => re.test(m))?.[1] ?? "تعذّر تنفيذ العملية. حاول مرة أخرى.";
}
export const fmtDate = (v?: string | null) =>
  v ? new Date(v).toISOString().slice(0, 16).replace("T", " ") : "—";
