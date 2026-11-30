import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/states";
import { UnderConstruction } from "@/components/owner-portal";
import { useT, tr } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app/transport")({
  head: () => ({ meta: [{ title: tr("ws22.rt.transport.1") }, { name: "description", content: tr("ws22.rt.transport.2") }, { name: "robots", content: "noindex" }] }),
  component: () => {
  const t = useT();
  return (
    <>
      <PageHeader title={t("ws22.rt.operations.5")} />
      <UnderConstruction title={t("ws22.rt.transport.3")} hint={t("ws22.rt.transport.4")} />
    </>
  );
},
});
