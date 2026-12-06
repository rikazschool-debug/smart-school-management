import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/states";
import { ContinuationTransport } from "@/components/family/continuation-transport";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/app/transport")({
  head: () => ({ meta: [{ title: "رغبات المواصلات — ركاز" }, { name: "description", content: "رغبات المواصلات للعام الجديد وتأكيد الاشتراكات بعد اعتماد قيد الطالب." }, { property: "og:title", content: "رغبات المواصلات — ركاز" }, { property: "og:description", content: "متابعة رغبات الأسرة وتسكين الاشتراكات ضمن صلاحيات المدرسة." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: () => {
  return (
    <>
      <PageHeader title="المواصلات" />
      <Tabs value="requests" dir="rtl" className="mb-5"><TabsList aria-label="أقسام المواصلات"><TabsTrigger value="requests">طلبات المواصلات</TabsTrigger></TabsList></Tabs>
      <ContinuationTransport />
    </>
  );
},
});
