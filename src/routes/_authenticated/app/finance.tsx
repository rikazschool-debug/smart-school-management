import { InvoiceRegister } from "@/components/student-finance/invoice-register";
import { channelSearch } from "@/components/student-finance/channel-workspace-state";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  AppliedDiscounts,
  TransportAccounts,
  Adjustments,
} from "@/components/student-finance/pages";
import { ReportsCatalog } from "@/components/student-finance/reports";
import { useQuery } from "@tanstack/react-query";
import { useSchoolYear } from "@/lib/workspace-year";
import { SchoolExportBrand } from "@/components/student-finance/school-brand";
import { db, type Row } from "@/components/crud-page";
import { ForbiddenState, LoadingState, PageHeader } from "@/components/states";
import { SectionLocked, useOrgSections } from "@/components/owner-portal";
import { useSession } from "@/lib/session";
import { useSchoolPerms } from "@/lib/school-perms";
import { selectCls } from "@/components/ui/native-select";
import { FinPaySettings } from "@/components/family/fin-pay-settings";
import { CashBoxes } from "@/components/student-finance/boxes";
import { OutletReport } from "@/components/student-finance/outlet-report";
import { PostingReport } from "@/components/student-finance/posting-report";
import { CollectionChannelPage } from "@/components/student-finance/channel-navigation";
import { DuesSetup } from "@/components/student-finance/dues-setup";
import { StudentAccounts } from "@/components/student-finance/student-accounts";
import { CarryForward } from "@/components/student-finance/carry";
import {
  Arrears,
  FinanceDashboard,
  BusOccupancy,
  ReceiptsList,
} from "@/components/student-finance/finance-tools";
import {
  SF_OWNER_VIEWS,
  SF_GROUPS,
  SF_VIEWS,
  SF_VIEW_LABEL,
  type SfView,
} from "@/components/student-finance/finance-shell";
import { t as tx, useT } from "@/i18n";
import { fy } from "@/components/student-finance/sf-i18n";

import { WafeqWorkspace } from "@/components/integrations/wafeq";
import { wafeqSearch, type WafeqFilters } from "@/lib/wafeq-model";
type Search = {
  inv_q?: string;
  inv_from?: string;
  inv_to?: string;
  inv_status?: string;
  inv_page?: number;
  v?: SfView;
  y?: string;
  b?: string;
  receiptYears?: string;
} & WafeqFilters &
  ReturnType<typeof channelSearch>;
export const Route = createFileRoute("/_authenticated/app/finance")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...wafeqSearch(s),
    ...Object.fromEntries(
      ["inv_q", "inv_from", "inv_to", "inv_status"]
        .filter((k) => typeof s[k] === "string")
        .map((k) => [k, s[k]]),
    ),
    ...(Number.isFinite(Number(s["inv_page"]))
      ? { inv_page: Math.max(0, Math.trunc(Number(s["inv_page"]))) }
      : {}),
    ...channelSearch(s),
    ...(typeof s["v"] === "string" && (SF_VIEWS as string[]).includes(s["v"])
      ? { v: s["v"] as SfView }
      : {}),
    ...(typeof s["y"] === "string" && s["y"] ? { y: s["y"] } : {}),
    ...(typeof s["b"] === "string" && s["b"] ? { b: s["b"] } : {}),
    ...(typeof s["receiptYears"] === "string" ? { receiptYears: s["receiptYears"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: tx("sf.669") },
      { name: "description", content: tx("sf.670") },
      { property: "og:title", content: tx("sf.671") },
      { property: "og:description", content: tx("sf.672") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const tx = useT();
  const { active } = useSession();
  const s = useOrgSections(active?.orgId ?? null);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/app/finance" });
  const schools = useQuery({
    enabled: !!active?.orgId && active.role === "org_owner",
    queryKey: ["sf-schools", active?.orgId],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id,name,is_active")
        .eq("org_id", active!.orgId!)
        .order("name");
      if (error) throw error;
      return data as Row[];
    },
  });
  const isOwner = active?.role === "org_owner";
  const perms = useSchoolPerms(!isOwner ? (active?.schoolId ?? null) : null);
  const sid = !isOwner
    ? (active?.schoolId ?? null)
    : search.b && (schools.data ?? []).some((x) => x["id"] === search.b)
      ? search.b
      : (active?.schoolId ?? String(schools.data?.[0]?.["id"] ?? "")) || null;
  const scope = useSchoolYear(search.v === "wafeq" ? null : sid, search.y);
  if (!active) return null;
  const owner = active.role === "org_owner";
  // granted staff (perm student_finance.view) use only their active branch; sf_* RPCs re-check every read/action
  if (!owner && !perms) return <LoadingState />;
  if (!owner && !(search.v === "wafeq" ? perms?.["wafeq.view"] : perms?.["student_finance.view"]))
    return <ForbiddenState />;
  const view: SfView =
    search.v && (owner || !SF_OWNER_VIEWS.includes(search.v)) ? search.v : "dashboard";
  const yearId = scope.year?.id ?? "";
  const yearName = String(scope.years.find((y) => y["id"] === yearId)?.["name"] ?? "");
  const group = (() => {
    const l = SF_GROUPS.find((g) => g.items.some((i) => i[0] === view))?.label;
    return l ? tx(l) : undefined;
  })();
  const yearless =
    view === "previous" ||
    view === "pay" ||
    view === "wafeq" ||
    view === "channels" ||
    view === "posting_report";
  let body: React.ReactNode = null;
  if (view === "wafeq")
    body = active.orgId ? (
      <WafeqWorkspace orgId={active.orgId} delegated={!owner} area="financial" />
    ) : null;
  else if (view === "previous") body = active.orgId ? <CarryForward orgId={active.orgId} /> : null;
  else if (view === "pay") body = active.orgId ? <FinPaySettings orgId={active.orgId} /> : null;
  else if (view === "channels")
    body = active.orgId ? <CollectionChannelPage orgId={active.orgId} /> : null;
  else if (!sid)
    body = (
      <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{tx("sf.674")}</p>
    );
  else if (scope.loading) body = <LoadingState />;
  else if (scope.error)
    body = <p role="alert">تعذر التحقق من الأعوام المتاحة. أعد المحاولة دون تغيير العام.</p>;
  else if (view === "receipts")
    body = (
      <ReceiptsList
        schoolId={sid}
        yearId={yearId}
        yearName={yearName}
        allYears={search.receiptYears !== "selected"}
        onAllYearsChange={(all) =>
          void navigate({
            search: (p) => ({ ...p, receiptYears: all ? "all" : "selected" }),
            replace: true,
          })
        }
      />
    );
  else if (!yearId)
    body = (
      <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{tx("sf.675")}</p>
    );
  else if (view === "invoices")
    body = <InvoiceRegister key={sid + yearId} schoolId={sid} yearId={yearId} />;
  else if (view === "dashboard")
    body = <FinanceDashboard schoolId={sid} yearId={yearId} yearName={yearName} />;
  else if (view === "accounts" || view === "collect" || view === "statements")
    body = <StudentAccounts key={view} schoolId={sid} yearId={yearId} mode={view} />;
  else if (view === "boxes") body = <CashBoxes schoolId={sid} canConfigure={owner} />;
  else if (view === "outlet_report") body = <OutletReport schoolId={sid} />;
  else if (view === "posting_report") body = <PostingReport schoolId={sid} />;
  else if (view === "arrears") body = <Arrears schoolId={sid} yearId={yearId} />;
  else if (view === "reports") body = <ReportsCatalog schoolId={sid} yearId={yearId} />;
  else if (view === "discounts") body = <AppliedDiscounts schoolId={sid} yearId={yearId} />;
  else if (view === "transport") body = <TransportAccounts schoolId={sid} yearId={yearId} />;
  else if (view === "adjustments") body = <Adjustments schoolId={sid} yearId={yearId} />;
  else if (view === "buses") body = <BusOccupancy schoolId={sid} yearId={yearId} />;
  else if (view === "pending" || view === "bulk")
    body = (
      <DuesSetup
        schoolId={sid}
        yearId={yearId}
        mode={search.dues_tab || (view === "bulk" ? "bulk" : "missing")}
      />
    );
  const ys = scope.years;
  return (
    <div className="space-y-5">
      {view !== "wafeq" && (
        <PageHeader
          eyebrow={tx("sf.380")}
          title={SF_VIEW_LABEL[view]}
          desc={`${group ? `${group} · ` : ""}${SF_VIEW_LABEL[view]}`}
        />
      )}
      <SchoolExportBrand
        schoolId={sid}
        name={
          owner
            ? String((schools.data ?? []).find((x) => x["id"] === sid)?.["name"] ?? "")
            : active.schoolName
        }
      />
      {s.isLoading ? (
        <LoadingState />
      ) : s.data?.finance?.["enabled"] === false ? (
        <SectionLocked />
      ) : (
        <>
          {!yearless && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2">
              <span className="text-sm font-semibold">{tx("sf.077")}</span>
              {!owner ? (
                <span className="rounded-full bg-secondary px-3 py-1 text-sm font-bold text-primary">
                  {active.schoolName}
                </span>
              ) : (
                <select
                  aria-label={tx("sf.077")}
                  className={selectCls("min-w-52", true)}
                  value={sid ?? ""}
                  onChange={(e) =>
                    void navigate({
                      search: (p: Search) => {
                        const { y: _y, ...rest } = p;
                        return { ...rest, b: e.target.value };
                      },
                      replace: true,
                    })
                  }
                >
                  {!sid && <option value="">{tx("sf.676")}</option>}
                  {(schools.data ?? []).map((x) => (
                    <option key={x["id"]} value={x["id"]}>
                      {x["name"]}
                      {x["is_active"] === false ? tx("sf.673") : ""}
                    </option>
                  ))}
                </select>
              )}
              {sid && ys.length > 0 && (
                <>
                  <span className="ms-2 text-sm font-semibold">{tx("sf.063")}</span>
                  {ys.length > 0 ? (
                    <select
                      aria-label={tx("sf.063")}
                      className={selectCls("min-w-44", true)}
                      value={yearId}
                      onChange={(e) => {
                        scope.select(e.target.value);
                        void navigate({
                          search: (p: Search) => ({ ...p, y: e.target.value }),
                          replace: true,
                        });
                      }}
                    >
                      {!yearId && <option value="">العام المختار غير متاح في هذا الفرع</option>}
                      {ys.map((y) => (
                        <option key={y["id"]} value={y["id"]}>
                          {fy(y["name"])}
                          {y["is_current"] ? tx("sf.016") : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="rounded-full bg-secondary px-3 py-1 text-sm font-bold text-primary">
                      {fy(yearName)}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">{tx("sf.677")}</span>
                </>
              )}
            </div>
          )}
          {body}
        </>
      )}
    </div>
  );
}
