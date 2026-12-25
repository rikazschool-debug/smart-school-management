import { LiveConnection } from "./wafeq-live";
import { WafeqSchoolReadiness } from "./wafeq-school-readiness";
import { WafeqSetupGuide } from "./wafeq-setup-guide";
import { WafeqFollowUp } from "./wafeq-follow-up";
import { channelTarget } from "@/components/student-finance/channel-workspace-state";
import { Card as PlainCard } from "./shared";
import { WafeqSection as Card, WafeqDetailPanel } from "./wafeq-ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { arabicError } from "@/lib/session";
import { useBlocker, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { PageSections } from "@/components/ui/page-sections";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ask } from "@/components/confirm";
import { Badge, fmt, rpc } from "./shared";
import { WafeqSearchPick } from "./wafeq-search-pick";
import { WafeqConnectionSecurity } from "./wafeq-security";
import { WafeqScopes } from "./wafeq-scopes";
import { WafeqSyncMonitor, useWafeqLiveRefresh } from "./wafeq-sync-monitor";
import {
  WafeqWorkspaceHeader,
  WafeqCrossLink,
  WafeqUnavailableConnection,
  WafeqSchoolPicker,
  useWafeqConnectionScope,
} from "./wafeq-workspace-context";
import {
  saveWafeqConnection,
  testWafeqConnection,
  syncWafeqReference,
  startWafeqOAuth,
  setWafeqConnectionDisabled,
  archiveWafeqConnection,
  revokeWafeqConnection,
  deleteWafeqConnection,
} from "@/lib/wafeq.functions";
import {
  getWafeqSetupReference,
  getWafeqSetupSummary,
  saveWafeqSetupBranch,
} from "@/lib/wafeq-phase1.functions";
import {
  WAFEQ_SETUP_TABS,
  branchVerification,
  usableBranchLink,
  setupConnectionReady,
} from "@/lib/wafeq-phase1";
import {
  WAFEQ_LOGO,
  STATUS_LABELS,
  RESOURCE_LABELS,
  type WafeqResource,
  wafeqSearch,
} from "@/lib/wafeq-model";
import { wafeqNames, type WafeqRow } from "@/lib/wafeq-display";
import { isConnectionTestClient, isProductionPaymentClient } from "@/lib/connection-test-policy";

type Row = WafeqRow;
const list = (v: unknown): Row[] => (Array.isArray(v) ? v : []);
type Run = (work: () => Promise<unknown>, message?: string) => Promise<void>;
type ConnectionDraft = {
  name: string;
  environment: "demo" | "test" | "live";
  authMethod: "api_key" | "oauth";
  apiKey: string;
  oauthClientId: string;
  oauthClientSecret: string;
  webhookSecret: string;
};
type SettingsProps = {
  onDirty?: (dirty: boolean) => void;
  orgId: string;
  connection?: Row | undefined;
  initialMethod: "api_key" | "oauth";
  disabled: boolean;
  save: (data: ConnectionDraft & { orgId: string; id: string | null }) => Promise<string>;
  run: Run;
};

export function WafeqPhase1Workspace({
  orgId,
  initialMethod,
  renderSettings,
}: {
  orgId: string;
  initialMethod: "api_key" | "oauth";
  renderSettings: (props: SettingsProps) => ReactNode;
}) {
  const search = useSearch({ strict: false });
  const filters = wafeqSearch(search as Record<string, unknown>);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const tab = filters.wf_tab === "logs" ? "logs" : "connection";
  const requestedStep = Number(filters.wf_step);
  const step =
    Number.isInteger(requestedStep) && requestedStep >= 1 && requestedStep <= 5 ? requestedStep : 0;
  const [newConnection, setNewConnection] = useState(false);
  const [busy, setBusy] = useState(false);
  const [branchDirty, setBranchDirty] = useState(false);
  const [connectionDirty, setConnectionDirty] = useState(false);
  const [referenceDirty, setReferenceDirty] = useState(false);
  const dirty = branchDirty || connectionDirty || referenceDirty;
  const [savedConnection, setSavedConnection] = useState("");
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  const update = (values: Record<string, string>) =>
    void navigate({
      to: "/app/integrations",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        ...values,
      })) as never,
      replace: true,
    });
  useEffect(() => {
    if (savedConnection && !dirty) {
      setSavedConnection("");
      setNewConnection(false);
      void navigate({
        to: "/app/integrations",
        search: ((prev: Record<string, unknown>) => ({
          ...prev,
          wf_connection: savedConnection,
        })) as never,
        replace: true,
      });
    }
  }, [savedConnection, dirty, navigate]);
  const overview = useQuery({
    queryKey: ["wafeq", orgId, "overview"],
    queryFn: () => rpc<Row>("wf_overview", { _org: orgId }),
  });
  const connections = list(overview.data?.["connections"]);
  const scope = useWafeqConnectionScope(orgId, connections, filters.wf_connection, newConnection);
  const connection = scope.connection;
  const id = String(connection?.["id"] ?? "");
  const organization = String(connection?.["wafeq_organization_id"] ?? "");
  const base = { orgId, connectionId: id };
  const production = isProductionPaymentClient() && !isConnectionTestClient();
  const enabled = !!id && isConnectionTestClient();
  // getWafeqSyncMonitor reads the local _wf_sync_monitor RPC only, without a provider call.
  const localMonitor = production && !!id && !scope.unavailable;
  const ownerAccess = useQuery({
    queryKey: ["wafeq", orgId, "production-access"],
    enabled:
      localMonitor &&
      connection?.["status"] === "connected" &&
      connection?.["environment"] === "live",
    queryFn: () => rpc<Row>("wf_access", { _org: orgId }),
  });
  const monitor = useWafeqLiveRefresh(orgId, id, enabled || localMonitor);
  const monitorData = monitor.data ?? {};
  const openDocuments = (resource?: string, documentId?: string) =>
    void navigate({
      to: "/app/finance",
      search: {
        ...filters,
        v: "wafeq",
        wf_connection: id,
        wf_tab: "sync",
        wf_doc_type: resource ?? "",
        wf_doc_q: documentId ?? "",
      },
    });
  const liveBranches =
    localMonitor &&
    ownerAccess.data?.["owner"] === true &&
    connection?.["environment"] === "live" &&
    connection["status"] === "connected" &&
    connection["last_test_ok"] === true &&
    !!organization;
  const details = useQuery({
    queryKey: ["wafeq", orgId, id, "details"],
    enabled: enabled || liveBranches,
    queryFn: () => rpc<Row>("wf_details", { _org: orgId, _connection: id }),
  });
  const auditQuery = useQuery({
    queryKey: ["wafeq", orgId, id, "connection-audit"],
    enabled: enabled || (production && !!id && tab === "logs" && !scope.unavailable),
    queryFn: () => rpc<Row[]>("wf_audit_list", { _org: orgId, _connection: id }),
  });
  const getReference = useServerFn(getWafeqSetupReference);
  const getSummary = useServerFn(getWafeqSetupSummary);
  const branchQuery = useQuery({
    queryKey: ["wafeq", orgId, id, "phase1-branches"],
    enabled: enabled || liveBranches,
    queryFn: async () => {
      const items: Row[] = [];
      let offset = 0;
      let total = 0;
      do {
        const page = await getReference({
          data: { ...base, resource: "branches", q: "", offset },
        });
        if (page.organization !== organization) throw new Error("organization_changed");
        items.push(...page.items);
        total = page.total;
        if (!page.items.length && offset < total) throw new Error("incomplete_branches");
        offset += page.items.length;
      } while (offset < total);
      return items;
    },
  });
  const readiness = useQuery({
    queryKey: ["wafeq", orgId, id, "readiness"],
    enabled,
    queryFn: () => rpc<Row>("wf_readiness", { _org: orgId, _connection: id }),
  });
  const summary = useQuery({
    queryKey: ["wafeq", orgId, id, "phase1-summary"],
    enabled,
    queryFn: () => getSummary({ data: base }),
  });
  const test = useServerFn(testWafeqConnection);
  const sync = useServerFn(syncWafeqReference);
  const save = useServerFn(saveWafeqConnection);
  const saveBranch = useServerFn(saveWafeqSetupBranch);
  const oauth = useServerFn(startWafeqOAuth);
  const disable = useServerFn(setWafeqConnectionDisabled);
  const archive = useServerFn(archiveWafeqConnection);
  const revoke = useServerFn(revokeWafeqConnection);
  const remove = useServerFn(deleteWafeqConnection);
  const action = useMutation({
    mutationFn: (work: () => Promise<unknown>) => work(),
  });
  const run: Run = async (work, message = "تم حفظ التغييرات") => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action.mutateAsync(work);
      if (result !== null)
        toast.success(typeof result === "string" ? result : message, {
          duration: 5000,
          closeButton: true,
        });
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      const reason =
        code === "wafeq_read_approval_required" || code === "read_approval_required"
          ? "يلزم تصريح قراءة صالح لهذا الاتصال. راجع الاتصال المحدد وامنح التصريح من «تصريح القراءة الآمن»؛ لا تغيّر المفتاح أو تفعّل الكتابة."
          : code || "تعذر الإجراء؛ لم يُرسل أي مستند مالي.";
      toast.error(reason, {
        description: "عالج السبب الظاهر ثم أعد المحاولة؛ لم يُرسل مستند مالي عند هذا الخطأ.",
        duration: 5000,
        closeButton: true,
      });
    } finally {
      await cache.invalidateQueries({ queryKey: ["wafeq", orgId] });
      setBusy(false);
    }
  };
  const [organizations, setOrganizations] = useState<Row[]>([]);
  const [selectedOrganization, setSelectedOrganization] = useState("");
  const branches = branchQuery.data ?? [];
  const links = list(details.data?.["links"]);
  const schools = list(overview.data?.["schools"]);
  const invalidSchool = !!filters.wf_school && !schools.some((s) => s["id"] === filters.wf_school);
  const verification = branchVerification(organization, branches);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const usable = links.filter((link) => usableBranchLink(link, connection ?? {}, branches, today));
  const connectionReady = setupConnectionReady(connection);
  const ready = connectionReady && verification.every((v) => v.verified);
  const refresh = () =>
    run(async () => {
      const result = await sync({
        data: {
          ...base,
          resources: [
            "organization",
            "branches",
            "customers",
            "suppliers",
            "items",
            "accounts",
            "paymentAccounts",
            "taxRates",
            "financial_settings",
          ],
        },
      });
      if (!result.ok) throw new Error("تعذر تحديث بعض المراجع؛ راجع سجل المزامنة.");
      return "حُدثت البيانات المرجعية بالقراءة فقط؛ لم تُعدل بيانات وافق.";
    });
  const workspaceHeader = (
    <WafeqWorkspaceHeader
      area="technical"
      connection={connection}
      connections={connections}
      schools={schools}
      filters={filters}
      disabled={busy}
      monitor={monitor.data}
      pending={(enabled || localMonitor) && monitor.isPending}
      failed={monitor.isError}
      onConnection={(wf_connection) => {
        setNewConnection(false);
        void navigate({
          to: "/app/integrations",
          search: {
            tab: "services",
            svc: "wafeq",
            wf_connection,
            wf_tab: tab,
          },
          replace: true,
        });
      }}
      onSchool={(wf_school) =>
        update({
          wf_school,
          wf_connection: id,
          wf_doc_school: "",
          wf_doc_student: "",
          wf_q: "",
          wf_filter: "",
          wf_offset: "",
        })
      }
    />
  );
  const auditPanel = (
    <Card title="سجل تدقيق الاتصال" collapsible={!production}>
      {auditQuery.isPending ? (
        <LoadingState />
      ) : auditQuery.isError ? (
        <ErrorState message="تعذر تحميل تدقيق الاتصال" onRetry={() => void auditQuery.refetch()} />
      ) : (
        <div className="space-y-2">
          {list(auditQuery.data).map((entry, index) => (
            <p key={String(entry["id"] ?? index)} className="rounded-lg border p-3 text-sm">
              {String(entry["action"] ?? "إجراء")} · {fmt(entry["created_at"] as string)}
            </p>
          ))}
          {!list(auditQuery.data).length && <EmptyState title="لا توجد إجراءات مسجلة" />}
        </div>
      )}
    </Card>
  );
  // No remote reads on mount. The owner must explicitly open setup and authorize the connection.
  if (production) {
    if (overview.isPending) return <LoadingState />;
    if (overview.isError)
      return <ErrorState message="تعذر تحميل الاتصالات" onRetry={() => void overview.refetch()} />;
    const flag = (value: unknown) =>
      value === true ? "محفوظ" : value === false ? "غير محفوظ" : "غير معلوم";
    return (
      <div dir="rtl" data-testid="wafeq-local" className="space-y-4">
        {workspaceHeader}
        {!scope.unavailable && !invalidSchool && tab === "connection" && (
          <LiveConnection
            key={orgId + ":" + id + ":" + String(connection?.["revision"])}
            orgId={orgId}
            connection={connection}
            refresh={() => cache.invalidateQueries({ queryKey: ["wafeq", orgId] })}
            select={setSavedConnection}
          />
        )}
        {scope.unavailable || invalidSchool ? (
          <WafeqUnavailableConnection />
        ) : !connection ? (
          <EmptyState
            title="لا توجد اتصالات وافق محلية محددة"
            hint="تظهر حالة الاتصال وسجل التدقيق عند وجود ربط داخل المؤسسة."
          />
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {(["connection", "logs"] as const).map((k) => (
                <Button
                  key={k}
                  aria-pressed={tab === k}
                  variant={tab === k ? "default" : "outline"}
                  onClick={() => update({ wf_tab: k, wf_connection: id })}
                >
                  {k === "connection" ? "الاتصال" : "سجل الاتصال"}
                </Button>
              ))}
            </div>
            {connection["environment"] === "live" &&
              !!id &&
              ownerAccess.data?.["owner"] === true &&
              tab === "connection" && (
                <>
                  {liveBranches && (
                    <PlainCard title="ربط المدارس بفروع المنشأة في وافق">
                      {branchQuery.isError || details.isError ? (
                        <ErrorState
                          message="تعذر قراءة الفروع"
                          onRetry={() => {
                            void branchQuery.refetch();
                            void details.refetch();
                          }}
                        />
                      ) : branchQuery.isPending || details.isPending ? (
                        <LoadingState />
                      ) : branches.length === 0 ? (
                        <p>زامن الفروع بعد منح تصريح القراءة ثم اختر فرع كل مدرسة.</p>
                      ) : (
                        <BranchEditor
                          key={id}
                          schools={schools}
                          links={links}
                          branches={branches}
                          today={today}
                          connection={connection}
                          missingOnly={false}
                          disabled={
                            busy ||
                            connectionDirty ||
                            connection["financial_posting_enabled"] === true
                          }
                          onDirty={setBranchDirty}
                          onSave={async (draft) => {
                            await saveBranch({ data: { ...base, ...draft, organization } });
                            await cache.invalidateQueries({ queryKey: ["wafeq", orgId] });
                          }}
                        />
                      )}
                    </PlainCard>
                  )}
                  <WafeqScopes key={id} orgId={orgId} connectionId={id} postingOnly />
                </>
              )}
            {tab === "logs" ? (
              <>
                {connection["environment"] === "live" && !!id && (
                  <WafeqSyncMonitor
                    orgId={orgId}
                    connectionId={id}
                    owner={ownerAccess.data?.["owner"] === true}
                    defaultOpen
                    busy={busy}
                    run={run}
                    onOpenDocument={openDocuments}
                  />
                )}
                {auditPanel}
              </>
            ) : (
              <PlainCard title="تفاصيل الاتصال المحلي">
                <dl className="space-y-2 text-sm">
                  <dt>بيانات المصادقة</dt>
                  <dd>{flag(connection["credentials_saved"])}</dd>
                  <dt>مفتاح الإشعارات</dt>
                  <dd>{flag(connection["webhook_saved"])}</dd>
                  <dt>آخر اختبار</dt>
                  <dd>
                    {connection["last_test_at"]
                      ? fmt(String(connection["last_test_at"]))
                      : "لم يجر بعد"}
                  </dd>
                  <dt>المزامنة التلقائية</dt>
                  <dd>
                    {connection["sync_enabled"] === true
                      ? "مفعّلة"
                      : connection["sync_enabled"] === false
                        ? "موقوفة"
                        : "غير معلوم"}
                  </dd>
                  <dt>آخر مزامنة</dt>
                  <dd>
                    {connection["last_sync_at"]
                      ? fmt(String(connection["last_sync_at"]))
                      : "لم تجر بعد"}
                  </dd>
                </dl>
              </PlainCard>
            )}
          </>
        )}
      </div>
    );
  }
  if (!isConnectionTestClient()) return <EmptyState title="تعذر تحديد بيئة الاتصال" />;
  return (
    <div dir="rtl" className="space-y-4 font-sans">
      {overview.isPending ? (
        <LoadingState />
      ) : overview.isError ? (
        <ErrorState message="تعذر تحميل الاتصالات" onRetry={() => void overview.refetch()} />
      ) : (
        <>
          {workspaceHeader}
          {scope.unavailable && <WafeqUnavailableConnection />}
          {!scope.unavailable && tab === "connection" && (!connection || step > 0) && (
            <WafeqSetupGuide
              connection={connection}
              monitor={monitor.data}
              readiness={readiness.data}
              linked={
                details.isSuccess && branchQuery.isSuccess
                  ? filters.wf_school
                    ? usable.some((l) => l["school_id"] === filters.wf_school)
                    : schools.length > 0 &&
                      schools.every((s) => usable.some((l) => l["school_id"] === s["id"]))
                  : undefined
              }
              pending={!!id && (monitor.isPending || readiness.isPending || branchQuery.isPending)}
              failed={
                monitor.isError || readiness.isError || details.isError || branchQuery.isError
              }
              step={step}
              onStep={(value) => {
                if (value === 4) {
                  void navigate({
                    to: "/app/finance",
                    search: {
                      ...search,
                      ...filters,
                      v: "wafeq",
                      wf_connection: id,
                      wf_tab: "accounts",
                    } as never,
                  });
                  return;
                }
                update({
                  wf_step: value ? String(value) : "",
                  wf_tab: "connection",
                });
              }}
              onStart={() => {
                setNewConnection(true);
                update({
                  wf_connection: "",
                  wf_tab: "connection",
                  wf_step: "1",
                });
              }}
              onManage={() => update({ wf_step: "1" })}
              onFollowUp={() =>
                void navigate({
                  to: "/app/finance",
                  search: {
                    ...filters,
                    v: "wafeq",
                    wf_connection: id,
                    wf_tab: "overview",
                  },
                })
              }
            />
          )}
          {!scope.unavailable &&
            !invalidSchool &&
            tab === "connection" &&
            connection &&
            step === 0 && (
              <WafeqSchoolReadiness
                connection={connection}
                monitor={monitor.data}
                school={schools.find((s) => s["id"] === filters.wf_school)}
                linked={
                  details.isSuccess && branchQuery.isSuccess
                    ? usable.some((l) => l["school_id"] === filters.wf_school)
                    : undefined
                }
                readiness={readiness.data}
                pending={
                  monitor.isPending ||
                  readiness.isPending ||
                  details.isPending ||
                  branchQuery.isPending
                }
                failed={
                  monitor.isError || readiness.isError || details.isError || branchQuery.isError
                }
                onStep={(value) => update({ wf_step: String(value), wf_tab: "connection" })}
                onFollowUp={() =>
                  void navigate({
                    to: "/app/finance",
                    search: {
                      ...search,
                      ...filters,
                      v: "wafeq",
                      wf_connection: id,
                      wf_tab: "overview",
                    } as never,
                  })
                }
              />
            )}

          <PageSections
            label="إدارة اتصال وافق"
            items={[
              { value: "connection", label: "الاتصال والفروع" },
              { value: "logs", label: "المزامنة والسجل" },
            ]}
            value={tab}
            onValueChange={(value) => update({ wf_tab: value })}
          />
          {summary.isError && (
            <ErrorState message="تعذر حساب مؤشرات الربط؛ لا تعني النتيجة عدم وجود إعدادات." />
          )}
          {invalidSchool && (
            <ErrorState message="المدرسة المطلوبة غير متاحة ضمن نطاقك؛ اختر نطاقًا مصرحًا قبل عرض البيانات." />
          )}
          {tab === "connection" &&
            !scope.unavailable &&
            !invalidSchool &&
            (id || newConnection) && (
              <>
                {(step === 0 || step === 2) && (
                  <Card
                    title="موجز الاتصال"
                    defaultOpen
                    description="اختبار القراءة وتحديث المراجع بإجراء صريح فقط؛ حالة الإرسال مستقلة عنهما"
                  >
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        disabled={!enabled || busy || dirty}
                        onClick={() =>
                          void run(async () => {
                            const result = await test({
                              data: {
                                ...base,
                                ...(selectedOrganization
                                  ? { organizationId: selectedOrganization }
                                  : {}),
                              },
                            });
                            if ("requiresOrganization" in result && result.requiresOrganization) {
                              setOrganizations(result.organizations);
                              return "اختر المنشأة وراجع تصريح القراءة في «تصريح القراءة الآمن» أدناه.";
                            }
                            if (!result.ok) throw new Error(result.error);
                            setOrganizations([]);
                            return "نجح اختبار الاتصال بالقراءة فقط.";
                          })
                        }
                      >
                        اختبار الاتصال
                      </Button>
                      <Button
                        variant="outline"
                        disabled={
                          !enabled || busy || dirty || connection?.["status"] !== "connected"
                        }
                        onClick={() => void refresh()}
                      >
                        تحديث البيانات المرجعية
                      </Button>
                    </div>
                  </Card>
                )}
                {id && (step === 0 || step === 2) && (
                  <WafeqConnectionSecurity
                    key={`${id}:${connection?.["revision"]}`}
                    readOnly
                    orgId={orgId}
                    connectionId={id}
                    revision={Number(connection?.["revision"] ?? 1)}
                    organization={organization}
                    organizations={organizations}
                    selectedOrganization={selectedOrganization}
                    onSelectOrganization={setSelectedOrganization}
                    events={[]}
                    disabled={busy || dirty}
                    run={run}
                  />
                )}
                {(step === 0 || step === 3) &&
                  (branchQuery.isPending && enabled ? (
                    <LoadingState />
                  ) : branchQuery.isError ? (
                    <ErrorState
                      message="تعذر قراءة الفروع"
                      onRetry={() => void branchQuery.refetch()}
                    />
                  ) : (
                    <>
                      {id && (
                        <BranchEditor
                          key={id}
                          targetSchool={step === 3 ? filters.wf_school : undefined}
                          schools={
                            filters.wf_school
                              ? schools.filter((s) => s["id"] === filters.wf_school)
                              : schools
                          }
                          links={links}
                          connection={connection ?? {}}
                          branches={branches}
                          today={today}
                          missingOnly={filters.wf_operation === "missing"}
                          query={filters.wf_q ?? ""}
                          filterValue={
                            filters.wf_filter ??
                            (filters.wf_operation === "missing" ? "missing" : "all")
                          }
                          onFilters={(q, filter) => update({ wf_q: q, wf_filter: filter })}
                          disabled={busy || connectionDirty || !connectionReady}
                          onDirty={setBranchDirty}
                          onSave={async (draft) => {
                            await saveBranch({
                              data: { ...base, ...draft, organization },
                            });
                            await cache.invalidateQueries({
                              queryKey: ["wafeq", orgId],
                            });
                          }}
                        />
                      )}
                    </>
                  ))}
                {(step === 0 || step === 1) && (
                  <Card
                    title="إدارة الاتصال — للمصرح لهم"
                    collapsible={step === 0 && !!id}
                    description="التفويض والتعطيل والأرشفة والإرسال؛ لا يتغير أي إعداد عند فتح اللوحة"
                  >
                    {id && connection?.["status"] !== "archived" && (
                      <WafeqScopes key={id} orgId={orgId} connectionId={id} postingOnly />
                    )}
                    <div className="space-y-4">
                      <Button
                        variant="outline"
                        disabled={busy || dirty}
                        onClick={() => {
                          setNewConnection(true);
                          update({ wf_connection: "", wf_tab: "connection" });
                        }}
                      >
                        إضافة اتصال
                      </Button>
                      {
                        <div key={id || "new"}>
                          {renderSettings({
                            orgId,
                            connection,
                            initialMethod,
                            disabled: busy || branchDirty || connection?.["status"] === "archived",
                            onDirty: setConnectionDirty,
                            run,
                            save: async (data) => {
                              const result = await save({ data });
                              setSavedConnection(result.id);
                              return "حُفظت إعدادات الاتصال؛ يلزم اختبار القراءة قبل استخدامه.";
                            },
                          })}
                        </div>
                      }
                      {id && connection?.["status"] !== "archived" && (
                        <div className="flex flex-wrap gap-2">
                          {connection?.["auth_method"] === "oauth" && (
                            <Button
                              disabled={busy || dirty}
                              variant="outline"
                              onClick={() =>
                                void run(async () => {
                                  if (!(await ask("بدء التفويض الآمن للاتصال الحالي؟")))
                                    return null;
                                  const result = await oauth({ data: base });
                                  const url = new URL(result.url);
                                  if (url.protocol !== "https:" || url.hostname !== "app.wafeq.com")
                                    throw new Error("تعذر فتح التفويض الآمن");
                                  window.location.assign(url.href);
                                  return null;
                                })
                              }
                            >
                              بدء التفويض
                            </Button>
                          )}
                          <Button
                            disabled={busy || dirty}
                            variant="outline"
                            onClick={() =>
                              void run(async () => {
                                if (
                                  !(await ask(
                                    connection?.["status"] === "disabled"
                                      ? "إعادة تمكين الاتصال؟ يلزم اختبار القراءة قبل استخدامه."
                                      : "تعطيل الاتصال مع حفظ جميع الروابط والسجلات؟",
                                  ))
                                )
                                  return null;
                                await disable({
                                  data: {
                                    ...base,
                                    disabled: connection?.["status"] !== "disabled",
                                    reason: "إجراء مدير النظام من إعدادات المرحلة الأولى",
                                  },
                                });
                                return "حُدثت حالة الاتصال دون تغيير الروابط التاريخية.";
                              })
                            }
                          >
                            {connection?.["status"] === "disabled"
                              ? "إعادة تمكين الاتصال"
                              : "تعطيل الاتصال"}
                          </Button>
                          <Button
                            disabled={busy || dirty}
                            variant="destructive"
                            onClick={() =>
                              void run(async () => {
                                if (
                                  !(await ask("إلغاء تفويض الاتصال ومسح اعتماداته المحلية؟", {
                                    destructive: true,
                                  }))
                                )
                                  return null;
                                await revoke({ data: base });
                                return "أُلغي التفويض ومُسحت الاعتمادات المحلية.";
                              })
                            }
                          >
                            إلغاء التفويض
                          </Button>
                          <Button
                            disabled={busy || dirty}
                            variant="outline"
                            onClick={() =>
                              void run(async () => {
                                if (
                                  !(await ask(
                                    "أرشفة الاتصال وإيقاف استخدامه مع حفظ الروابط والسجلات؟",
                                  ))
                                )
                                  return null;
                                await archive({
                                  data: {
                                    ...base,
                                    reason: "أرشفة مؤكدة من مدير النظام",
                                  },
                                });
                                cache.setQueryData(
                                  ["wafeq", orgId, "overview"],
                                  (current: Row | undefined) =>
                                    current
                                      ? {
                                          ...current,
                                          connections: list(current["connections"]).map((c) =>
                                            c["id"] === id ? { ...c, status: "archived" } : c,
                                          ),
                                        }
                                      : current,
                                );
                                cache.removeQueries({
                                  queryKey: ["wafeq", orgId, id, "scopes"],
                                });
                                return "أُرشف الاتصال وبقي تاريخه محفوظًا.";
                              })
                            }
                          >
                            أرشفة الاتصال
                          </Button>
                          {connection?.["can_delete"] === true && (
                            <Button
                              disabled={busy || dirty}
                              variant="destructive"
                              onClick={() =>
                                void run(async () => {
                                  if (
                                    !(await ask(
                                      `حذف الاتصال «${String(connection?.["name"] ?? "")}» نهائيًا؟ لا يمكن التراجع، ولن تُحذف سجلات التدقيق.`,
                                      { destructive: true },
                                    ))
                                  )
                                    return null;
                                  await remove({
                                    data: {
                                      ...base,
                                      reason: "تأكيد مدير النظام من إعدادات الاتصال",
                                    },
                                  });
                                  cache.setQueryData(
                                    ["wafeq", orgId, "overview"],
                                    (current: Row | undefined) =>
                                      current
                                        ? {
                                            ...current,
                                            connections: list(current["connections"]).filter(
                                              (c) => c["id"] !== id,
                                            ),
                                          }
                                        : current,
                                  );
                                  cache.removeQueries({
                                    queryKey: ["wafeq", orgId, id],
                                  });
                                  setNewConnection(true);
                                  update({ wf_connection: "" });
                                  return "حُذف الاتصال غير المستخدم نهائيًا وبقي سجل التدقيق.";
                                })
                              }
                            >
                              حذف نهائي
                            </Button>
                          )}
                        </div>
                      )}
                      <section>
                        <h3 className="font-bold">التحقق من خريطة الفروع الأربعة</h3>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {verification.map((v) => (
                            <div key={v.code} className="rounded-lg border p-3 text-sm">
                              <strong>
                                {v.name} <bdi>{v.code}</bdi>
                              </strong>
                              <p>
                                {v.verified
                                  ? `متحقق: ${v.actualName}`
                                  : "غير متحقق في المنشأة الحالية — لا يُستخدم معرّف الخريطة تلقائيًا"}
                              </p>
                            </div>
                          ))}
                        </div>
                        <p className="mt-3 text-xs text-muted-foreground">
                          المعرّفات خاصة بالمنشأة؛ لا يُستبدل فرع مفقود بفرع افتراضي. تبقى فروع
                          المستندات التاريخية كما سُجلت.
                        </p>
                      </section>
                      <dl className="grid gap-2 text-xs">
                        <dt>معرّف المنشأة</dt>
                        <dd>
                          <bdi>{organization || "—"}</bdi>
                        </dd>
                        {verification.map((v) => (
                          <div key={v.code}>
                            {v.code}: <bdi>{v.id}</bdi> — {v.verified ? "متحقق" : "غير متحقق"}
                          </div>
                        ))}
                      </dl>
                    </div>
                  </Card>
                )}
                {id && (step === 4 || step === 5) && (
                  <WafeqFollowUp
                    data={readiness.data}
                    findings={list(details.data?.["findings"])}
                    schools={schools.filter(
                      (s) => !filters.wf_school || s["id"] === filters.wf_school,
                    )}
                    pending={readiness.isPending}
                    failed={readiness.isError}
                    onOpen={(panel, school, code) => {
                      if (panel === "connection" || panel === "schools") {
                        update({
                          wf_step: panel === "schools" ? "3" : "2",
                          wf_school: school,
                        });
                        return;
                      }
                      void navigate({
                        to: "/app/finance",
                        search: (panel === "channels"
                          ? channelTarget(
                              { ...filters, wf_connection: id },
                              school,
                              filters.wf_payment,
                              filters.wf_outlet,
                            )
                          : {
                              ...filters,
                              v: "wafeq",
                              wf_connection: id,
                              wf_school: school || filters.wf_school,
                              wf_tab: panel,
                              wf_filter: `missing:${code}`,
                            }) as never,
                      });
                    }}
                  />
                )}
              </>
            )}
          {id && !invalidSchool && tab === "logs" && (
            <>
              <WafeqCrossLink area="technical" filters={filters} connectionId={id} panel="sync">
                المستندات والمطابقة في المالية
              </WafeqCrossLink>
              <WafeqSyncMonitor
                orgId={orgId}
                connectionId={id}
                owner
                defaultOpen
                busy={busy}
                run={run}
                onOpenDocument={openDocuments}
              />
              {auditPanel}
              <MissingItems items={summary.data?.missing ?? []} />
              <Card title="السجلات الحالية">
                <div className="space-y-2">
                  {list(details.data?.["findings"])
                    .filter((f) => f["status"] !== "resolved")
                    .map((f, i) => (
                      <p key={i} className="rounded-lg border p-3 text-sm">
                        حالة تحتاج مراجعة · {fmt(f["created_at"] as string)}
                      </p>
                    ))}
                </div>
                {!list(details.data?.["findings"]).length && (
                  <EmptyState title="لا توجد حالات مسجلة" />
                )}
              </Card>
            </>
          )}
          {id && (
            <Card
              title="تشخيص متقدم"
              collapsible
              description="الموارد ونقاط المزامنة وWebhooks وحالة العامل؛ لا يعمل أي إجراء عند الفتح"
            >
              <dl className="grid gap-2 text-xs">
                <div>
                  معرف الاتصال: <bdi className="break-all">{id}</bdi>
                </div>
                <div>
                  معرف المنشأة: <bdi>{organization}</bdi>
                </div>
                <div>آخر اختبار: {fmt(connection?.["last_test_at"] as string)}</div>
              </dl>
              <h3 className="font-semibold">قراءة مورد محدد</h3>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    "organization",
                    "branches",
                    "accounts",
                    "paymentAccounts",
                    "costCenters",
                    "taxRates",
                    "customers",
                    "suppliers",
                    "items",
                    "financial_settings",
                  ] as WafeqResource[]
                ).map((resource) => (
                  <Button
                    key={resource}
                    variant="outline"
                    disabled={busy || dirty || connection?.["status"] !== "connected"}
                    onClick={() =>
                      void run(async () => {
                        if (!(await ask(`قراءة ${RESOURCE_LABELS[resource]} من وافق فقط؟`)))
                          return null;
                        const result = await sync({
                          data: { ...base, resources: [resource] },
                        });
                        if (!result.ok) throw new Error("تعذر قراءة المورد؛ راجع سجل المزامنة");
                        return "اكتملت القراءة دون إرسال مالي";
                      })
                    }
                  >
                    {RESOURCE_LABELS[resource]}
                  </Button>
                ))}
              </div>
              <div>
                <h3 className="font-semibold">نقاط المزامنة المحفوظة</h3>
                {list(details.data?.["checkpoints"]).map((point, index) => (
                  <p key={index} className="p-2 text-sm">
                    {String(point["resource"] ?? "مورد")} · {fmt(point["updated_at"] as string)}
                  </p>
                ))}
              </div>
              <WafeqConnectionSecurity
                webhookOnly
                orgId={orgId}
                connectionId={id}
                revision={Number(connection?.["revision"] ?? 1)}
                organization={organization}
                organizations={organizations}
                selectedOrganization={selectedOrganization}
                onSelectOrganization={setSelectedOrganization}
                events={list(details.data?.["events"])}
                disabled={busy || dirty || connection?.["status"] === "archived"}
                run={run}
              />
              <p className="text-sm">
                العامل — نتائج محفوظة:{" "}
                {String(
                  (overview.data?.["worker"] as Row | undefined)?.["processed"] ?? "غير متحقق",
                )}{" "}
                عملية. لا يختبر فتح اللوحة العامل أو يشغّله.
              </p>
            </Card>
          )}
          {!id && tab !== "connection" && <EmptyState title="اختر اتصالًا لعرض البيانات" />}
        </>
      )}
      {blocker.status === "blocked" && (
        <div
          role="alertdialog"
          aria-label="تغييرات غير محفوظة"
          className="fixed inset-0 z-50 grid place-items-center bg-background/90 p-4"
        >
          <PlainCard title="تغييرات غير محفوظة">
            <p className="mb-4">هل تريد المغادرة دون حفظ تغييرات الربط؟</p>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                onClick={() => {
                  setBranchDirty(false);
                  setConnectionDirty(false);
                  setReferenceDirty(false);
                  blocker.proceed?.();
                }}
              >
                مغادرة دون حفظ
              </Button>
              <Button variant="outline" onClick={() => blocker.reset?.()}>
                البقاء
              </Button>
            </div>
          </PlainCard>
        </div>
      )}
    </div>
  );
}
function Metric({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="rounded-xl border bg-card p-3 text-start focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onClick}
    >
      <span className="block text-xs text-muted-foreground">{label}</span>
      <strong className="mt-1 block text-base">{value}</strong>
    </button>
  );
}
type BranchDraft = {
  id: string | null;
  schoolId: string;
  branchId: string;
  approved: boolean;
};
export function BranchEditor({
  schools,
  links,
  connection,
  branches,
  today,
  disabled,
  missingOnly,
  onDirty,
  onSave,
  query,
  filterValue,
  onFilters,
  targetSchool,
}: {
  schools: Row[];
  links: Row[];
  connection: Row;
  branches: Row[];
  today: string;
  disabled: boolean;
  missingOnly: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (draft: BranchDraft) => Promise<void>;
  query?: string;
  filterValue?: string;
  onFilters?: (q: string, filter: string) => void;
  targetSchool?: string | undefined;
}) {
  const [localQ, setQ] = useState("");
  const [localFilter, setFilter] = useState(missingOnly ? "missing" : "all");
  const q = query ?? localQ;
  const filter = filterValue ?? localFilter;
  const [draft, setDraft] = useState<BranchDraft | null>(null);
  const [original, setOriginal] = useState<BranchDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const lastTarget = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!targetSchool) {
      lastTarget.current = undefined;
      return;
    }
    if (
      lastTarget.current === targetSchool ||
      disabled ||
      !schools.some((s) => s["id"] === targetSchool)
    )
      return;
    lastTarget.current = targetSchool;
    const link = links.find((l) => l["school_id"] === targetSchool && !l["cancelled_at"]);
    const next = {
      id: link ? String(link["id"]) : null,
      schoolId: targetSchool,
      branchId: String(link?.["branch_id"] ?? ""),
      approved: link?.["approved"] === true,
    };
    setDraft(next);
    setOriginal(next);
  }, [targetSchool, disabled, schools, links]);
  const valid =
    !!draft &&
    schools.some((s) => s["id"] === draft.schoolId) &&
    branches.some((b) => b["external_id"] === draft.branchId);
  const change = (next: BranchDraft) => {
    setDraft(next);
    onDirty(JSON.stringify(next) !== JSON.stringify(original));
  };
  const cancel = () => {
    setDraft(null);
    setOriginal(null);
    onDirty(false);
  };
  const rowList = schools
    .map((s) => ({
      school: s,
      link: links.find((l) => l["school_id"] === s["id"] && !l["cancelled_at"]),
    }))
    .filter(
      ({ school, link }) =>
        String(school["name"] ?? "").includes(q) &&
        (filter === "all" ||
          (filter === "linked") ===
            (!!link && usableBranchLink(link, connection, branches, today))),
    );
  return (
    <Card title="ربط فروع ركاز" defaultOpen>
      <div className="mb-3 grid gap-2 sm:grid-cols-2">
        <Input
          aria-label="بحث في الفروع"
          disabled={!!draft}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            onFilters?.(e.target.value, filter);
          }}
          placeholder="بحث باسم فرع ركاز"
        />
        <select
          aria-label="تصفية ربط الفروع"
          disabled={!!draft}
          className={SELECT}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            onFilters?.(q, e.target.value);
          }}
        >
          <option value="all">جميع الفروع</option>
          <option value="linked">مرتبط ومفعّل</option>
          <option value="missing">يحتاج ربطًا أو مراجعة</option>
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-sm">
          <thead>
            <tr>
              {["فرع ركاز", "فرع وافق", "حالة الربط", "التفعيل", "الإجراء"].map((h) => (
                <th key={h} className="p-3 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rowList.map(({ school, link }) => {
              const usable = !!link && usableBranchLink(link, connection, branches, today);
              return (
                <tr key={String(school["id"])} className="border-t">
                  <td className="p-3">{String(school["name"])}</td>
                  <td className="p-3">
                    {wafeqNames(
                      branches.find((b) => b["external_id"] === link?.["branch_id"]) ?? {},
                    ).primary || (link ? "مرجع تاريخي — غير متاح" : "غير مرتبط")}
                  </td>
                  <td className="p-3">
                    <Badge>{usable ? "متحقق" : "يحتاج مراجعة"}</Badge>
                  </td>
                  <td className="p-3">{usable ? "مفعّل" : "غير مفعّل"}</td>
                  <td className="p-3">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={disabled || !!draft || saving}
                      onClick={() => {
                        const next = {
                          id: link ? String(link["id"]) : null,
                          schoolId: String(school["id"]),
                          branchId: String(link?.["branch_id"] ?? ""),
                          approved: link?.["approved"] === true,
                        };
                        setDraft(next);
                        setOriginal(next);
                      }}
                    >
                      تعديل
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rowList.length && <EmptyState title="لا توجد فروع مطابقة" />}
      {draft && (
        <form
          className="mt-4 grid gap-3 rounded-lg border p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid || disabled || saving) return;
            if (!(await ask("حفظ تغييرات الربط في ركاز فقط، مع إبقاء المستندات التاريخية كما هي؟")))
              return;
            setSaving(true);
            try {
              await onSave(draft);
              toast.success("حُفظ ربط الفرع", {
                duration: 5000,
                closeButton: true,
              });
              cancel();
            } catch (e) {
              toast.error(arabicError(e), {
                description: "راجع اتصال وافق وصلاحيتك ثم أعد المحاولة.",
                duration: 5000,
                closeButton: true,
              });
            } finally {
              setSaving(false);
            }
          }}
        >
          <h4 className="font-semibold">
            تعديل ربط {String(schools.find((s) => s["id"] === draft.schoolId)?.["name"])}
          </h4>
          <WafeqSearchPick
            label="فرع وافق"
            value={draft.branchId}
            disabled={disabled || saving}
            options={branches.map((b) => ({
              id: String(b["external_id"]),
              label: wafeqNames(b).primary,
              keywords: wafeqNames(b).primary,
            }))}
            onChange={(branchId) => change({ ...draft, branchId })}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              disabled={disabled || saving}
              checked={draft.approved}
              onChange={(e) => change({ ...draft, approved: e.target.checked })}
            />
            راجعت الربط وأفعّله للاستخدام
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={!valid || disabled || saving}>
              حفظ التغييرات
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={cancel}>
              إلغاء
            </Button>
          </div>
        </form>
      )}
      {links.some((l) => l["cancelled_at"]) && (
        <WafeqDetailPanel title="الروابط التاريخية" className="mt-3">
          <div className="max-h-48 space-y-2 overflow-y-auto">
            {links
              .filter((l) => l["cancelled_at"])
              .map((l) => (
                <p key={String(l["id"])} className="text-sm">
                  {String(schools.find((s) => s["id"] === l["school_id"])?.["name"] ?? "فرع سابق")}{" "}
                  — محفوظ للتاريخ ولا يُستخدم
                </p>
              ))}
          </div>
        </WafeqDetailPanel>
      )}
    </Card>
  );
}
type Resource = "customers" | "suppliers" | "items" | "tax_rates" | "payment_accounts";
export function ReferenceTable({
  orgId,
  connectionId,
  title,
  resources,
  area = "technical",
}: {
  orgId: string;
  connectionId: string;
  title: string;
  resources: { value: Resource; label: string }[];
  area?: "technical" | "financial";
}) {
  const search = useSearch({ strict: false });
  const filters = wafeqSearch(search as Record<string, unknown>);
  const navigate = useNavigate();
  const update = (values: Record<string, string>) =>
    void navigate({
      to: area === "technical" ? "/app/integrations" : "/app/finance",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        ...values,
      })) as never,
      replace: true,
    });
  const resource = resources.some((r) => r.value === filters.wf_filter)
    ? (filters.wf_filter as Resource)
    : resources[0]!.value;
  const q = filters.wf_q ?? "";
  const rawOffset = Number(filters.wf_offset);
  const offset =
    Number.isInteger(rawOffset) && rawOffset >= 0 && rawOffset <= 1000000 ? rawOffset : 0;
  const get = useServerFn(getWafeqSetupReference);
  const query = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "phase1-reference", resource, q, offset],
    queryFn: async () => {
      const page = await get({
        data: { orgId, connectionId, resource, q, offset },
      });
      if (!page || !Array.isArray(page.items) || typeof page.total !== "number")
        throw new Error("تعذر قراءة المراجع");
      return page;
    },
  });
  return (
    <Card title={title}>
      <div className="mb-3 grid gap-2 sm:grid-cols-2">
        <Input
          aria-label={`بحث في ${title}`}
          placeholder="بحث بالاسم أو رمز الصنف"
          value={q}
          onChange={(e) => update({ wf_q: e.target.value, wf_offset: "" })}
        />
        <select
          aria-label={`تصفية ${title}`}
          className={SELECT}
          value={resource}
          onChange={(e) => update({ wf_filter: e.target.value, wf_offset: "" })}
        >
          {resources.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message="تعذر قراءة المراجع" onRetry={() => void query.refetch()} />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="p-3 text-start">الاسم</th>
                  <th className="p-3 text-start">الرمز</th>
                  <th className="p-3 text-start">آخر تحديث</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((r) => (
                  <tr key={String(r["external_id"])} className="border-t">
                    <td className="p-3">{wafeqNames(r).primary || "مرجع بلا اسم"}</td>
                    <td className="p-3">
                      <bdi>{String(r["sku"] || r["account_code"] || "—")}</bdi>
                    </td>
                    <td className="p-3">{fmt(r["synced_at"] as string)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!query.data.items.length && <EmptyState title="لا توجد مراجع مطابقة" />}
          <div className="mt-3 flex items-center gap-3 text-sm">
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => update({ wf_offset: String(Math.max(0, offset - 50)) })}
            >
              السابق
            </Button>
            <span>{query.data.total} سجلًا</span>
            <Button
              variant="outline"
              disabled={offset + 50 >= query.data.total}
              onClick={() => update({ wf_offset: String(offset + 50) })}
            >
              التالي
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
function MissingItems({
  items,
  kind,
}: {
  items: { kind: string; label: string; school_name: string }[];
  kind?: string;
}) {
  const filtered = items.filter((i) => !kind || i.kind === kind);
  return (
    <Card title="نواقص الربط">
      <div className="max-h-64 space-y-2 overflow-auto">
        {filtered.map((i, n) => (
          <p key={n} className="rounded-lg border p-2 text-sm">
            {i.school_name} — {i.label} — يحتاج ربطًا أو مراجعة
          </p>
        ))}
      </div>
      {!filtered.length && (
        <p className="text-sm text-muted-foreground">
          لا توجد نواقص في المصادر المهيأة؛ لا يعني ذلك اكتمال بقية المراحل.
        </p>
      )}
    </Card>
  );
}
