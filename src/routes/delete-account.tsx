import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteShell } from "@/components/site/shell";
import { useT } from "@/i18n";

export const Route = createFileRoute("/delete-account")({
  head: () => ({
    meta: [
      { title: "طلب حذف الحساب — ركاز" },
      {
        name: "description",
        content: "كيف تطلب حذف حسابك وبياناتك الشخصية من منصة وتطبيق ركاز، ومدة المعالجة.",
      },
      { property: "og:title", content: "طلب حذف الحساب — ركاز" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: DeleteAccount,
});

/** بريد الدعم ومدة المعالجة: نفس القيم المعلنة في تطبيق الجوال (accountDeletion.ts). */
const SUPPORT_EMAIL = "info@rikazschool.com";

const H = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-3 mt-10 font-display text-2xl">{children}</h2>
);

function DeleteAccount() {
  const t = useT();
  return (
    <SiteShell>
      <article className="mx-auto max-w-3xl px-6 pb-16 pt-16 leading-relaxed">
        <h1 className="font-display text-4xl">{t("w30.0")}</h1>
        <p className="mt-4 text-muted-foreground">{t("w30.1")}</p>

        <H>{t("w30.2")}</H>
        <ol className="list-decimal space-y-2 ps-6 text-muted-foreground">
          <li>{t("w30.3")}</li>
          <li>{t("w30.4")}</li>
          <li>{t("w30.5")}</li>
        </ol>

        <H>{t("w30.6")}</H>
        <p className="mb-3 text-muted-foreground">
          {t("w30.7")}{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary underline" dir="ltr">
            {SUPPORT_EMAIL}
          </a>
          . {t("w30.8")}
        </p>
        <ul className="list-disc space-y-2 ps-6 text-muted-foreground">
          <li>{t("w30.9")}</li>
          <li>{t("w30.10")}</li>
          <li>{t("w30.11")}</li>
        </ul>
        <p className="mt-3 text-muted-foreground">{t("w30.12")}</p>

        <H>{t("w30.13")}</H>
        <p className="text-muted-foreground">{t("w30.14")}</p>
        <p className="mt-3 text-muted-foreground">{t("w30.15")}</p>
        <p className="mt-8 text-muted-foreground">
          {t("w30.16")}{" "}
          <Link to="/privacy" className="text-primary underline">
            {t("w30.17")}
          </Link>
          .
        </p>
      </article>
    </SiteShell>
  );
}
