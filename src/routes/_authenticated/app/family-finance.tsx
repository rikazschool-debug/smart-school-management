import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FamilyFinance } from "@/components/student-finance/family-finance";
import { ForbiddenState, PageHeader } from "@/components/states";
import { useSession } from "@/lib/session";
import { tl } from "@/i18n";

type Search = { c?: string };
export const Route = createFileRoute("/_authenticated/app/family-finance")({
  validateSearch: (s: Record<string, unknown>): Search =>
    typeof s["c"] === "string" && s["c"] ? { c: s["c"] } : {},
  head: () => ({
    meta: [
      { title: tl("الحسابات المالية — ركاز") },
      {
        name: "description",
        content: tl("ملخص رسوم الأسرة ورسوم كل ابن وأرصدته السابقة وسندات القبض."),
      },
      { property: "og:title", content: tl("الحسابات المالية — ركاز") },
      {
        property: "og:description",
        content: tl("ملخص رسوم الأسرة ورسوم كل ابن وأرصدته السابقة وسندات القبض."),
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
  const navigate = useNavigate({ from: "/app/family-finance" });
  if (!active) return null;
  // display only; sf_family and the detail/receipt RPCs re-check the guardian link on the server
  if (active.role !== "guardian") return <ForbiddenState />;
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={tl("ولي الأمر")}
        title={tl("الحسابات المالية")}
        desc={tl("ملخص الأسرة، ثم رسوم كل ابن ورصيده السابق وسنداته.")}
      />
      <FamilyFinance
        child={search.c ?? null}
        onChild={(id) => void navigate({ search: id ? { c: id } : {}, replace: true })}
      />
    </div>
  );
}
