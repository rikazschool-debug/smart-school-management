import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Truck,
  BarChart3,
  FileSpreadsheet,
  LayoutDashboard,
  ReceiptText,
  Settings,
  Wallet,
  Inbox,
} from "lucide-react";
import { TabIntro } from "@/components/procurement/ui";
import { ErrorState, ForbiddenState, LoadingState, PageHeader } from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { useSession, arabicError } from "@/lib/session";
import { useState } from "react";
import { canAddCustody, usePcMe, type Row } from "@/components/procurement/shared";
import {
  CustodyOps,
  RequestDetail,
  RequestForm,
  RequestList,
} from "@/components/procurement/requests";
import { BranchOverview } from "@/components/procurement/branch-overview";
import { ReportsPanel } from "@/components/procurement/reports";
import { CustodyDetail, CustodyForm, CustodyList } from "@/components/procurement/custody";
import { ExpenseDetail, ExpenseForm, ExpenseList } from "@/components/procurement/expense";
import { ExpenseGrid } from "@/components/procurement/expense-grid";
import { CapsNote, SettingsTab, SummaryTab, TasksTab } from "@/components/procurement/workspace";
import { useT, tr, tl } from "@/i18n";
import { DisbDetail, DisbForm, DisbList } from "@/components/procurement/disb";
import { SuppliersTab } from "@/components/procurement/suppliers";
import { ProcOverview } from "@/components/procurement/overview";
import { lazyI18n } from "@/i18n/ws22";

const TABS = lazyI18n(
  () =>
    ({
      summary: tl("ملخص العهد والمشتريات"),
      custodies: tr("ws22.pc.custody.82"),
      expenses: tr("ws22.rt.procurement.2"),
      invoices: tr("ws22.rt.procurement.3"),
      requests: tl("طلبات الصرف"),
      suppliers: tl("الموردون"),
      reports: tr("ws22.pc.reports.23"),
      settings: tr("ws22.rt.procurement.4"),
    }) as const,
);
type Tab = keyof typeof TABS;
const INTRO: Record<Tab, [typeof Wallet, string]> = lazyI18n(() => ({
  summary: [LayoutDashboard, tr("ws22.rt.procurement.5")],
  custodies: [Wallet, tr("ws22.rt.procurement.7")],
  expenses: [FileSpreadsheet, tr("ws22.rt.procurement.8")],
  invoices: [ReceiptText, tr("ws22.rt.procurement.9")],
  requests: [
    Inbox,
    tl(
      "طلبات الصرف المقدّمة من الموظفين: اعتماد كل بند أو تعديله أو حذفه، ثم الموافقة على الطلب. طلبات العهد (التعزيز والتحويل) تحتها.",
    ),
  ],
  suppliers: [
    Truck,
    tl("سجل الموردين الواحد المستخدم في العهد والمشتريات، مع الاستيراد والتصدير بصيغة Excel."),
  ],
  reports: [BarChart3, tr("ws22.rt.procurement.11")],
  settings: [Settings, tr("ws22.rt.procurement.13")],
}));
type Search = {
  tab?: Tab;
  d?: string;
  disb?: "1";
  c?: string;
  e?: string;
  r?: string;
  need?: string;
  new?: "custody" | "expense";
  for?: string;
  kind?: string;
};

export const Route = createFileRoute("/_authenticated/app/procurement")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(s["tab"] === "needs"
      ? { tab: "requests" as const }
      : s["tab"] === "archive"
        ? { tab: "reports" as const }
        : typeof s["tab"] === "string" && s["tab"] in TABS
          ? { tab: s["tab"] as Tab }
          : {}),
    ...(typeof s["c"] === "string" ? { c: s["c"] } : {}),
    ...(typeof s["d"] === "string" ? { d: s["d"] } : {}),
    ...(s["disb"] === "1" || s["disb"] === 1 ? { disb: "1" as const } : {}),
    ...(typeof s["e"] === "string" ? { e: s["e"] } : {}),
    ...(typeof s["r"] === "string" ? { r: s["r"] } : {}),
    ...(typeof s["need"] === "string" ? { need: s["need"] } : {}),
    ...(s["new"] === "custody" || s["new"] === "expense" ? { new: s["new"] } : {}),
    ...(typeof s["kind"] === "string" ? { kind: s["kind"] } : {}),
    ...(typeof s["for"] === "string" ? { for: s["for"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: tr("ws22.rt.procurement.14") },
      { name: "description", content: tr("ws22.rt.procurement.15") },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  const tt = useT();
  const { active } = useSession();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/app/procurement" });
  const meQ = usePcMe(active?.orgId ?? null);
  const [editing, setEditing] = useState<Row | null>(null);
  if (!active?.orgId) return <ForbiddenState />;
  if (meQ.isLoading || (!meQ.data && !meQ.error)) return <LoadingState />;
  if (meQ.error) return <ErrorState message={arabicError(meQ.error)} />;
  const me = meQ.data!;
  const isOwner = active.role === "org_owner";
  const header = (
    <>
      <PageHeader
        eyebrow={tt("ws22.rt.procurement.16")}
        title={tt("ws22.rt.procurement.17")}
        desc={tt("ws22.rt.procurement.18")}
      />
    </>
  );
  if (!me.enabled)
    return (
      <>
        {header}
        <SectionLocked />
      </>
    );
  const orgId = active.orgId;
  const ownRequestsOnly = !me.caps.view;
  // Any staff member files and follows detailed multi-line payment requests here; other tabs follow procurement caps.
  const tabs = (Object.keys(TABS) as Tab[]).filter((t) =>
    ownRequestsOnly ? t === "requests" : t === "settings" ? me.caps.settings === "org" : true,
  );
  const tab = search.tab && tabs.includes(search.tab) ? search.tab : tabs[0]!;
  const go = (s: Search) => void navigate({ search: s });
  const openC = (id: string) => go({ tab: "custodies", c: id });
  const openE = (id: string) => go({ tab: "expenses", e: id });
  const openR = (id: string) => go({ tab: "requests", r: id });
  const canCreate = me.create_schools.length > 0 && !!me.caps.create;
  const canCreateCustody = canAddCustody(me);

  const openD = (id: string) => go({ tab: "requests", d: id });
  let body: React.ReactNode;
  if (search.disb)
    body = (
      <DisbForm
        orgId={orgId}
        me={me}
        onDone={(id) => go({ tab: "requests", d: id })}
        onCancel={() => go({ tab: "requests" })}
      />
    );
  else if (search.d) body = <DisbDetail id={search.d} back={() => go({ tab: "requests" })} />;
  else if (tab === "suppliers") body = <SuppliersTab orgId={orgId} me={me} />;
  else if (tab === "requests" && !search.r)
    body = (
      <div className="space-y-6">
        <DisbList
          orgId={orgId}
          mine={ownRequestsOnly}
          title={ownRequestsOnly ? tl("طلباتي") : tl("طلبات الصرف")}
          open={openD}
          onNew={() => go({ tab: "requests", disb: "1" })}
        />
      </div>
    );
  else if (search.new === "custody")
    body = (
      <CustodyForm orgId={orgId} me={me} onDone={openC} onCancel={() => go({ tab: "custodies" })} />
    );
  else if (search.new === "expense" && !search.for && !search.need)
    body = (
      <ExpenseGrid
        orgId={orgId}
        me={me}
        onDone={() => go({ tab: "expenses" })}
        onCancel={() => go({ tab: "expenses" })}
      />
    );
  else if (search.new === "expense")
    body = (
      <ExpenseForm
        orgId={orgId}
        me={me}
        custodyId={search.for}
        needId={search.need}
        onDone={openE}
        onCancel={() => (search.for ? openC(search.for) : go({ tab: "expenses" }))}
      />
    );
  else if (search.c)
    body = (
      <CustodyDetail
        id={search.c}
        me={me}
        orgName={active.orgName}
        back={() => go({ tab: "custodies" })}
        openExpense={openE}
        newExpense={(cid) => go({ tab: "expenses", new: "expense", for: cid })}
        ops={(c) => <CustodyOps c={c} me={me} openRequest={openR} />}
      />
    );
  else if (search.r)
    body = editing ? (
      <RequestForm
        orgId={orgId}
        me={me}
        initial={editing}
        onDone={() => {
          setEditing(null);
        }}
        onCancel={() => setEditing(null)}
      />
    ) : (
      <RequestDetail
        id={search.r}
        me={me}
        back={() => go({ tab: "requests" })}
        openCustody={openC}
        openExpense={openE}
        edit={setEditing}
      />
    );
  else if (search.e)
    body = (
      <ExpenseDetail
        id={search.e}
        me={me}
        back={() => go({ tab: "expenses" })}
        openCustody={openC}
        openExpense={openE}
      />
    );
  else if (tab === "summary")
    body = (
      <div className="space-y-6">
        <ProcOverview orgId={orgId} go={(t) => go({ tab: t })} />
        {(me.caps.view === "org" || me.caps.view === "branch") && <BranchOverview orgId={orgId} />}
        <TasksTab orgId={orgId} openC={openC} openE={openE} openR={openR} />
        {<SummaryTab orgId={orgId} me={me} />}
      </div>
    );
  else if (tab === "reports")
    body = <ReportsPanel orgId={orgId} me={me} orgName={active.orgName} />;
  else if (tab === "requests")
    body = <RequestList orgId={orgId} me={me} orgName={active.orgName} open={openR} />;
  else if (tab === "custodies")
    body = (
      <CustodyList
        orgId={orgId}
        me={me}
        orgName={active.orgName}
        open={openC}
        onNew={canCreateCustody ? () => go({ tab: "custodies", new: "custody" }) : undefined}
      />
    );
  else if (tab === "expenses")
    body =
      canCreate && !isOwner ? (
        <ExpenseGrid orgId={orgId} me={me} onDone={() => go({ tab: "invoices" })} />
      ) : (
        <ExpenseList orgId={orgId} me={me} orgName={active.orgName} open={openE} />
      );
  else if (tab === "invoices")
    body = <ExpenseList orgId={orgId} me={me} orgName={active.orgName} open={openE} />;
  else body = <SettingsTab orgId={orgId} me={me} />;

  return (
    <div className="space-y-5">
      {header}
      {!ownRequestsOnly && <CapsNote me={me} />}
      {!search.c && !search.e && !search.r && !search.new && !search.d && !search.disb && (
        <TabIntro icon={INTRO[tab][0]} title={TABS[tab]} desc={INTRO[tab][1]} />
      )}
      {body}
    </div>
  );
}
