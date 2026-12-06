import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/states";
import { ContinuationTransport } from "@/components/family/continuation-transport";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/transport")({
  head: () => ({ meta: [{ title: "رغبات المواصلات — ركاز" }, { name: "description", content: "رغبات المواصلات للعام الجديد وتأكيد الاشتراكات بعد اعتماد قيد الطالب." }, { property: "og:title", content: "رغبات المواصلات — ركاز" }, { property: "og:description", content: "متابعة رغبات الأسرة وتسكين الاشتراكات ضمن صلاحيات المدرسة." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: () => {
  const t = useT();
  return (
    <>
      <PageHeader title={t("ws22.rt.operations.5")} />
      <ContinuationTransport />
    </>
  );
},
});
