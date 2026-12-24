import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/states";
import { ContinuationTransport } from "@/components/family/continuation-transport";
import { PageSections } from "@/components/ui/page-sections";
import { Bus, Users, ClipboardList } from "lucide-react";
import { TransportWorkspace } from "@/components/family/transport-workspace";
import { TransportStudentAdd } from "@/components/family/transport-student-add";

export const Route = createFileRoute("/_authenticated/app/transport")({
  validateSearch: (s: Record<string, unknown>): { tab: "requests" | "buses" | "students" } => ({
    tab: s["tab"] === "buses" || s["tab"] === "students" ? s["tab"] : "requests",
  }),
  head: () => ({
    meta: [
      { title: "رغبات المواصلات — ركاز" },
      {
        name: "description",
        content: "رغبات المواصلات للعام الجديد وتأكيد الاشتراكات بعد اعتماد قيد الطالب.",
      },
      { property: "og:title", content: "رغبات المواصلات — ركاز" },
      {
        property: "og:description",
        content: "متابعة رغبات الأسرة وتسكين الاشتراكات ضمن صلاحيات المدرسة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: function TransportRoute() {
    const { tab } = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
      <>
        <PageHeader title="المواصلات" />
        <PageSections
          label="أقسام المواصلات"
          value={tab}
          className="mb-5"
          items={[
            { value: "buses", label: "الباصات", icon: Bus },
            { value: "students", label: "الطلاب المسكنون", icon: Users },
            { value: "requests", label: "طلبات الاشتراك", icon: ClipboardList },
          ]}
          onValueChange={(next) => void navigate({ search: { tab: next } })}
        />
        {tab === "students" && <TransportStudentAdd />}
        {tab === "requests" ? <ContinuationTransport /> : <TransportWorkspace tab={tab} />}
      </>
    );
  },
});
