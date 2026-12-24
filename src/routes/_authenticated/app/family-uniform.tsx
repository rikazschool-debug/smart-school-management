import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FamilyUniforms } from "@/components/uniform/family";
import { ForbiddenState, PageHeader } from "@/components/states";
import { useSession } from "@/lib/session";

type Search = { c?: string; u?: string };
export const Route = createFileRoute("/_authenticated/app/family-uniform")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...(typeof search["c"] === "string" && search["c"] ? { c: search["c"] } : {}),
    ...(typeof search["u"] === "string" && search["u"] ? { u: search["u"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "زي الأبناء المدرسي — ركاز" },
      {
        name: "description",
        content: "عرض الزي المدرسي المتاح لكل ابن حسب مدرسته وعامه ومرحلته وصفه الحالي.",
      },
      { property: "og:title", content: "زي الأبناء المدرسي — ركاز" },
      {
        property: "og:description",
        content: "عرض الزي المدرسي المتاح لكل ابن حسب مدرسته وعامه ومرحلته وصفه الحالي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  const { active } = useSession();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/app/family-uniform" });
  if (!active) return null;
  if (active.role !== "guardian") return <ForbiddenState />;
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ولي الأمر"
        title="الزي المدرسي"
        desc="الزي الذي أتاحته مدرسة كل ابن حسب قيده الحالي، مع الصور ومكان الشراء المعتمد."
      />
      <FamilyUniforms
        child={search.c ?? null}
        uniform={search.u ?? null}
        onChild={(id) => void navigate({ search: { c: id }, replace: true })}
        onClearUniform={() =>
          void navigate({
            search: search.c ? { c: search.c } : {},
            replace: true,
          })
        }
      />
    </div>
  );
}
