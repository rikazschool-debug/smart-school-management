import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { useSchoolPerms } from "@/lib/school-perms";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, ForbiddenState, LoadingState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { Reconciliation } from "@/components/banking/reconciliation";
import { TABS, type Tab } from "@/components/banking/reconciliation-model";
export const Route = createFileRoute("/_authenticated/app/bank-reconciliation")({
  validateSearch: (s: Record<string, unknown>): { b?: string; tab?: Tab } => ({
    ...(typeof s["b"] === "string" && s["b"] ? { b: s["b"] } : {}),
    ...(TABS.includes(s["tab"] as Tab) ? { tab: s["tab"] as Tab } : {}),
  }),
  head: () => ({
    meta: [
      { title: "المطابقة البنكية — ركاز" },
      {
        name: "description",
        content:
          "مراجعة الحركات البنكية واستيراد كشوف الحساب ومتابعة نتائج المطابقة، بصورة مستقلة عن العام الدراسي. الحركة البنكية ليست تحصيلًا.",
      },
      { property: "og:title", content: "المطابقة البنكية — ركاز" },
      {
        property: "og:description",
        content:
          "مراجعة الحركات البنكية واستيراد كشوف الحساب ومتابعة نتائج المطابقة دون الارتباط بعام دراسي.",
      },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "ar_SA" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "المطابقة البنكية — ركاز" },
      {
        name: "twitter:description",
        content:
          "استيراد ومراجعة كشوف الحساب البنكي ومتابعة المطابقة. الحركة البنكية ليست تحصيلًا.",
      },
    ],
  }),
  component: function Page() {
    const { active } = useSession();
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const owner = active?.role === "org_owner";
    const perms = useSchoolPerms(!owner ? active?.schoolId : null) as
      Record<string, boolean> | undefined;
    const schools = useQuery({
      queryKey: ["bank-recon-schools", active?.orgId],
      enabled: !!owner && !!active?.orgId,
      queryFn: async () => {
        if (!active?.orgId) return [];
        const { data, error } = await supabase
          .from("schools")
          .select("id,name")
          .eq("org_id", active.orgId)
          .order("name");
        if (error) throw error;
        return data;
      },
    });
    if (!active) return <LoadingState />;
    if (!owner && !perms) return <LoadingState />;
    if (!active.orgId) return <ForbiddenState />;
    if (
      !owner &&
      !["view", "claim_view", "match_view", "payer_view", "financial_view", "settlement_view"].some(
        (key) => perms?.[`bank_reconciliation.${key}`],
      )
    )
      return <ForbiddenState />;
    const t = search.tab ?? "overview";
    if (
      !owner &&
      (t === "claims"
        ? !perms?.["bank_reconciliation.claim_view"]
        : t === "matching"
          ? !perms?.["bank_reconciliation.match_view"]
          : t === "payers"
            ? !perms?.["bank_reconciliation.payer_view"]
            : t === "financial" || t === "operations"
              ? !perms?.["bank_reconciliation.financial_view"]
              : t === "settlement"
                ? !perms?.["bank_reconciliation.settlement_view"]
                : t === "settings" || !perms?.["bank_reconciliation.view"])
    )
      return <ForbiddenState />;
    if (owner && schools.isPending) return <LoadingState />;
    if (owner && schools.isError) return <p role="alert">تعذر تحميل المدارس؛ أعد المحاولة.</p>;
    const sid = owner
      ? (schools.data?.find((s) => s.id === (search.b ?? active.schoolId))?.id ?? null)
      : active.schoolId;
    return (
      <div dir="rtl" className="space-y-5">
        <PageHeader
          title="المطابقة البنكية"
          desc="استيراد ومراجعة كشوف الحساب البنكي — مستقلة عن العام الدراسي."
        />
        {owner ? (
          <label className="block">
            المدرسة
            <select
              className={selectCls()}
              value={sid ?? ""}
              onChange={(e) =>
                void navigate({
                  search: (previous) => ({ ...previous, b: e.target.value }),
                  replace: true,
                })
              }
            >
              <option value="">اختر المدرسة</option>
              {schools.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>{active.schoolName}</p>
        )}
        {sid ? (
          <Reconciliation
            key={`${active.key}:${sid}`}
            orgId={active.orgId!}
            schoolId={sid}
            tab={search.tab ?? "overview"}
            onTab={(tab) =>
              void navigate({
                search: (previous) => ({ ...previous, tab }),
                replace: true,
              })
            }
            canImport={!!owner || !!perms?.["bank_reconciliation.import"]}
            owner={!!owner}
          />
        ) : (
          <p>اختر مدرسة متاحة لعرض المطابقة البنكية.</p>
        )}
      </div>
    );
  },
});
