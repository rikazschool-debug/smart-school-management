import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/states";
import { ContinuationTransport } from "@/components/family/continuation-transport";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TransportWorkspace } from "@/components/family/transport-workspace";
import { TransportStudentAdd } from "@/components/family/transport-student-add";

export const Route = createFileRoute("/_authenticated/app/transport")({
  validateSearch: (s: Record<string, unknown>): { tab: "requests" | "buses" | "students" } => ({ tab: s["tab"] === "buses" || s["tab"] === "students" ? s["tab"] : "requests" }),
  head: () => ({ meta: [{ title: "رغبات المواصلات — ركاز" }, { name: "description", content: "رغبات المواصلات للعام الجديد وتأكيد الاشتراكات بعد اعتماد قيد الطالب." }, { property: "og:title", content: "رغبات المواصلات — ركاز" }, { property: "og:description", content: "متابعة رغبات الأسرة وتسكين الاشتراكات ضمن صلاحيات المدرسة." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: () => {
  const { tab } = Route.useSearch(); const navigate = Route.useNavigate();
  return (
    <>
      <PageHeader title="المواصلات" />
      <TransportStudentAdd />
      <Tabs value={tab} onValueChange={(next) => void navigate({ search: { tab: next === "buses" || next === "students" ? next : "requests" } })} dir="rtl" className="mb-5"><TabsList aria-label="أقسام المواصلات" className="flex h-auto flex-wrap"><TabsTrigger value="buses">الباصات</TabsTrigger><TabsTrigger value="students">الطلاب المسكنون</TabsTrigger><TabsTrigger value="requests">طلبات الاشتراك</TabsTrigger></TabsList></Tabs>
      {tab === "requests" ? <ContinuationTransport /> : <TransportWorkspace tab={tab} />}
    </>
  );
},
});
