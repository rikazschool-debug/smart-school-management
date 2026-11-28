import { createFileRoute } from "@tanstack/react-router";
import { SiteShell } from "@/components/site/shell";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "سياسة الخصوصية — ركاز" },
      { name: "description", content: "ما البيانات التي يجمعها تطبيق ومنصة ركاز، ولماذا، ومع من تُشارك، وكيف تطلب الوصول إليها أو حذفها." },
      { property: "og:title", content: "سياسة الخصوصية — ركاز" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Privacy,
});

/** بريد التواصل المعروض في السياسة. غيّره من هنا فقط. */
const CONTACT_EMAIL = "info@rikazschool.com";

const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-3 mt-10 font-display text-2xl">{children}</h2>;
const L = ({ items }: { items: string[] }) => (
  <ul className="list-disc space-y-2 ps-6 text-muted-foreground">{items.map((i) => <li key={i}>{i}</li>)}</ul>
);

function Privacy() {
  return (
    <SiteShell>
      <article className="mx-auto max-w-3xl px-6 pb-16 pt-16 leading-relaxed">
        <h1 className="font-display text-4xl">سياسة الخصوصية</h1>
        <p className="mt-3 text-sm text-muted-foreground">تسري على منصة ركاز على الويب وتطبيق ركاز للجوال. آخر تحديث: 28 نوفمبر 2026.</p>

        <H>من نحن</H>
        <p className="text-muted-foreground">ركاز نظام لإدارة المدارس والمجموعات التعليمية. تنشئ المدرسة أو المجموعة التعليمية الحسابات وتتحكم في بياناتها داخل المنصة، ونحن نشغّل المنصة لصالحها.</p>

        <H>البيانات التي نعالجها</H>
        <L items={[
          "بيانات الحساب: الاسم ووسيلة الدخول التي تحددها المدرسة (رقم الهوية للطالب، رقم الجوال لولي الأمر، البريد الإلكتروني للإدارة والموظفين) والدور داخل المدرسة.",
          "السجلات المدرسية التي تُدخلها المدرسة أو تُنشأ أثناء الاستخدام: الجداول، الحضور والغياب، الواجبات والاختبارات والنتائج، الرسائل والمحادثات، والملفات والصور التي تختار إرفاقها.",
          "رمز الإشعارات واسم الجهاز: عند السماح بالإشعارات يُسجَّل رمز جهازك في خوادمنا لنرسل إليك التنبيهات.",
          "الصوت في الاجتماعات: عند الانضمام إلى اجتماع داخل التطبيق نستخدم الميكروفون لنقل صوتك إلى المشاركين فقط أثناء الاجتماع.",
          "الموقع: في الويب فقط، عندما يسجّل موظف بصمة حضور يطلب المتصفح موقعك لحظة البصمة. لا يستخدم تطبيق الجوال الموقع حاليًا.",
          "الكاميرا والصور: لا نصل إلى الكاميرا أو المعرض إلا عندما تختار إرفاق صورة.",
        ]} />

        <H>لماذا نستخدمها</H>
        <p className="text-muted-foreground">لتشغيل الحساب وتسجيل الدخول، وعرض السجلات المدرسية لأصحابها، والتواصل بين المدرسة والطلاب وأولياء الأمور، وإرسال التنبيهات، وعقد الاجتماعات، وتسجيل حضور الموظفين. لا نبيع بياناتك، ولا نستخدمها للإعلانات، ولا نضمّن في تطبيقنا أو موقعنا أدوات تحليل أو تتبع من أطراف خارجية.</p>

        <H>الجهات التي نستعين بها</H>
        <p className="mb-3 text-muted-foreground">تصل إليها البيانات اللازمة لوظيفتها فقط:</p>
        <L items={[
          "Expo وGoogle Firebase Cloud Messaging: لتوصيل إشعارات الجوال (رمز الجهاز ونص الإشعار).",
          "Agora: لنقل الصوت والفيديو في الاجتماعات.",
          "WhatsApp عبر مزود الرسائل WATI، ومزود الاتصال الهاتفي Maqsam: لرسائل رموز الدخول والتنبيهات والاتصال، عند تفعيلها من المدرسة.",
          "Google (Gemini): لميزات المساعد الذكي والصوت في منصة الويب عند استخدامها.",
          "Google Fonts: لتحميل الخطوط في صفحات الموقع.",
        ]} />

        <H>الحفظ والحذف</H>
        <p className="text-muted-foreground">تبقى البيانات ما دام حساب المدرسة قائمًا وما دامت المدرسة تحتاجها لأغراضها التعليمية والإدارية. يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها أو حذف حسابك عبر إدارة مدرستك أو عبر قسم الدعم في المنصة. نعالج طلب الحذف خلال 30 يومًا من استلامه، ونحذف ما لا يلزم الاحتفاظ به نظامًا. يمكنك أيضًا إيقاف الإشعارات والميكروفون والكاميرا في أي وقت من إعدادات هاتفك دون أن يتعطل التطبيق.</p>

        <H>التواصل</H>
        <p className="text-muted-foreground">للاستفسارات وطلبات الاطلاع على بياناتك أو تصحيحها أو حذفها راسلنا على <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline" dir="ltr">{CONTACT_EMAIL}</a>.</p>

        <H>الأطفال</H>
        <p className="text-muted-foreground">يستخدم الطلاب، ومنهم قاصرون، حسابات تنشئها مدارسهم. لا نجمع بيانات الأطفال لأغراض تسويقية، ويدير ولي الأمر والمدرسة حساب الطالب وفق سياسة المدرسة.</p>

        <H>الأمان</H>
        <p className="text-muted-foreground">تُنقل البيانات عبر اتصال مشفّر (HTTPS)، وتتحقق الخوادم من صلاحيات كل مستخدم قبل عرض أي سجل.</p>

        <H>التغييرات</H>
        <p className="text-muted-foreground">إذا غيّرنا هذه السياسة سنحدّث التاريخ أعلاه وننشر النسخة الجديدة في هذه الصفحة.</p>

        <hr className="my-12" />

        <section dir="ltr" lang="en" className="text-left">
          <h2 className="mb-3 font-display text-2xl">Privacy Policy (summary in English)</h2>
          <p className="mb-3 text-muted-foreground">Applies to the Rikaz web platform and mobile app. Last updated: 28 November 2026. The Arabic text above is the full policy.</p>
          <ul className="list-disc space-y-2 ps-6 text-muted-foreground">
            <li>Data we process: account details (name, school-assigned login such as national ID, phone number or email, role); school records (schedules, attendance, homework, grades, messages, files and photos you choose to attach); your device push token and device name if you allow notifications; microphone audio during in-app meetings.</li>
            <li>Location: web only, at the moment a staff member records an attendance punch. The mobile app does not use location at present. Camera and photos are used only when you choose to attach a picture.</li>
            <li>Use: to run accounts and sign-in, show school records to the right people, send messages and notifications, hold meetings, and record staff attendance. We do not sell data, show ads, or use third-party analytics or trackers.</li>
            <li>Service providers: Expo and Google Firebase Cloud Messaging (push notifications), Agora (meetings), WhatsApp via WATI and Maqsam (codes, alerts, calls, when a school enables them), Google Gemini (assistant and voice features on the web), Google Fonts (web pages).</li>
            <li>Retention and deletion: data is kept while the school account is active and needed. To access, correct or delete your data or account, contact your school administration or the support section in the platform. Deletion requests are processed within 30 days of receipt. You can switch off notifications, microphone and camera in your phone settings at any time.</li>
            <li>Contact: <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline">{CONTACT_EMAIL}</a>.</li>
            <li>Children: student accounts are created and managed by their schools.</li>
          </ul>
        </section>
      </article>
    </SiteShell>
  );
}
