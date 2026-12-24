import { wafeqRecord, wafeqText } from "@/lib/wafeq-display";
import { WafeqSchoolReadiness, schoolHasLiveLink } from "./wafeq-school-readiness";
import { WafeqSection as Card } from "./wafeq-ui";
import { Link, useSearch, useNavigate, useBlocker } from "@tanstack/react-router";
import { WafeqPhase1Workspace } from "./wafeq-phase1";
import { oauthMessage } from "@/lib/wafeq-oauth-result";
import { normalizeWafeqReference, wafeqNames } from "@/lib/wafeq-display";
import { WafeqCustomerMatching } from "./wafeq-customers";
import { WafeqPriorReview } from "./wafeq-prior";
import { WafeqDocuments } from "./wafeq-documents";
import { WafeqFindingEvidence } from "./wafeq-finding";
import { WafeqScopes } from "./wafeq-scopes";
import {
  TECHNICAL_SECTIONS,
  FINANCE_SECTIONS,
  POLICY_GROUPS,
  wafeqSearch,
} from "@/lib/wafeq-model";
import { WafeqPolicyForm } from "./wafeq-policy-form";
import { WafeqOperations } from "./wafeq-operations";
import { WafeqBulkInvoices } from "./wafeq-bulk-invoices";
import { WafeqConnectionSecurity } from "./wafeq-security";
import { WafeqSyncMonitor, useWafeqLiveRefresh } from "./wafeq-sync-monitor";
import { syncSummary } from "@/lib/wafeq-sync-stats";
import { WafeqOAuthRedirectField } from "./wafeq-oauth-redirect";
import { WafeqMappingManager, WafeqSchoolLinks, WafeqSetupProgress } from "./wafeq-setup";
import { WafeqTaxIdentityManager } from "./wafeq-tax-identity";
import { setupConnectionReady } from "@/lib/wafeq-phase1";
import {
  WafeqWorkspaceHeader,
  WafeqUnavailableConnection,
  WafeqSchoolPicker,
  useWafeqConnectionScope,
} from "./wafeq-workspace-context";
import { financePanel, isWafeqEditorChange } from "./wafeq-workspace-state";
import { WafeqFollowUp } from "./wafeq-follow-up";
import { WafeqPhase2Contacts, WafeqPhase2Items } from "./wafeq-phase2";
import { WafeqPhase2ServiceBindings } from "./wafeq-phase2-services";
import { WafeqPaymentLinks } from "./wafeq-payment-links";
import { channelTarget } from "@/components/student-finance/channel-workspace-state";
import { ReferenceTable } from "./wafeq-phase1";
import { referenceEmptyReason } from "@/lib/wafeq-setup";
import { prepareWafeqOutboxOperations } from "@/lib/wafeq-financial.functions";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { arabicError } from "@/lib/session";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { PageSections } from "@/components/ui/page-sections";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ask, askText } from "@/components/confirm";
import { Card as PlainCard, Badge, rpc, fmt } from "./shared";
import {
  saveWafeqConnection,
  testWafeqConnection,
  syncWafeqReference,
  startWafeqOAuth,
  revokeWafeqConnection,
  setWafeqConnectionDisabled,
  archiveWafeqConnection,
  deleteWafeqConnection,
  syncWafeqEvents,
} from "@/lib/wafeq.functions";
import {
  WAFEQ_LOGO,
  STATUS_LABELS,
  RESOURCE_LABELS,
  REFERENCE_KEYS,
  POLICY_LABELS,
  OPERATION_LABELS,
  type WafeqResource,
  type WafeqStatus,
  type PolicyCode,
} from "@/lib/wafeq-model";

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : [];
const text = (v: unknown): string =>
  typeof v === "string" || typeof v === "number" ? String(v) : "—";
const idOf = (r: Row) => String(r["wafeq_id"] ?? r["external_id"] ?? r["id"] ?? "");
const nameOf = (r: Row) => wafeqNames(r).primary || text(r["label"] ?? "مرجع بلا اسم");
function Status({ value: input }: { value?: unknown }) {
  const value = wafeqText(input);
  const label =
    STATUS_LABELS[value as WafeqStatus] ?? OPERATION_LABELS[value ?? ""] ?? "حالة غير معروفة";
  return (
    <Badge
      cls={
        value === "connected" || value === "confirmed"
          ? "bg-success/15 text-success"
          : value === "invalid" || value === "failed"
            ? "bg-destructive/15 text-destructive"
            : undefined
      }
    >
      {label}
    </Badge>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Pick({
  label,
  value,
  onChange,
  options,
  disabled = false,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Row[];
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <Field label={label}>
      <select
        className={`${SELECT} w-full`}
        value={value}
        required={required}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">اختر…</option>
        {options.map((r) => (
          <option key={idOf(r)} value={idOf(r)}>
            {nameOf(r)}
          </option>
        ))}
      </select>
    </Field>
  );
}
const useOverview = (orgId: string) =>
  useQuery({
    queryKey: ["wafeq", orgId, "overview"],
    enabled: !!orgId,
    queryFn: () => rpc<Row>("wf_overview", { _org: orgId }),
  });
export function WafeqCard({ orgId, onManage }: { orgId: string; onManage?: () => void }) {
  const q = useOverview(orgId);
  return (
    <div dir="rtl">
      <PlainCard
        title="وافق Wafeq"
        action={<img src={WAFEQ_LOGO} alt="وافق" className="h-9 w-24 object-contain" />}
      >
        <p className="mb-3 text-sm text-muted-foreground">
          ربط المرجع المحاسبي الرسمي دون إنشاء دفتر موازٍ.
        </p>
        {q.isPending ? (
          <LoadingState rows={1} />
        ) : q.isError ? (
          <ErrorState message="تعذر تحميل حالة وافق" onRetry={() => void q.refetch()} />
        ) : rows(q.data?.["connections"]).length ? (
          <div className="space-y-2">
            {rows(q.data?.["connections"]).map((c) => (
              <div key={wafeqText(c["id"])} className="flex flex-wrap justify-between gap-2">
                <span>{text(c["name"])}</span>
                <Status value={c["status"]} />
              </div>
            ))}
          </div>
        ) : (
          <Status value="disconnected" />
        )}
        {onManage && (
          <Button className="mt-4 w-full" variant="outline" onClick={onManage}>
            إدارة وافق
          </Button>
        )}
      </PlainCard>
    </div>
  );
}
const blankConnection = () => ({
  name: "",
  environment: "demo" as "demo" | "test" | "live",
  authMethod: "api_key" as "api_key" | "oauth",
  apiKey: "",
  oauthClientId: "",
  oauthClientSecret: "",
  webhookSecret: "",
});
type Run = (work: () => Promise<unknown>, message?: string) => Promise<void>;
export function WafeqWorkspace({
  orgId,
  delegated = false,
  initialMethod = "api_key",
  area = "technical",
}: {
  orgId: string;
  delegated?: boolean;
  initialMethod?: "api_key" | "oauth";
  area?: "technical" | "financial";
}) {
  const scopeSearch = wafeqSearch(useSearch({ strict: false }) as Record<string, unknown>);
  const scopeKey = `${orgId}:${scopeSearch.wf_connection ?? ""}:${scopeSearch.wf_school ?? ""}`;
  // Remount on scope changes: secrets, selected connection, and drafts never cross organizations.
  return (
    <div className="space-y-3">
      {area === "technical" && !delegated ? (
        <WafeqPhase1Workspace
          key={scopeKey}
          orgId={orgId}
          initialMethod={initialMethod}
          renderSettings={(props) => <ConnectionForm {...props} />}
        />
      ) : (
        <Workspace
          key={`${scopeKey}:${delegated}:${initialMethod}`}
          orgId={orgId}
          delegated={delegated}
          initialMethod={initialMethod}
          area={area}
        />
      )}
    </div>
  );
}

function Workspace({
  orgId,
  delegated,
  initialMethod,
  area,
}: {
  orgId: string;
  delegated: boolean;
  initialMethod: "api_key" | "oauth";
  area: "technical" | "financial";
}) {
  const cache = useQueryClient();
  const overview = useOverview(orgId);
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const filters = wafeqSearch(search as Record<string, unknown>);
  const sections = area === "technical" ? TECHNICAL_SECTIONS : FINANCE_SECTIONS;
  const section =
    area === "financial"
      ? financePanel(filters.wf_tab)
      : sections.some((x) => x.value === filters.wf_tab)
        ? filters.wf_tab!
        : "overview";
  const selected = filters.wf_connection ?? "";
  const update = (values: Record<string, string>) =>
    void navigate({
      to: area === "technical" ? "/app/integrations" : "/app/finance",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        ...values,
      })) as never,
      replace: true,
      resetScroll: false,
    });
  const setSection = (wf_tab: string) => update({ wf_tab });
  const setSelected = (wf_connection: string) =>
    void navigate({
      to: area === "technical" ? "/app/integrations" : "/app/finance",
      search: {
        ...(area === "technical" ? { tab: "services", svc: "wafeq" } : { v: "wafeq" }),
        wf_tab: section,
        wf_connection,
      } as never,
      replace: true,
    });
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const connections = rows(overview.data?.["connections"]);
  const scope = useWafeqConnectionScope(orgId, connections, selected || undefined, creating);
  const connection = scope.connection as Row | undefined;
  const [dirty, setDirty] = useState(false);
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  // The shared confirmation dialog stacks above open editors and stays reachable by keyboard and screen readers.
  useEffect(() => {
    if (blocker["status"] !== "blocked") return;
    let live = true;
    void ask("هل تريد مغادرة المحرر دون حفظ؟ لن تنتقل المسودة إلى اتصال أو مدرسة أخرى.", {
      destructive: true,
      ok: "مغادرة دون حفظ",
    }).then((leave) => {
      if (!live) return;
      if (leave) {
        setDirty(false);
        blocker.proceed?.();
      } else blocker.reset?.();
    });
    return () => {
      live = false;
    };
  }, [blocker["status"]]);
  const connectionId = String(connection?.["id"] ?? "");
  const args = { _org: orgId, _connection: connectionId };
  const monitor = useWafeqLiveRefresh(orgId, connectionId, !delegated);
  const details = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "details"],
    enabled: !!connectionId,
    queryFn: () => rpc<Row>("wf_details", args),
  });
  const readiness = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "readiness"],
    enabled: !!connectionId,
    queryFn: () => rpc<Row>("wf_readiness", args),
  });
  const audit = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "audit"],
    enabled: !!connectionId && section === "audit",
    queryFn: () => rpc<Row[] | Row>("wf_audit_list", args),
  });
  const save = useServerFn(saveWafeqConnection),
    test = useServerFn(testWafeqConnection),
    sync = useServerFn(syncWafeqReference),
    oauth = useServerFn(startWafeqOAuth),
    revoke = useServerFn(revokeWafeqConnection),
    disable = useServerFn(setWafeqConnectionDisabled),
    archive = useServerFn(archiveWafeqConnection),
    remove = useServerFn(deleteWafeqConnection);
  const syncEvents = useServerFn(syncWafeqEvents);
  const prepareOutbox = useServerFn(prepareWafeqOutboxOperations);
  const run: Run = async (work, message = "تم تنفيذ الإجراء") => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await work();
      if (result !== null) {
        setDirty(false);
        toast.success(typeof result === "string" ? result : message, {
          duration: 5000,
          closeButton: true,
        });
      }
    } catch (error) {
      toast.error(arabicError(error), {
        description: "تحقق من الصلاحية والاتصال ثم أعد المحاولة بعد معالجة السبب.",
        duration: 5000,
        closeButton: true,
      });
    } finally {
      await cache.invalidateQueries({ queryKey: ["wafeq", orgId] });
      setBusy(false);
    }
  };
  const [policyScope, setPolicyScope] = useState({
    connectionId: "",
    schoolId: "",
  });
  const d = details.data ?? {};
  const linkedPolicySchools = rows(overview.data?.["schools"]).filter((s) =>
    rows(d["links"]).some(
      (link) => link["school_id"] === s["id"] && link["approved"] === true && !link["cancelled_at"],
    ),
  );
  const selectedPolicySchool =
    policyScope.connectionId === connectionId &&
    linkedPolicySchools.some((s) => String(s["id"]) === policyScope.schoolId)
      ? policyScope.schoolId
      : linkedPolicySchools.some((s) => String(s["id"]) === filters.wf_school)
        ? filters.wf_school!
        : "";
  const invalidSchool =
    !!(filters.wf_school || filters.wf_doc_school) &&
    [filters.wf_school, filters.wf_doc_school]
      .filter(Boolean)
      .some((id) => !rows(overview.data?.["schools"]).some((s) => String(s["id"]) === id));

  // Reference rows are never rendered as JSON; only official IDs and safe labels are used.
  const refs = (resource: WafeqResource): Row[] => {
    const key = REFERENCE_KEYS[resource];
    if (!Array.isArray(d["reference"]))
      return rows(wafeqRecord(d["reference"])[key]).map(normalizeWafeqReference);
    return rows(d["reference"])
      .filter((r) => r["resource"] === key)
      .map((r) => normalizeWafeqReference({ ...(r["payload"] ?? {}), ...r }));
  };
  const base = { orgId, connectionId };
  const [organizations, setOrganizations] = useState<Row[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  async function doTest() {
    await run(async () => {
      const result = await test({
        data: { ...base, ...(organizationId ? { organizationId } : {}) },
      });
      if ("requiresOrganization" in result && result.requiresOrganization) {
        setOrganizations(result.organizations);
        return "اختر المنشأة الرسمية، اعتمد قراءتها ثم أعد الاختبار";
      }
      setOrganizations([]);
      if (!result.ok) throw new Error(result.error);
      return undefined;
    }, "اكتمل الاختبار؛ حالة الاتصال أدناه من الخادم فقط");
  }
  const editable = !delegated && !busy && connection?.["status"] !== "archived";
  const technical = area === "technical";
  return (
    <div
      dir="rtl"
      className="space-y-4 font-sans"
      onChangeCapture={(e) => {
        const target = e.target as HTMLElement;
        if (isWafeqEditorChange(target)) setDirty(true);
      }}
    >
      {overview.isPending ? (
        <LoadingState />
      ) : overview.isError ? (
        <ErrorState message="تعذر تحميل اتصالات وافق" onRetry={() => void overview.refetch()} />
      ) : (
        <>
          <WafeqWorkspaceHeader
            area={area}
            connection={connection}
            connections={connections}
            schools={rows(overview.data?.["schools"])}
            filters={filters}
            disabled={busy}
            delegated={delegated}
            monitor={monitor.data}
            pending={!delegated && monitor.isPending}
            failed={monitor.isError || delegated}
            onConnection={(v) => {
              setSelected(v);
              setCreating(false);
              setOrganizations([]);
              setOrganizationId("");
            }}
            onSchool={(wf_school) =>
              update({
                wf_school,
                wf_connection: connectionId,
                wf_doc_school: "",
                wf_doc_student: "",
                wf_q: "",
                wf_filter: "",
                wf_offset: "",
                wf_detail: "",
                wf_payment: "",
                wf_outlet: "",
              })
            }
          />
          {scope.unavailable && <WafeqUnavailableConnection />}
          {technical && (
            <PageSections
              label="أقسام الاتصال"
              items={sections}
              value={section}
              onValueChange={setSection}
            />
          )}
          <div className="min-w-0 space-y-4">
            {"oauth" in search && search.oauth && (
              <p
                role={
                  search.oauth === "connected" || search.oauth === "select_organization"
                    ? "status"
                    : "alert"
                }
                className="rounded-lg border p-3 text-sm"
              >
                {oauthMessage(search.oauth)}
              </p>
            )}
            {section === "connection" ? (
              <>
                <ConnectionForm
                  key={connectionId || "new"}
                  orgId={orgId}
                  connection={connection}
                  initialMethod={initialMethod}
                  disabled={!editable}
                  run={run}
                  save={async (data) => {
                    const result = await save({ data });
                    setSelected(result["id"]);
                    setCreating(false);
                    if (data.authMethod === "api_key") {
                      const checked = await test({
                        data: { orgId, connectionId: result["id"] },
                      });
                      if ("requiresOrganization" in checked && checked.requiresOrganization) {
                        setOrganizations(checked.organizations);
                        return "حُفظ الاتصال؛ اختر المنشأة الرسمية واعتمد قراءتها ثم أعد الاختبار.";
                      }
                      if (!checked.ok)
                        return "حُفظ الاتصال ولم يثبت نجاح الاختبار. اعتمد اكتشاف المنشآت للقراءة قبل المحاولة التالية.";
                      return "حُفظ الاتصال وثبتت هوية المنشأة.";
                    }
                    return "حُفظ الاتصال؛ اعتمد القراءة ثم ابدأ تفويض OAuth.";
                  }}
                />
                <Card title="متطلبات الاتصال التجريبي">
                  <p className="text-sm">
                    أدخل الاعتمادات في الحقول الآمنة فقط. الاتصال الخارجي يحتاج تصريح قراءة مستقلًا
                    مرتبطًا بهذا الاتصال وإصداره ومعرف منشأة Demo الرسمية؛ اختيار «تجريبية» وحده لا
                    يكفي.
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    حفظ المفتاح ليس نجاح اتصال. بعد التحقق من المنشأة، تُقرأ المراجع المصرح بها فقط.
                    إنشاء المستندات والإرسال الضريبي والإنتاج تظل معطّلة وتحتاج موافقة منفصلة.
                  </p>
                </Card>
                {connectionId && (
                  <Card title="إجراءات الاتصال">
                    <div className="flex flex-wrap gap-2">
                      {connection?.["status"] !== "archived" && (
                        <Button
                          disabled={!editable || connection?.["status"] === "disabled"}
                          onClick={() => void doTest()}
                        >
                          اختبار الاتصال للقراءة
                        </Button>
                      )}
                      {connection?.["auth_method"] === "oauth" &&
                        connection?.["status"] !== "archived" && (
                          <Button
                            disabled={!editable || connection?.["status"] === "disabled"}
                            variant="outline"
                            onClick={() =>
                              void run(async () => {
                                if (!(await ask("بدء تفويض وافق عبر OAuth؟"))) return null;
                                const result = await oauth({ data: base });
                                const url = new URL(result.url);
                                if (url.protocol !== "https:" || url.hostname !== "app.wafeq.com")
                                  throw new Error("unsafe_redirect");
                                window.location.assign(url.href);
                                return null;
                              })
                            }
                          >
                            بدء OAuth
                          </Button>
                        )}
                      {connection?.["status"] !== "archived" && (
                        <Button
                          disabled={!editable}
                          variant="outline"
                          onClick={() =>
                            void run(
                              async () => {
                                const reason = await askText(
                                  connection?.["status"] === "disabled"
                                    ? "سبب إعادة تمكين الاتصال"
                                    : "سبب تعطيل الاتصال",
                                  { required: true },
                                );
                                if (reason === null) return;
                                await disable({
                                  data: {
                                    ...base,
                                    disabled: connection?.["status"] !== "disabled",
                                    reason,
                                  },
                                });
                              },
                              connection?.["status"] === "disabled"
                                ? "أُعيد تمكين الاتصال؛ اختبار المنشأة مطلوب قبل المزامنة"
                                : "عُطّل الاتصال مؤقتًا",
                            )
                          }
                        >
                          {connection?.["status"] === "disabled" ? "إعادة تمكين" : "تعطيل"}
                        </Button>
                      )}
                      {connection?.["status"] !== "archived" && (
                        <Button
                          disabled={!editable}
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
                              return "أُلغي التفويض ومُسحت الاعتمادات المحلية";
                            })
                          }
                        >
                          إلغاء التفويض
                        </Button>
                      )}
                      {connection?.["status"] !== "archived" && (
                        <Button
                          disabled={!editable}
                          variant="outline"
                          onClick={() =>
                            void run(async () => {
                              const reason = await askText(
                                "سبب أرشفة الاتصال؛ ستتوقف قراءته ومزامنته مع بقاء سجلاته",
                                { required: true },
                              );
                              if (reason === null) return null;
                              await archive({ data: { ...base, reason } });
                              cache.setQueryData(
                                ["wafeq", orgId, "overview"],
                                (current: Row | undefined) =>
                                  current
                                    ? {
                                        ...current,
                                        connections: rows(current["connections"]).map((c) =>
                                          c["id"] === connectionId
                                            ? { ...c, status: "archived" }
                                            : c,
                                        ),
                                      }
                                    : current,
                              );
                              cache.removeQueries({
                                queryKey: ["wafeq", orgId, connectionId, "scopes"],
                              });
                              return "أُرشف الاتصال وحُفظت سجلاته ومراجعه";
                            })
                          }
                        >
                          أرشفة الاتصال
                        </Button>
                      )}
                      {connection?.["can_delete"] === true &&
                        connection?.["status"] !== "archived" && (
                          <Button
                            disabled={!editable}
                            variant="destructive"
                            onClick={() =>
                              void run(async () => {
                                if (
                                  !(await ask(
                                    `حذف الاتصال «${connection?.["name"]}» نهائيًا؟ لا يمكن التراجع، ولن تُحذف سجلات التدقيق.`,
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
                                          connections: rows(current["connections"]).filter(
                                            (c) => c["id"] !== connectionId,
                                          ),
                                        }
                                      : current,
                                );
                                cache.removeQueries({
                                  queryKey: ["wafeq", orgId, connectionId],
                                });
                                setSelected("");
                                setCreating(false);
                                setOrganizations([]);
                                setOrganizationId("");
                                return "حُذف الاتصال غير المستخدم نهائيًا وبقي سجل التدقيق";
                              })
                            }
                          >
                            حذف نهائي
                          </Button>
                        )}
                    </div>
                    {connection?.["status"] === "archived" ? (
                      <p className="mt-3 text-sm text-muted-foreground">
                        الاتصال مؤرشف للقراءة فقط؛ اعتماداته ممسوحة وسجلاته ومراجعه محفوظة.
                      </p>
                    ) : connection?.["can_delete"] === false ? (
                      <p className="mt-3 text-sm text-muted-foreground">
                        الحذف غير متاح لوجود سجلات أو إعدادات مرتبطة؛ استخدم الأرشفة للحفاظ عليها.
                      </p>
                    ) : null}
                    {organizations.length > 0 && (
                      <div className="mt-3">
                        <Pick
                          label="المنشأة المطلوبة للاختبار"
                          options={organizations}
                          value={organizationId}
                          onChange={setOrganizationId}
                          disabled={!editable}
                        />
                      </div>
                    )}
                  </Card>
                )}
                {connectionId && !delegated && (
                  <WafeqConnectionSecurity
                    key={`${connectionId}:${connection?.["revision"]}`}
                    orgId={orgId}
                    connectionId={connectionId}
                    revision={Number(connection?.["revision"] ?? 1)}
                    organization={String(connection?.["wafeq_organization_id"] ?? "")}
                    organizations={organizations}
                    selectedOrganization={organizationId}
                    onSelectOrganization={setOrganizationId}
                    events={rows(d["events"])}
                    disabled={!editable}
                    run={run}
                  />
                )}
              </>
            ) : !connectionId ? (
              <EmptyState
                title="لا يوجد اتصال محدد"
                hint="أضف اتصالًا أو اختر اتصالًا قائمًا لعرض بياناته الفعلية."
              />
            ) : invalidSchool ? (
              <ErrorState message="المدرسة المطلوبة غير متاحة ضمن نطاقك؛ اختر نطاقًا مصرحًا قبل عرض البيانات." />
            ) : details.isPending ? (
              <LoadingState />
            ) : details.isError ? (
              <ErrorState
                message="تعذر تحميل تفاصيل الاتصال"
                onRetry={() => void details.refetch()}
              />
            ) : (
              <>
                {section === "overview" &&
                  technical &&
                  connectionId &&
                  connection?.["status"] !== "archived" && (
                    <WafeqScopes orgId={orgId} connectionId={connectionId} />
                  )}
                {section === "overview" && technical && (
                  <Card title="حالة الاتصال">
                    <Status value={connection?.["status"]} />
                    <p className="mt-3 text-sm">
                      وضع المالية: {text(overview.data?.["sf_mode"])}. لا يعني حفظ الإعدادات نجاح
                      الاتصال أو السماح بالإرسال.
                    </p>
                    <p className="mt-2 text-sm">
                      الإرسال المالي:{" "}
                      {connection?.["financial_posting_enabled"]
                        ? "مفتوح للأعوام المعتمدة فقط"
                        : "مغلق"}
                      ؛ الفواتير الجديدة تخرج كمسودات ولا تُرسل ضريبيًا من هذه الصفحة.
                    </p>
                    <dl className="mt-3 grid gap-2 text-sm">
                      <dt>نوع المصادقة</dt>
                      <dd>{text(connection?.["auth_method"])}</dd>
                      <dt>المنشأة المرتبطة</dt>
                      <dd>
                        {wafeqNames(refs("organization")[0] ?? {}).primary ||
                          text(connection?.["wafeq_organization_id"])}
                      </dd>
                      <dt>آخر اختبار اتصال</dt>
                      <dd>{fmt(wafeqText(connection?.["last_test_at"]))}</dd>
                      <dt>آخر مزامنة تقنية</dt>
                      <dd>{fmt(wafeqText(connection?.["last_sync_at"]))}</dd>
                      <dt>حالة Webhooks</dt>
                      <dd>
                        {rows(d["events"]).length
                          ? "أحداث مستلمة — راجع حالاتها"
                          : "لم تثبت أحداث مستلمة"}
                      </dd>
                    </dl>
                  </Card>
                )}
                {section === "overview" && !technical && connection && (
                  <WafeqSchoolReadiness
                    connection={connection}
                    monitor={monitor.data}
                    school={rows(overview.data?.["schools"]).find(
                      (s) => s["id"] === filters.wf_school,
                    )}
                    linked={schoolHasLiveLink(
                      rows(d["links"]),
                      filters.wf_school ?? "",
                      new Intl.DateTimeFormat("en-CA", {
                        timeZone: "Asia/Riyadh",
                        year: "numeric",
                        month: "2-digit",
                        day: "2-digit",
                      }).format(new Date()),
                    )}
                    readiness={readiness.data}
                    pending={readiness.isPending || (!delegated && monitor.isPending)}
                    failed={readiness.isError || monitor.isError}
                    delegated={delegated}
                    onStep={(value) =>
                      void navigate({
                        to: "/app/integrations",
                        search: {
                          ...search,
                          ...filters,
                          tab: "services",
                          svc: "wafeq",
                          wf_connection: connectionId,
                          wf_tab: "connection",
                          wf_step: String(value),
                        } as never,
                      })
                    }
                    onFollowUp={() => update({ wf_tab: "overview" })}
                  />
                )}
                {section === "overview" && !technical && (
                  <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                    <div className="min-w-0">
                      <WafeqFollowUp
                        data={readiness.data}
                        pending={readiness.isPending}
                        failed={readiness.isError}
                        findings={rows(d["findings"])}
                        schools={rows(overview.data?.["schools"]).filter(
                          (s) => !filters.wf_school || s["id"] === filters.wf_school,
                        )}
                        delegated={delegated}
                        onOpen={(panel, school, code, method, outlet) => {
                          const validSchool = rows(overview.data?.["schools"]).some(
                            (s) => String(s["id"]) === school,
                          )
                            ? school
                            : (filters.wf_school ?? "");
                          if (panel === "channels") {
                            void navigate({
                              to: "/app/finance",
                              search: channelTarget(
                                search as Record<string, unknown>,
                                validSchool,
                                method,
                                outlet,
                              ) as never,
                            });
                            return;
                          }
                          if (panel === "schools" || panel === "connection") {
                            void navigate({
                              to: "/app/integrations",
                              search: {
                                tab: "services",
                                svc: "wafeq",
                                wf_connection: connectionId,
                                wf_tab: "connection",
                                wf_school: validSchool,
                                wf_step: panel === "schools" ? "3" : "2",
                                wf_operation: panel === "schools" ? "missing" : "",
                              },
                            });
                            return;
                          }
                          update({
                            wf_tab: panel,
                            wf_school: validSchool,
                            wf_filter: code.startsWith("finding:")
                              ? code
                              : code
                                ? `missing:${code}`
                                : "",
                            wf_offset: "",
                            wf_operation: "",
                          });
                        }}
                      />
                    </div>
                    <div className="min-w-0">
                      <WafeqOperations
                        orgId={orgId}
                        connectionId={connectionId}
                        schools={rows(overview.data?.["schools"])}
                        delegated={delegated}
                        compact
                      />
                    </div>
                  </div>
                )}
                {section === "schools" && (
                  <WafeqSchoolLinks
                    key={connectionId}
                    orgId={orgId}
                    schools={rows(overview.data?.["schools"])}
                    links={rows(d["links"])}
                    refs={refs}
                    disabled={!editable}
                    run={run}
                    onSave={(p) =>
                      run(async () => {
                        if (!(await ask("حفظ ربط المدرسة بالمراجع الرسمية المختارة؟"))) return null;
                        await rpc("wf_school_link_save", {
                          _org: orgId,
                          _id: p["id"] ?? null,
                          _p: { ...p, connection_id: connectionId },
                        });
                        return "حُفظ ربط المدرسة";
                      })
                    }
                  />
                )}
                {section === "accounts" && (
                  <>
                    <Card title="دليل الحسابات ومراكز التكلفة" collapsible>
                      <ReferenceList
                        title="الحسابات المتزامنة"
                        resource="accounts"
                        data={refs("accounts")}
                      />
                      <ReferenceList
                        title="مراكز التكلفة"
                        resource="costCenters"
                        data={refs("costCenters")}
                      />
                    </Card>
                    <WafeqMappingManager
                      key={`${connectionId}:accounts:${filters.wf_school ?? ""}:${filters.wf_filter ?? ""}`}
                      orgId={orgId}
                      connectionId={connectionId}
                      kinds={["expense", "discount", "receivable"]}
                      mappings={rows(d["mappings"])}
                      schools={rows(overview.data?.["schools"])}
                      refs={refs}
                      disabled={!editable}
                      onSave={saveMapping}
                      run={run}
                    />
                  </>
                )}
                {section === "customers" && (
                  <>
                    {!delegated && setupConnectionReady(connection) ? (
                      <WafeqPhase2Contacts
                        key={`${connectionId}:contacts`}
                        orgId={orgId}
                        connectionId={connectionId}
                        onDirty={setDirty}
                      />
                    ) : (
                      <WafeqCustomerMatching
                        key={`${connectionId}:cm`}
                        orgId={orgId}
                        connectionId={connectionId}
                        owner={!delegated}
                        customers={refs("customers")}
                      />
                    )}
                    {!delegated && setupConnectionReady(connection) && (
                      <WafeqCustomerMatching
                        key={`${connectionId}:legacy`}
                        orgId={orgId}
                        connectionId={connectionId}
                        owner
                        customers={refs("customers")}
                        title="روابط العملاء السابقة — فك الربط والمطابقة اليدوية"
                      />
                    )}
                    <ReferenceList
                      title="مراجع الموردين"
                      resource="suppliers"
                      data={refs("suppliers")}
                    />
                    <p className="text-sm text-muted-foreground">
                      مراجعة المستندات السابقة في «العمليات والمطابقة ← المستندات والفروقات».
                    </p>
                    <WafeqMappingManager
                      key={`${connectionId}:documents:${filters.wf_school ?? ""}:${filters.wf_filter ?? ""}`}
                      orgId={orgId}
                      connectionId={connectionId}
                      kinds={["customer", "credit", "obligation"]}
                      mappings={rows(d["mappings"])}
                      schools={rows(overview.data?.["schools"])}
                      refs={refs}
                      disabled={!editable}
                      onSave={saveMapping}
                      run={run}
                    />
                  </>
                )}
                {section === "services" && (
                  <>
                    {!delegated && setupConnectionReady(connection) && (
                      <>
                        <WafeqPhase2Items
                          key={`${connectionId}:items`}
                          orgId={orgId}
                          connectionId={connectionId}
                        />
                        <WafeqPhase2ServiceBindings
                          key={`${connectionId}:bindings`}
                          orgId={orgId}
                          connectionId={connectionId}
                          onDirty={setDirty}
                        />
                      </>
                    )}
                    <WafeqMappingManager
                      key={`${connectionId}:services:${filters.wf_school ?? ""}:${filters.wf_filter ?? ""}`}
                      orgId={orgId}
                      connectionId={connectionId}
                      kinds={["revenue", "service"]}
                      mappings={rows(d["mappings"])}
                      schools={rows(overview.data?.["schools"])}
                      refs={refs}
                      disabled={!editable}
                      onSave={saveMapping}
                      run={run}
                    />
                    {!delegated && setupConnectionReady(connection) && (
                      <ReferenceTable
                        area="financial"
                        orgId={orgId}
                        connectionId={connectionId}
                        title="مراجع الأصناف والضرائب"
                        resources={[
                          { value: "items", label: "الأصناف" },
                          { value: "tax_rates", label: "الضرائب" },
                        ]}
                      />
                    )}
                  </>
                )}
                {section === "payments" && (
                  <>
                    <WafeqPaymentLinks
                      orgId={orgId}
                      delegated={delegated}
                      mappings={rows(d["mappings"])}
                      accounts={[...refs("paymentAccounts"), ...refs("accounts")]}
                    />
                    <Card title="دليل الحسابات المرجعي" collapsible>
                      <ReferenceList
                        title="حسابات وافق المتزامنة المؤهلة للقبض"
                        resource="paymentAccounts"
                        data={refs("paymentAccounts")}
                      />
                    </Card>
                    <WafeqMappingManager
                      key={`${connectionId}:payments:${filters.wf_school ?? ""}:${filters.wf_filter ?? ""}`}
                      orgId={orgId}
                      connectionId={connectionId}
                      kinds={["payment"]}
                      mappings={rows(d["mappings"])}
                      schools={rows(overview.data?.["schools"])}
                      refs={refs}
                      disabled={!editable}
                      onSave={saveMapping}
                      run={run}
                    />
                  </>
                )}
                {section === "tax" && (
                  <>
                    <ReferenceList
                      title="الضرائب الرسمية — لا معدل افتراضي"
                      resource="taxRates"
                      data={refs("taxRates")}
                    />
                    <WafeqTaxIdentityManager
                      orgId={orgId}
                      connectionId={connectionId}
                      schools={rows(overview.data?.["schools"])}
                      disabled={!editable}
                      run={run}
                    />
                    <WafeqMappingManager
                      key={`${connectionId}:tax:${filters.wf_school ?? ""}:${filters.wf_filter ?? ""}`}
                      orgId={orgId}
                      connectionId={connectionId}
                      kinds={["tax"]}
                      mappings={rows(d["mappings"])}
                      schools={rows(overview.data?.["schools"])}
                      refs={refs}
                      disabled={!editable}
                      onSave={saveMapping}
                      run={run}
                    />
                  </>
                )}
                {section === "policies" && (
                  <div className="space-y-5">
                    <Card title="نطاق حفظ السياسات" defaultOpen>
                      <label className="grid max-w-xl gap-1 text-sm">
                        <span>المدرسة التي سيُحفظ لها القرار ويُعتمد</span>
                        <select
                          className={`${SELECT} w-full`}
                          disabled={!editable}
                          required
                          value={selectedPolicySchool}
                          onChange={(e) => {
                            const next = e.target.value;
                            void (async () => {
                              if (dirty && !(await ask("ترك مسودة السياسة وتغيير المدرسة؟")))
                                return;
                              setDirty(false);
                              setPolicyScope({ connectionId, schoolId: next });
                            })();
                          }}
                        >
                          <option value="">اختر المدرسة</option>
                          {linkedPolicySchools.map((s) => (
                            <option key={wafeqText(s["id"])} value={String(s["id"])}>
                              {text(s["name"])}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p className="mt-2 text-xs text-muted-foreground">
                        الحفظ دون اختيار مدرسة غير متاح. القرارات العامة تبقى كما هي، واعتماد القرار
                        يراجعه الخادم وفق صلاحية المدرسة.
                      </p>
                    </Card>
                    {selectedPolicySchool &&
                      POLICY_GROUPS.filter(
                        (group) =>
                          !filters.wf_filter?.startsWith("missing:") ||
                          group.codes.some(
                            (code) =>
                              filters.wf_filter === `missing:${code}` ||
                              filters.wf_filter === `missing:policy.${code}`,
                          ),
                      ).map((group) => (
                        <section key={group["label"]}>
                          <h3 className="mb-3 font-bold">{group["label"]}</h3>
                          <div className="grid gap-3 lg:grid-cols-2">
                            {group.codes
                              .filter(
                                (code) =>
                                  !filters.wf_filter?.startsWith("missing:") ||
                                  filters.wf_filter === `missing:${code}` ||
                                  filters.wf_filter === `missing:policy.${code}`,
                              )
                              .map((code) => {
                                const scoped = rows(d["mappings"]).find(
                                  (m) =>
                                    m["category"] === "policy" &&
                                    m["key"] === code &&
                                    String(m["school_id"] ?? "") === selectedPolicySchool &&
                                    !m["cancelled_at"] &&
                                    !m["disabled_at"],
                                );
                                const global = rows(d["mappings"]).find(
                                  (m) =>
                                    m["category"] === "policy" &&
                                    m["key"] === code &&
                                    m["school_id"] == null &&
                                    !m["cancelled_at"] &&
                                    !m["disabled_at"],
                                );
                                return (
                                  <WafeqPolicyForm
                                    accounts={refs("accounts")}
                                    items={refs("items")}
                                    key={`${connectionId}:${selectedPolicySchool}:${code}`}
                                    code={code}
                                    open={!!filters.wf_filter?.startsWith("missing:")}
                                    schoolId={selectedPolicySchool}
                                    mapping={scoped ?? global}
                                    disabled={!editable}
                                    onSave={saveMapping}
                                  />
                                );
                              })}
                          </div>
                        </section>
                      ))}
                  </div>
                )}
                {section === "sync" && (
                  <>
                    <WafeqPriorReview
                      key={`${connectionId}:prior`}
                      orgId={orgId}
                      connectionId={connectionId}
                      owner={!delegated}
                    />
                    <WafeqDocuments
                      onDirty={setDirty}
                      key={connectionId}
                      orgId={orgId}
                      connectionId={connectionId}
                      filters={filters}
                      onFilters={update}
                    />
                    {technical && connectionId && (
                      <WafeqSyncMonitor
                        orgId={orgId}
                        connectionId={connectionId}
                        owner={!delegated}
                        busy={busy}
                        run={run}
                      />
                    )}
                    {technical && (
                      <Card title="قراءة المراجع من وافق فقط">
                        <p className="mb-3 text-sm text-muted-foreground">
                          لا تنشئ المزامنة حسابات أو فواتير أو مدفوعات في وافق.
                        </p>
                        <Button
                          className="mb-3"
                          disabled={busy || connection?.["status"] !== "connected"}
                          onClick={() =>
                            void run(async () => {
                              if (!(await ask("تحديث جميع المراجع المرجعية من وافق بالقراءة فقط؟")))
                                return null;
                              const result = await sync({
                                data: {
                                  ...base,
                                  resources: [
                                    "organization",
                                    "branches",
                                    "accounts",
                                    "bankAccounts",
                                    "paymentAccounts",
                                    "costCenters",
                                    "taxRates",
                                    "customers",
                                    "suppliers",
                                    "items",
                                    "financial_settings",
                                  ],
                                },
                              });
                              if (!result.ok) throw new Error("sync_failed");
                              return `حُدثت المراجع بالقراءة فقط: ${syncSummary(result.stats)}`;
                            })
                          }
                        >
                          تحديث المراجع من وافق (قراءة فقط)
                        </Button>
                        <div className="flex flex-wrap gap-2">
                          {(Object.keys(RESOURCE_LABELS) as WafeqResource[]).map((resource) => (
                            <Button
                              key={resource}
                              variant="outline"
                              disabled={busy || connection?.["status"] !== "connected"}
                              onClick={() =>
                                void run(async () => {
                                  if (!(await ask(`قراءة ${RESOURCE_LABELS[resource]} من وافق؟`)))
                                    return null;
                                  const result = await sync({
                                    data: { ...base, resources: [resource] },
                                  });
                                  if (!result.ok) throw new Error("sync_failed");
                                  return `${RESOURCE_LABELS[resource]}: ${syncSummary(result.stats)}`;
                                })
                              }
                            >
                              {RESOURCE_LABELS[resource]}
                            </Button>
                          ))}
                        </div>
                      </Card>
                    )}
                    {technical && <SafeList title="نقاط المزامنة" data={rows(d["checkpoints"])} />}
                    {technical && !delegated && (
                      <Card title="قراءة حالات الإشعارات الحالية">
                        <p className="mb-3 text-sm">
                          قراءة المستند الحالي من وافق ومقارنته بالعملية المرتبطة؛ لا تُعدل أرصدة
                          الطلاب، ولا يثبت محتوى الإشعار وحده حالة المستند.
                        </p>
                        <Button
                          variant="outline"
                          disabled={busy || connection?.["status"] !== "connected"}
                          onClick={() =>
                            void run(async () => {
                              const r = await syncEvents({ data: base });
                              return `قرئت الحالات: ${r.processed} مطابقة، ${r.needsReview} تحتاج مراجعة؛ لا تغيير للأرصدة.`;
                            })
                          }
                        >
                          مزامنة حالات الأحداث
                        </Button>
                      </Card>
                    )}
                    <Card title="فروقات المطابقة" defaultOpen>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await rpc("wf_reconcile_cached", args);
                          }, "اكتملت مقارنة المراجع المحفوظة فقط؛ لا تعديل للأرصدة")
                        }
                      >
                        مقارنة البيانات المحفوظة
                      </Button>
                      {rows(d["findings"]).length === 0 ? (
                        <EmptyState title="لا توجد فروقات مسجلة" />
                      ) : (
                        <div className="space-y-3">
                          {rows(d["findings"])
                            .filter(
                              (f) =>
                                (!filters.wf_school || f["school_id"] === filters.wf_school) &&
                                (!filters.wf_filter?.startsWith("finding:") ||
                                  `finding:${f["id"]}` === filters.wf_filter),
                            )
                            .map((f) => (
                              <div
                                key={wafeqText(f["id"])}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                              >
                                <div>
                                  <WafeqFindingEvidence finding={f} />{" "}
                                  <Status value={f["status"]} />
                                </div>
                                <Button
                                  variant="outline"
                                  disabled={busy || f["status"] === "resolved"}
                                  onClick={() =>
                                    void run(async () => {
                                      const resolution = await askText(
                                        "توضيح معالجة الفرق دون إعادة إرسال مالي",
                                        { required: true },
                                      );
                                      if (resolution !== null)
                                        await rpc("wf_finding_resolve", {
                                          _org: orgId,
                                          _finding: f["id"],
                                          _resolution: resolution,
                                        });
                                    })
                                  }
                                >
                                  تسجيل المعالجة
                                </Button>
                              </div>
                            ))}
                        </div>
                      )}
                    </Card>
                    <Card title="تشخيص متقدم — حالة المعالجة التلقائية" collapsible>
                      <p className="text-sm">
                        الإرسال المالي:{" "}
                        <b>
                          {connection?.["financial_posting_enabled"] === true
                            ? "مفتوح ضمن الأعوام المعتمدة"
                            : connection?.["financial_posting_enabled"] === false
                              ? "مغلق"
                              : "تعذر التحقق"}
                        </b>
                        ؛ العمليات الناجحة المحفوظة:{" "}
                        <b>{text(wafeqRecord(overview.data?.["worker"])["processed"])}</b>.
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        تعمل الاستعادة المجدولة على العمليات المحفوظة فقط، ولا تفتح الإرسال أو
                        تتجاوز مفتاح مدير النظام.
                      </p>
                    </Card>
                  </>
                )}
                {section === "operations" && (
                  <>
                    {!delegated && connection?.["status"] !== "archived" && (
                      <WafeqBulkInvoices orgId={orgId} connectionId={connectionId} />
                    )}
                    <WafeqOperations
                      key={connectionId}
                      orgId={orgId}
                      connectionId={connectionId}
                      schools={rows(overview.data?.["schools"])}
                      delegated={delegated}
                      preparation={
                        <>
                          {!delegated && (
                            <div className="space-y-3 rounded-lg border p-3">
                              <h3 className="font-semibold">تحضير الوقائع المالية المحفوظة</h3>
                              <p className="mb-3 text-sm">
                                يستخدم أحداث المستحقات والتحصيلات الحالية فقط؛ لا ينشئ تحصيلًا أو
                                سندًا جديدًا، ولا يرسل إلى وافق. الإعدادات غير المعتمدة تبقى محجوبة.
                              </p>
                              <Button
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  void run(async () => {
                                    const r = await prepareOutbox({
                                      data: base,
                                    });
                                    return `تحضير الطابور: ${r.prepared} جاهزة للمحاكاة، ${r.needsReview} تحتاج مراجعة؛ لا إرسال خارجي.`;
                                  })
                                }
                              >
                                تحضير الطابور دون إرسال
                              </Button>
                            </div>
                          )}
                        </>
                      }
                    />
                  </>
                )}
                {section === "audit" && (
                  <>
                    {audit.isPending ? (
                      <LoadingState />
                    ) : audit.isError ? (
                      <ErrorState
                        message="تعذر تحميل التدقيق"
                        onRetry={() => void audit.refetch()}
                      />
                    ) : (
                      <SafeList
                        title="سجل التدقيق"
                        data={Array.isArray(audit.data) ? audit.data : rows(audit.data?.["items"])}
                      />
                    )}
                    <SafeList title="أحداث الاتصال" data={rows(d["events"])} />
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
  function saveMapping(p: Row) {
    return run(async () => {
      if (delegated) return null;
      if (
        !(await ask(
          p["approved"] ? "اعتماد هذا التعيين صراحة بصفة المالك؟" : "حفظ التعيين دون اعتماد؟",
        ))
      )
        return null;
      await rpc("wf_mapping_save", {
        _org: orgId,
        _id: p["id"] ?? null,
        _p: { ...p, connection_id: connectionId },
      });
      return "حُفظ التعيين";
    });
  }
}

type ConnectionDraft = ReturnType<typeof blankConnection>;
function ConnectionForm({
  orgId,
  connection,
  initialMethod,
  disabled,
  save,
  run,
  onDirty,
}: {
  orgId: string;
  connection?: Row | undefined;
  initialMethod: "api_key" | "oauth";
  disabled: boolean;
  save: (data: ConnectionDraft & { orgId: string; id: string | null }) => Promise<string>;
  run: Run;
  onDirty?: (dirty: boolean) => void;
}) {
  const [form, setForm] = useState<ConnectionDraft>(() => ({
    ...blankConnection(),
    name: wafeqText(connection?.["name"]),
    environment:
      connection?.["environment"] === "live"
        ? "live"
        : connection?.["environment"] === "test"
          ? "test"
          : "demo",
    authMethod:
      connection?.["auth_method"] === "oauth"
        ? "oauth"
        : connection?.["auth_method"] === "api_key"
          ? "api_key"
          : initialMethod,
    oauthClientId: wafeqText(connection?.["oauth_client_id"]),
  }));
  const [baseline, setBaseline] = useState(form);
  useEffect(() => {
    onDirty?.(JSON.stringify(form) !== JSON.stringify(baseline));
  }, [form, baseline, onDirty]);
  const update = (key: keyof ConnectionDraft, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  return (
    <Card title={connection ? "تعديل الاتصال" : "إنشاء اتصال"}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (disabled) return;
          void run(async () => {
            if (!(await ask("حفظ إعدادات الاتصال؟ لا يعني الحفظ نجاح الاختبار."))) return null;
            const data = { ...form, orgId, id: wafeqText(connection?.["id"]) || null };
            try {
              const result = await save(data);
              const saved = {
                ...form,
                apiKey: "",
                oauthClientSecret: "",
                webhookSecret: "",
              };
              setBaseline(saved);
              setForm(saved);
              return result;
            } catch (error) {
              setForm((f) => ({
                ...f,
                apiKey: "",
                oauthClientSecret: "",
                webhookSecret: "",
              }));
              throw error;
            }
          });
        }}
      >
        <Field label="اسم الاتصال">
          <Input
            required
            minLength={2}
            maxLength={120}
            disabled={disabled}
            value={wafeqText(form["name"])}
            onChange={(e) => update("name", e.target.value)}
          />
        </Field>
        <Field label="البيئة">
          <select
            className={SELECT}
            disabled={disabled}
            value={form["environment"]}
            onChange={(e) => update("environment", e.target.value)}
          >
            <option value="demo">تجريبية Demo</option>
            <option value="test">اختبار — محاكاة فقط</option>
            <option value="live" disabled>
              إنتاج — غير متاح في هذه المرحلة
            </option>
          </select>
        </Field>
        <Field label="المصادقة">
          <select
            className={SELECT}
            disabled={disabled}
            value={form.authMethod}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                authMethod: e.target.value as ConnectionDraft["authMethod"],
                apiKey: "",
                oauthClientId: "",
                oauthClientSecret: "",
              }))
            }
          >
            <option value="api_key">API Key</option>
            <option value="oauth">OAuth</option>
          </select>
        </Field>
        {(form.authMethod === "api_key"
          ? [["apiKey", "مفتاح API"]]
          : [
              ["oauthClientId", "معرف تطبيق OAuth"],
              ["oauthClientSecret", "سر تطبيق OAuth"],
            ]
        ).map(([key, label]) => (
          <Field key={key} label={label!}>
            <Input
              type="password"
              autoComplete="new-password"
              dir="ltr"
              maxLength={key === "oauthClientId" ? 500 : 4000}
              disabled={disabled}
              value={form[key as keyof ConnectionDraft]}
              onChange={(e) => update(key as keyof ConnectionDraft, e.target.value)}
            />
          </Field>
        ))}
        {form.authMethod === "oauth" && <WafeqOAuthRedirectField />}
        <p className="text-xs text-muted-foreground sm:col-span-2">
          اسم الاتصال تختاره في ركاز. البيئة وطريقة المصادقة تطابق حساب وافق؛ مفتاح API من إعدادات
          الربط في وافق، ومعرف التطبيق وسره من تطبيق OAuth المسجل لديك.
        </p>
        <p className="text-sm text-muted-foreground sm:col-span-2">
          الأسرار المحفوظة لا تُعرض. إعداد Webhook اختياري ومنفصل بعد الحفظ؛ لا يمنع القراءة
          والمزامنة اليدوية المعتمدة. اختيار Demo لا يثبت أن المنشأة الخارجية تجريبية.
        </p>
        <div className="flex gap-2">
          <Button disabled={disabled} type="submit">
            حفظ التغييرات
          </Button>
          <Button
            disabled={disabled}
            variant="outline"
            type="button"
            onClick={() => setForm(baseline)}
          >
            إلغاء
          </Button>
        </div>
      </form>
    </Card>
  );
}
export function ReferenceList({
  title,
  data,
  resource = "accounts",
}: {
  title: string;
  data: Row[];
  resource?: WafeqResource;
}) {
  return (
    <Card title={title}>
      {data.length ? (
        <ul className="grid max-h-72 gap-2 overflow-auto sm:grid-cols-2">
          {data.map((r, i) => {
            const names = wafeqNames(r);
            return (
              <li key={`${idOf(r)}:${i}`} className="min-w-0 rounded-lg border p-3 text-sm">
                <p>{names.primary || "مرجع بلا اسم"}</p>
                {names.secondary && (
                  <p dir="auto" className="text-start text-xs text-muted-foreground">
                    {names.secondary}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="لا توجد مراجع محفوظة" hint={referenceEmptyReason(resource)} />
      )}
    </Card>
  );
}
function SafeList({ title, data }: { title: string; data: Row[] }) {
  // Deliberate allowlist: never render payload, request, response, error, metadata, or secrets.
  return (
    <Card title={title}>
      {!data.length ? (
        <EmptyState title="لا توجد سجلات" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {data.map((r, i) => (
            <article
              key={wafeqText(r["id"]) || i}
              className="min-w-0 space-y-2 rounded-lg border p-3 text-sm"
            >
              <p className="break-all">
                {text(
                  r["action"] ?? r["event_type"] ?? r["operation_type"] ?? r["resource"] ?? r["id"],
                )}
              </p>
              {!!(r["status"] ?? r["state"]) && <Status value={r["status"] ?? r["state"]} />}
              <dl className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <dt>التاريخ</dt>
                <dd>{fmt(wafeqText(r["created_at"] ?? r["updated_at"] ?? r["last_synced_at"]))}</dd>
                {r["attempts"] != null && (
                  <>
                    <dt>المحاولات</dt>
                    <dd>{text(r["attempts"])}</dd>
                  </>
                )}
              </dl>
            </article>
          ))}
        </div>
      )}
    </Card>
  );
}
