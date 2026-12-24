import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteShell } from "@/components/site/shell";
import { useT } from "@/i18n";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "سياسة الخصوصية — ركاز" },
      {
        name: "description",
        content:
          "ما البيانات التي يجمعها تطبيق ومنصة ركاز، ولماذا، ومع من تُشارك، وكيف تطلب الوصول إليها أو حذفها.",
      },
      { property: "og:title", content: "سياسة الخصوصية — ركاز" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Privacy,
});

/** بريد التواصل المعروض في السياسة. غيّره من هنا فقط. */
const CONTACT_EMAIL = "info@rikazschool.com";

const H = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-3 mt-10 font-display text-2xl">{children}</h2>
);
const L = ({ items }: { items: string[] }) => (
  <ul className="list-disc space-y-2 ps-6 text-muted-foreground">
    {items.map((i) => (
      <li key={i}>{i}</li>
    ))}
  </ul>
);

function Privacy() {
  const t = useT();
  return (
    <SiteShell>
      <article className="mx-auto max-w-3xl px-6 pb-16 pt-16 leading-relaxed">
        <h1 className="font-display text-4xl">{t("w28.1549")}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{t("w28.2340")}</p>

        <H>{t("w28.2341")}</H>
        <p className="text-muted-foreground">{t("w28.2342")}</p>

        <H>{t("w28.2343")}</H>
        <L
          items={[
            t("w28.2344"),
            t("w28.2345"),
            t("w28.2346"),
            t("w28.2347"),
            t("w28.2348"),
            t("w28.2349"),
            t("w28.2379"),
          ]}
        />

        <H>{t("w28.2350")}</H>
        <p className="text-muted-foreground">{t("w28.2351")}</p>

        <H>{t("w28.2352")}</H>
        <p className="mb-3 text-muted-foreground">{t("w28.2353")}</p>
        <L items={[t("w28.2354"), t("w28.2355"), t("w28.2356"), t("w28.2357"), t("w28.2358")]} />

        <H>{t("w28.2359")}</H>
        <p className="text-muted-foreground">{t("w28.2360")}</p>
        <p className="mt-3 text-muted-foreground">{t("w28.2380")}</p>
        <p className="mt-3 text-muted-foreground">
          {t("w30.19")}{" "}
          <Link to="/delete-account" className="text-primary underline">
            {t("w30.20")}
          </Link>
          .
        </p>

        <H>{t("w28.584")}</H>
        <p className="text-muted-foreground">
          {t("w28.2361")}{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline" dir="ltr">
            {CONTACT_EMAIL}
          </a>
          .
        </p>

        <H>{t("w28.2362")}</H>
        <p className="text-muted-foreground">{t("w28.2363")}</p>

        <H>{t("w28.2364")}</H>
        <p className="text-muted-foreground">{t("w28.2365")}</p>

        <H>{t("w28.2366")}</H>
        <p className="text-muted-foreground">{t("w28.2367")}</p>

        <hr className="my-12" />

        <section dir="ltr" lang="en" className="text-end">
          <h2 className="mb-3 font-display text-2xl">Privacy Policy (summary in English)</h2>
          <p className="mb-3 text-muted-foreground">
            Applies to the Rikaz web platform and mobile app. Last updated: 9 December 2026. The
            Arabic text above is the full policy.
          </p>
          <ul className="list-disc space-y-2 ps-6 text-muted-foreground">
            <li>
              Data we process: account details (name, school-assigned login such as national ID,
              phone number or email, role); school records (schedules, attendance, homework, grades,
              messages, files and photos you choose to attach); your device push token and device
              name if you allow notifications; voice during in-app meetings and calls, carried to
              the participants only for the duration, and voice notes you send in chats, stored and
              shown only to the participants in that chat; student health records entered by the
              school (health conditions, allergies, medication, clinic and nurse visits), seen only
              by the school staff authorised for health records.
            </li>
            <li>
              Location: on the web, the browser asks for your location at the moment a staff member
              records an attendance check-in. In the Android app, precise location is requested only
              while the app is in use, at the moment of a check-in, and only to verify the
              attendance location; there is no background location, and location is not shared with
              third parties. Camera: used only when you attach a photo to homework or messages, or
              scan a student or school-gate QR code.
            </li>
            <li>
              Use: to run accounts and sign-in, show school records to the right people, send
              messages and notifications, hold meetings, and record staff attendance. We do not sell
              data, show ads, or use third-party analytics or trackers.
            </li>
            <li>
              Service providers: Expo and Google Firebase Cloud Messaging (push notifications),
              Agora (meetings), WhatsApp via WATI and Maqsam (codes, alerts, calls, when a school
              enables them), Google Gemini (assistant and voice features on the web), Google Fonts
              (web pages).
            </li>
            <li>
              Retention and deletion: data is kept while the school account is active and needed. To
              access, correct or delete your data or account, contact your school administration or
              the support section in the platform. You can request deletion from inside the app
              (open the Account tab and tap Request account deletion; on some accounts it sits under
              Privacy and account), which sends the request to your school administration, or by
              contacting your school or support. Student accounts have no deletion option and
              request deletion through the guardian or the school. Deletion requests are processed
              within 30 days of receipt. To request deletion, see the{" "}
              <Link to="/delete-account" className="text-primary underline">
                account deletion request page
              </Link>
              . You can switch off notifications, microphone and camera in your phone settings at
              any time.
            </li>
            <li>
              Contact:{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline">
                {CONTACT_EMAIL}
              </a>
              .
            </li>
            <li>
              Children: the app is used by students, and student accounts, including for minors, are
              created by the school and managed by the school and the guardian. We do not use
              children data for marketing, advertising or tracking.
            </li>
          </ul>
        </section>
      </article>
    </SiteShell>
  );
}
