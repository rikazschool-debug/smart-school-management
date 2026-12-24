// Web batch 35: «أجهزة البصمة» as a connected service inside «التكاملات وواجهات API». Keys are w35.<name>.
import { registerDict } from "./core";

const ar: Record<string, string> = {
  "w35.fp": "أجهزة البصمة",
  "w35.fp.d":
    "ربط أجهزة الحضور والانصراف: جسر ADMS أو الدفع المباشر من الجهاز. السجلات والتقارير تبقى في الموارد البشرية.",
  "w35.method": "طريقة الربط",
  "w35.method.d":
    "اختر الطريقة التي تستقبل بها ركاز حركات الجهاز. الطريقتان مدعومتان، والجسر هو الأساس.",
  "w35.m.adms": "جسر ADMS (العقد ١)",
  "w35.m.adms.d":
    "الجسر الخارجي يملك المؤسسات والمواقع والأجهزة، وركاز تربط مواقعه وتحفظ الحركات_RAW.",
  "w35.m.legacy": "الدفع المباشر من الأجهزة",
  "w35.m.legacy.d": "كل جهاز يرسل حركاته موقعة بمفتاحه مباشرة إلى عنوان الاستقبال دون وسيط.",
  "w35.status": "حالة الربط",
  "w35.registry": "مفتاح السجل:",
  "w35.ingest": "مفاتيح الاستقبال المفعلة:",
  "w35.intake": "استقبال الحركات:",
  "w35.processing": "معالجة الحضور:",
  "w35.host": "خادم الجسر:",
  "w35.sites": "المواقع المرتبطة:",
  "w35.devices": "الأجهزة:",
  "w35.lastSync": "آخر مزامنة:",
  "w35.lastEvent": "آخر حركة مستلمة:",
  "w35.lastError": "آخر خطأ:",
  "w35.recv": "عنوان استقبال الحركات:",
  "w35.open": "فتح لوحة الجسر",
  "w35.openNote": "المؤسسات والمواقع والأجهزة تُدار في لوحة الجسر؛ هنا تُربط وتُراجع فقط.",
  "w35.notInstalled": "لا يوجد ربط أجهزة بصمة في هذه البيئة بعد: جداول الجسر غير مثبتة.",
  "w35.forbidden":
    "لا تملك صلاحية إدارة ربط أجهزة البصمة. تُمنح من صلاحية إعدادات الحضور في الموارد البشرية.",
  "w35.hrLink": "إدارة التكامل",
  "w35.hrLinkNote":
    "إدارة الربط انتقلت إلى «التكاملات وواجهات API ← الخدمات المتصلة». سجلات الحضور والانصراف والتقارير تبقى هنا.",
  "w35.legacyTitle": "أجهزة الدفع المباشر",
  "w35.legacyEmpty": "لا يوجد جهاز دفع مباشر مربوط بعد.",
  "w35.legacyLast": "آخر حركة مستلمة من أحد الأجهزة:",
  "w35.saved": "محفوظ",
  "w35.missing": "غير محفوظ",
  "w35.on": "مفعلة",
  "w35.off": "غير مفعلة",
  "w35.none": "لا يوجد",
  "w35.loadError": "تعذّر قراءة حالة ربط أجهزة البصمة",
  "w35.keyNote":
    "تُعرض قيمة المفتاح مرة واحدة عند إنشائه أو تغييره فقط؛ لا تُعرض مرة أخرى ولا تظهر في أي سجل.",
};
const en: Record<string, string> = {
  "w35.fp": "Fingerprint devices",
  "w35.fp.d":
    "Attendance device links: the ADMS bridge or direct device push. Records and reports stay in HR.",
  "w35.method": "Link method",
  "w35.method.d":
    "Choose how Rikaz receives punches from the device. Both methods are supported; the bridge is the primary one.",
  "w35.m.adms": "ADMS bridge (contract v1)",
  "w35.m.adms.d":
    "The external bridge owns organisations, sites and devices; Rikaz links its sites and stores raw punches.",
  "w35.m.legacy": "Direct device push",
  "w35.m.legacy.d":
    "Each device signs and sends its punches straight to the receiver address with its own key.",
  "w35.status": "Link status",
  "w35.registry": "Registry key:",
  "w35.ingest": "Enabled receiver keys:",
  "w35.intake": "Punch receiver:",
  "w35.processing": "Attendance processing:",
  "w35.host": "Bridge server:",
  "w35.sites": "Linked sites:",
  "w35.devices": "Devices:",
  "w35.lastSync": "Last sync:",
  "w35.lastEvent": "Last punch received:",
  "w35.lastError": "Last error:",
  "w35.recv": "Punch receiver address:",
  "w35.open": "Open the bridge panel",
  "w35.openNote":
    "Organisations, sites and devices are managed in the bridge panel; here they are only linked and reviewed.",
  "w35.notInstalled":
    "There is no fingerprint-device link in this environment yet: the bridge schema is not installed.",
  "w35.forbidden":
    "You may not manage the fingerprint-device link. It comes from the HR attendance settings permission.",
  "w35.hrLink": "Manage integration",
  "w35.hrLinkNote":
    "Link management moved to «Integrations & API → Connected services». Attendance records and reports stay here.",
  "w35.legacyTitle": "Direct-push devices",
  "w35.legacyEmpty": "No direct-push device is linked yet.",
  "w35.legacyLast": "Last punch received from a device:",
  "w35.saved": "Saved",
  "w35.missing": "Not saved",
  "w35.on": "Enabled",
  "w35.off": "Disabled",
  "w35.none": "None",
  "w35.loadError": "Could not read the fingerprint-device link status",
  "w35.keyNote":
    "A key value is shown once when it is created or rotated; it is never shown again and never appears in any log.",
};

registerDict("ar", ar);
registerDict("en", en);
