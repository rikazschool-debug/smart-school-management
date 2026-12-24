// Web batch 30: public account-deletion request page (/delete-account). Keys are w30.<n>.
import { registerDict } from "./core";

const ar = {
  "w30.0": "طلب حذف حساب ركاز",
  "w30.1":
    "تنشئ المدرسة حسابات ركاز لمنسوبيها وطلابها وأولياء أمورهم. يمكنك في أي وقت طلب حذف حسابك وبياناتك الشخصية، بإحدى الطريقتين التاليتين.",
  "w30.2": "الطريقة الأولى: من داخل التطبيق",
  "w30.3": "سجّل الدخول إلى تطبيق ركاز بحسابك.",
  "w30.4":
    "افتح تبويب «حسابي»، ثم اضغط «طلب حذف الحساب» (يظهر تحت قسم «الخصوصية والحساب» في بعض الحسابات).",
  "w30.5":
    "أكّد الطلب. تراجع إدارة المدرسة طلبك، وتصلك المتابعة منها أو منا. حسابات الطلاب لا تحمل خيار حذف، ويطلب الطالب الحذف عبر ولي الأمر أو المدرسة.",
  "w30.6": "الطريقة الثانية: بالبريد الإلكتروني",
  "w30.7": "إن لم تتمكن من الدخول إلى التطبيق، أو كنت ترغب في الطلب من خارجه، راسلنا على",
  "w30.8": "اكتب في عنوان الرسالة «طلب حذف الحساب»، وأرفق في نص الرسالة المعلومات التالية:",
  "w30.9": "الاسم الكامل.",
  "w30.10":
    "وسيلة الدخول المسجّلة بحسابك (رقم الهوية للطالب، أو رقم الجوال لولي الأمر، أو البريد الإلكتروني للإدارة والموظفين).",
  "w30.11": "اسم المدرسة ودورك فيها (طالب، ولي أمر، معلم، موظف أو إدارة).",
  "w30.12": "لا ترسل كلمة المرور أبدًا. قد نراسلك للتأكد من هويتك قبل تنفيذ الطلب.",
  "w30.13": "ماذا يحدث بعد الطلب",
  "w30.14":
    "نعالج طلب الحذف خلال 30 يومًا من استلامه. نحذف حسابك وبياناتك الشخصية، ونحتفظ فقط بما يلزم الاحتفاظ به نظامًا.",
  "w30.15":
    "حسابات الطلاب القاصرين تُدار عبر ولي الأمر والمدرسة، ويمكن لولي الأمر أو المدرسة تقديم الطلب نيابة عن الطالب.",
  "w30.16": "للاطلاع على تفاصيل البيانات التي نجمعها ونستخدمها، راجع",
  "w30.17": "سياسة الخصوصية",
  "w30.18": "طلب حذف الحساب وبياناته",
  "w30.19": "لطلب حذف حسابك وبياناتك، افتح",
  "w30.20": "صفحة طلب حذف الحساب",
};

const en: Record<string, string> = {
  "w30.0": "Request deletion of your Rikaz account",
  "w30.1":
    "Schools create Rikaz accounts for their staff, students and guardians. You can ask us at any time to delete your account and personal data, in either of the two ways below.",
  "w30.2": "Option 1: from inside the app",
  "w30.3": "Sign in to the Rikaz app with your account.",
  "w30.4":
    'Open the Account tab, then tap "Request account deletion" (on some accounts it sits under "Privacy and account").',
  "w30.5":
    "Confirm the request. Your school's administration reviews it, and you will hear back from them or from us. Student accounts have no deletion row; a student requests deletion through the guardian or the school.",
  "w30.6": "Option 2: by email",
  "w30.7": "If you cannot sign in to the app, or prefer to ask from outside it, write to us at",
  "w30.8":
    'Use "Account deletion request" as the subject and include the following in the message:',
  "w30.9": "Your full name.",
  "w30.10":
    "The sign-in method registered on your account (national ID for students, mobile number for guardians, email for administration and staff).",
  "w30.11":
    "Your school's name and your role there (student, guardian, teacher, staff or administration).",
  "w30.12":
    "Never send your password. We may reply to confirm your identity before we act on the request.",
  "w30.13": "What happens next",
  "w30.14":
    "We process a deletion request within 30 days of receiving it. We delete your account and personal data, and keep only what we are required by law to keep.",
  "w30.15":
    "Accounts of minor students are managed by the guardian and the school, and either of them can submit the request on the student's behalf.",
  "w30.16": "For details of the data we collect and use, see the",
  "w30.17": "Privacy Policy",
  "w30.18": "Account and data deletion request",
  "w30.19": "To request deletion of your account and data, open the",
  "w30.20": "account deletion request page",
};

registerDict("ar", ar);
registerDict("en", en);
