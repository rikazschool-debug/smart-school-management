import { Link, useSearch, useNavigate } from "@tanstack/react-router";
import { oauthMessage } from '@/lib/wafeq-oauth-result';
import { normalizeWafeqReference, wafeqNames } from '@/lib/wafeq-display';
import { TECHNICAL_SECTIONS, FINANCE_SECTIONS, POLICY_GROUPS, wafeqSearch } from "@/lib/wafeq-model";
import { WafeqPolicyForm } from './wafeq-policy-form';
import { WafeqOperations } from "./wafeq-operations";
import { WafeqConnectionSecurity } from './wafeq-security';
import { WafeqOAuthRedirectField } from './wafeq-oauth-redirect';
import { prepareWafeqOutboxOperations } from '@/lib/wafeq-financial.functions';
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { PageSections } from "@/components/ui/page-sections";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ask, askText } from "@/components/confirm";
import { Card, Badge, rpc, fmt } from "./shared";
import { saveWafeqConnection, testWafeqConnection, syncWafeqReference, startWafeqOAuth, revokeWafeqConnection, setWafeqConnectionDisabled, archiveWafeqConnection, deleteWafeqConnection, tickWafeqWorker, syncWafeqEvents } from "@/lib/wafeq.functions";
import { WAFEQ_LOGO, STATUS_LABELS, RESOURCE_LABELS, REFERENCE_KEYS, MAPPING_FIELDS, MAPPING_LABELS, POLICY_LABELS, OPERATION_LABELS, type MappingKind, type WafeqResource, type WafeqStatus, type PolicyCode } from "@/lib/wafeq-model";

type Row = any;
const rows = (v: unknown): Row[] => Array.isArray(v) ? v.filter(x => x && typeof x === "object") : [];
const text = (v: unknown): string => typeof v === "string" || typeof v === "number" ? String(v) : "—";
const idOf = (r: Row) => String(r.wafeq_id ?? r.external_id ?? r.id ?? "");
const nameOf = (r: Row) => wafeqNames(r).primary || text(r.label ?? idOf(r));
function Status({ value }: { value?: string }) {
  const label = STATUS_LABELS[value as WafeqStatus] ?? OPERATION_LABELS[value ?? ""] ?? "حالة غير معروفة";
  return <Badge cls={value === "connected" || value === "confirmed" ? "bg-success/15 text-success" : value === "invalid" || value === "failed" ? "bg-destructive/15 text-destructive" : undefined}>{label}</Badge>;
}
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="grid min-w-0 gap-1 text-sm"><span>{label}</span>{children}</label>; }
export function Pick({ label, value, onChange, options, disabled = false, required = false }: { label: string; value: string; onChange: (v: string) => void; options: Row[]; disabled?: boolean; required?: boolean }) {
  return <Field label={label}><select className={`${SELECT} w-full`} value={value} required={required} disabled={disabled} onChange={e => onChange(e.target.value)}><option value="">اختر…</option>{options.map(r => <option key={idOf(r)} value={idOf(r)}>{nameOf(r)}</option>)}</select></Field>;
}
const useOverview = (orgId: string) => useQuery({ queryKey: ["wafeq", orgId, "overview"], enabled: !!orgId, queryFn: () => rpc<Row>("wf_overview", { _org: orgId }) });
export function WafeqCard({ orgId, onManage }: { orgId: string; onManage?: () => void }) {
  const q = useOverview(orgId);
  return <div dir="rtl"><Card title="وافق Wafeq" action={<img src={WAFEQ_LOGO} alt="وافق" className="h-9 w-24 object-contain" />}>
    <p className="mb-3 text-sm text-muted-foreground">ربط المرجع المحاسبي الرسمي دون إنشاء دفتر موازٍ.</p>
    {q.isPending ? <LoadingState rows={1} /> : q.isError ? <ErrorState message="تعذر تحميل حالة وافق" onRetry={() => void q.refetch()} /> : rows(q.data?.connections).length ? <div className="space-y-2">{rows(q.data?.connections).map(c => <div key={c.id} className="flex flex-wrap justify-between gap-2"><span>{text(c.name)}</span><Status value={c.status} /></div>)}</div> : <Status value="disconnected" />}
    {onManage && <Button className="mt-4 w-full" variant="outline" onClick={onManage}>إدارة وافق</Button>}
  </Card></div>;
}
const blankConnection = () => ({ name: "", environment: "demo" as "demo" | "test" | "live", authMethod: "api_key" as "api_key" | "oauth", apiKey: "", oauthClientId: "", oauthClientSecret: "", webhookSecret: "" });
type Run = (work: () => Promise<unknown>, message?: string) => Promise<void>;
export function WafeqWorkspace({ orgId, delegated = false, initialMethod = "api_key", area = "technical" }: { orgId: string; delegated?: boolean; initialMethod?: "api_key" | "oauth"; area?: "technical" | "financial" }) {
  // Remount on scope changes: secrets, selected connection, and drafts never cross organizations.
  return <Workspace key={`${orgId}:${delegated}:${initialMethod}`} orgId={orgId} delegated={delegated} initialMethod={initialMethod} area={area} />;
}
function Workspace({ orgId, delegated, initialMethod, area }: { orgId: string; delegated: boolean; initialMethod: "api_key" | "oauth"; area: "technical" | "financial" }) {
  const cache = useQueryClient();
  const overview = useOverview(orgId);
  const search = useSearch({strict:false});
  const navigate = useNavigate();
  const filters = wafeqSearch(search as Record<string,unknown>);
  const sections = area === 'technical' ? TECHNICAL_SECTIONS : FINANCE_SECTIONS;
  const section = sections.some(x=>x.value===filters.wf_tab) ? filters.wf_tab! : 'overview';
  const selected = filters.wf_connection ?? '';
  const update = (values: Record<string,string>) => void navigate({to:area==='technical'?'/app/integrations':'/app/finance', search:((prev:Record<string,unknown>)=>({...prev,...values})) as never, replace:true});
  const setSection = (wf_tab:string) => update({wf_tab});
  const setSelected = (wf_connection:string) => update({wf_connection});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  const connections = rows(overview.data?.connections);
  const connection = selected ? connections.find(c => c.id === selected) : (!creating ? connections[0] : undefined);
  const connectionId = String(connection?.id ?? "");
  const args = { _org: orgId, _connection: connectionId };
  const details = useQuery({ queryKey: ["wafeq", orgId, connectionId, "details"], enabled: !!connectionId, queryFn: () => rpc<Row>("wf_details", args) });
  const readiness = useQuery({ queryKey: ["wafeq", orgId, connectionId, "readiness"], enabled: !!connectionId, queryFn: () => rpc<Row>("wf_readiness", args) });
  const audit = useQuery({ queryKey: ["wafeq", orgId, connectionId, "audit"], enabled: !!connectionId && section === "audit", queryFn: () => rpc<Row[] | Row>("wf_audit_list", args) });
  const save = useServerFn(saveWafeqConnection), test = useServerFn(testWafeqConnection), sync = useServerFn(syncWafeqReference), oauth = useServerFn(startWafeqOAuth), revoke = useServerFn(revokeWafeqConnection), disable = useServerFn(setWafeqConnectionDisabled), archive = useServerFn(archiveWafeqConnection), remove = useServerFn(deleteWafeqConnection), tick = useServerFn(tickWafeqWorker);
  const syncEvents = useServerFn(syncWafeqEvents);
  const prepareOutbox = useServerFn(prepareWafeqOutboxOperations);
  const run: Run = async (work, message = "تم تنفيذ الإجراء") => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { const result = await work(); setNotice(typeof result === 'string' ? result : message); }
    catch { setError("تعذر تنفيذ الإجراء. تحقق من الصلاحيات والإعدادات ثم أعد المحاولة."); }
    finally { await cache.invalidateQueries({ queryKey: ["wafeq", orgId] }); setBusy(false); }
  };
  const d = details.data ?? {};
  // Reference rows are never rendered as JSON; only official IDs and safe labels are used.
  const refs = (resource: WafeqResource): Row[] => {
    const key = REFERENCE_KEYS[resource];
    if (!Array.isArray(d.reference)) return rows(d.reference?.[key]).map(normalizeWafeqReference);
    return rows(d.reference).filter(r => r.resource === key).map(r => normalizeWafeqReference({ ...(r.payload ?? {}), ...r }));
  };
  const base = { orgId, connectionId };
  const [organizations, setOrganizations] = useState<Row[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [workerResult, setWorkerResult] = useState<boolean | null>(null);
  async function doTest() {
    await run(async () => {
      const result = await test({ data: { ...base, ...(organizationId ? { organizationId } : {}) } });
      if ("requiresOrganization" in result && result.requiresOrganization) { setOrganizations(result.organizations); return "اختر المنشأة الرسمية، اعتمد قراءتها ثم أعد الاختبار"; }
      setOrganizations([]);
      if (!result.ok) { setError(result.error); return undefined; }
      return undefined;
    }, "اكتمل الاختبار؛ حالة الاتصال أدناه من الخادم فقط");
  }
  const editable = !delegated && !busy && connection?.status !== 'archived';
  const technical = area === "technical";
  return <div dir="rtl" className="space-y-4 font-sans">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl font-bold">{technical ? "إدارة اتصال وافق" : "التكامل المحاسبي — وافق"}</h2><img src={WAFEQ_LOGO} alt="وافق" className="h-10 w-28 object-contain" /></div>
    {delegated && <p className="rounded-lg bg-muted p-3 text-sm">عرض مفوّض: الإعدادات والاعتمادات للمالك فقط؛ المزامنة والمطابقة بحسب صلاحيات الخادم.</p>}
    {overview.isPending ? <LoadingState /> : overview.isError ? <ErrorState message="تعذر تحميل اتصالات وافق" onRetry={() => void overview.refetch()} /> : <>
      <div className="flex flex-wrap items-end gap-3"><div className="min-w-0 flex-1"><Pick label="الاتصال" value={connectionId} options={connections} disabled={busy} onChange={v => { setSelected(v); setCreating(false); setOrganizations([]); setOrganizationId(""); setWorkerResult(null); }} /></div>{technical && !delegated && <Button variant="outline" disabled={busy} onClick={() => { setCreating(true); update({wf_connection:"",wf_tab:"connection"}); }}>اتصال جديد</Button>}{connection && <Status value={connection.status} />}</div>
      {technical ? <Link to="/app/finance" search={{...filters,v:'wafeq',wf_connection:connectionId,wf_tab:'overview'}} className="inline-flex rounded-md border px-4 py-2 text-sm font-semibold">فتح التكامل المحاسبي</Link> : !delegated && <Link to="/app/integrations" search={{...filters,tab:'services',svc:'wafeq',wf_connection:connectionId,wf_tab:'overview'}} className="inline-flex rounded-md border px-4 py-2 text-sm font-semibold">فتح إعدادات الاتصال</Link>}
      <PageSections label={technical ? "أقسام الاتصال" : "أقسام التكامل المحاسبي"} items={sections} value={section} onValueChange={setSection} />
      {error && <ErrorState message={error} />}{notice && <p role="status" className="rounded-lg bg-muted p-3 text-sm">{notice}</p>}
      {'oauth' in search && search.oauth && <p role={search.oauth === 'connected' || search.oauth === 'select_organization' ? 'status' : 'alert'} className="rounded-lg border p-3 text-sm">{oauthMessage(search.oauth)}</p>}
      {section === "connection" ? <>
        <ConnectionForm key={connectionId || "new"} orgId={orgId} connection={connection} initialMethod={initialMethod} disabled={!editable} run={run} save={async data => { const result = await save({ data }); setSelected(result.id); setCreating(false); if (data.authMethod === 'api_key') { const checked = await test({ data: { orgId, connectionId: result.id } }); if ('requiresOrganization' in checked && checked.requiresOrganization) { setOrganizations(checked.organizations); return 'حُفظ الاتصال؛ اختر المنشأة الرسمية واعتمد قراءتها ثم أعد الاختبار.'; } if (!checked.ok) return 'حُفظ الاتصال ولم يثبت نجاح الاختبار. اعتمد اكتشاف المنشآت للقراءة قبل المحاولة التالية.'; return 'حُفظ الاتصال وثبتت هوية المنشأة.'; } return 'حُفظ الاتصال؛ اعتمد القراءة ثم ابدأ تفويض OAuth.'; }} />
        <Card title="متطلبات الاتصال التجريبي"><p className="text-sm">أدخل الاعتمادات في الحقول الآمنة فقط. الاتصال الخارجي يحتاج تصريح قراءة مستقلًا مرتبطًا بهذا الاتصال وإصداره ومعرف منشأة Demo الرسمية؛ اختيار «تجريبية» وحده لا يكفي.</p><p className="mt-2 text-sm text-muted-foreground">حفظ المفتاح ليس نجاح اتصال. بعد التحقق من المنشأة، تُقرأ المراجع المصرح بها فقط. إنشاء المستندات والإرسال الضريبي والإنتاج تظل معطّلة وتحتاج موافقة منفصلة.</p></Card>
        {connectionId && <Card title="إجراءات الاتصال"><div className="flex flex-wrap gap-2">
          {connection?.status !== 'archived' && <Button disabled={!editable || connection?.status === 'disabled'} onClick={() => void doTest()}>اختبار الاتصال للقراءة</Button>}
          {connection?.auth_method === "oauth" && connection?.status !== 'archived' && <Button disabled={!editable || connection?.status === 'disabled'} variant="outline" onClick={() => void run(async () => { if (!await ask("بدء تفويض وافق عبر OAuth؟")) return; const result = await oauth({ data: base }); const url = new URL(result.url); if (url.protocol !== "https:" || url.hostname !== "app.wafeq.com") throw new Error("unsafe_redirect"); window.location.assign(url.href); })}>بدء OAuth</Button>}
          {connection?.status !== 'archived' && <Button disabled={!editable} variant="outline" onClick={() => void run(async () => { const reason = await askText(connection?.status === "disabled" ? "سبب إعادة تمكين الاتصال" : "سبب تعطيل الاتصال", { required: true }); if (reason === null) return; await disable({ data: { ...base, disabled: connection?.status !== "disabled", reason } }); }, connection?.status === "disabled" ? "أُعيد تمكين الاتصال؛ اختبار المنشأة مطلوب قبل المزامنة" : "عُطّل الاتصال مؤقتًا")}>{connection?.status === "disabled" ? "إعادة تمكين" : "تعطيل"}</Button>}
          {connection?.status !== 'archived' && <Button disabled={!editable} variant="destructive" onClick={() => void run(async () => { if (await ask("إلغاء تفويض الاتصال ومسح اعتماداته المحلية؟", { destructive: true })) await revoke({ data: base }); }, "أُلغي التفويض ومُسحت الاعتمادات المحلية")}>إلغاء التفويض</Button>}
          {connection?.status !== 'archived' && <Button disabled={!editable} variant="outline" onClick={() => void run(async () => { const reason = await askText("سبب أرشفة الاتصال؛ ستتوقف قراءته ومزامنته مع بقاء سجلاته", { required: true }); if (reason === null) return; await archive({ data: { ...base, reason } }); }, "أُرشف الاتصال وحُفظت سجلاته ومراجعه")}>أرشفة الاتصال</Button>}
          {connection?.can_delete === true && connection?.status !== 'archived' && <Button disabled={!editable} variant="destructive" onClick={() => void run(async () => { if (!await ask(`حذف الاتصال «${connection?.name}» نهائيًا؟ لا يمكن التراجع، ولن تُحذف سجلات التدقيق.`, { destructive: true })) return; await remove({ data: { ...base, reason: "تأكيد مدير النظام من إعدادات الاتصال" } }); cache.setQueryData(["wafeq", orgId, "overview"], (current: Row | undefined) => current ? { ...current, connections: rows(current.connections).filter(c => c.id !== connectionId) } : current); cache.removeQueries({ queryKey: ["wafeq", orgId, connectionId] }); setSelected(""); setCreating(false); setOrganizations([]); setOrganizationId(""); }, "حُذف الاتصال غير المستخدم نهائيًا وبقي سجل التدقيق")}>حذف نهائي</Button>}
        </div>
        {connection?.status === 'archived' ? <p className="mt-3 text-sm text-muted-foreground">الاتصال مؤرشف للقراءة فقط؛ اعتماداته ممسوحة وسجلاته ومراجعه محفوظة.</p> : connection?.can_delete === false ? <p className="mt-3 text-sm text-muted-foreground">الحذف غير متاح لوجود سجلات أو إعدادات مرتبطة؛ استخدم الأرشفة للحفاظ عليها.</p> : null}
        {organizations.length > 0 && <div className="mt-3"><Pick label="المنشأة المطلوبة للاختبار" options={organizations} value={organizationId} onChange={setOrganizationId} disabled={!editable} /></div>}
        </Card>}
        {connectionId && !delegated && <WafeqConnectionSecurity key={`${connectionId}:${connection?.revision}`} orgId={orgId} connectionId={connectionId} revision={Number(connection?.revision ?? 1)} organization={String(connection?.wafeq_organization_id ?? '')} organizations={organizations} selectedOrganization={organizationId} onSelectOrganization={setOrganizationId} events={rows(d.events)} disabled={!editable} run={run} />}
      </> : !connectionId ? <EmptyState title="لا يوجد اتصال محدد" hint="أضف اتصالًا أو اختر اتصالًا قائمًا لعرض بياناته الفعلية." /> : details.isPending ? <LoadingState /> : details.isError ? <ErrorState message="تعذر تحميل تفاصيل الاتصال" onRetry={() => void details.refetch()} /> : <>
        {section === "overview" && technical && <Card title="حالة الاتصال"><Status value={connection?.status} /><p className="mt-3 text-sm">وضع المالية: {text(overview.data?.sf_mode)}. لا يعني حفظ الإعدادات نجاح الاتصال أو السماح بالإرسال.</p><p className="mt-2 text-sm">الترحيل المالي والضريبي الحقيقي معطّل؛ تتوفر معاينات ومحاكاة اختبارية فقط.</p><dl className="mt-3 grid gap-2 text-sm"><dt>نوع المصادقة</dt><dd>{text(connection?.auth_method)}</dd><dt>المنشأة المرتبطة</dt><dd>{wafeqNames(refs("organization")[0] ?? {}).primary || text(connection?.wafeq_organization_id)}</dd><dt>آخر اختبار اتصال</dt><dd>{fmt(connection?.last_test_at)}</dd><dt>آخر مزامنة تقنية</dt><dd>{fmt(connection?.last_sync_at)}</dd><dt>حالة Webhooks</dt><dd>{rows(d.events).length ? 'أحداث مستلمة — راجع حالاتها' : 'لم تثبت أحداث مستلمة'}</dd></dl></Card>}
        {section === "overview" && !technical && <Card title="الحالة المالية والجاهزية"><p className="text-sm">الترحيل الحقيقي معطّل؛ نتائج المحاكاة ليست مستندات محاسبية رسمية.</p><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><dt>إجمالي العمليات المصرح بها</dt><dd>{text(overview.data?.counts?.operations)}</dd><dt>عمليات مرحّلة فعليًا</dt><dd>غير متحقق — الإرسال معطّل</dd><dt>فروقات المطابقة المفتوحة</dt><dd>{text(overview.data?.counts?.findings)}</dd></dl>{readiness.isPending ? <LoadingState rows={1}/> : readiness.isError ? <ErrorState message="تعذر تحميل الجاهزية"/> : <p className="mt-3 text-sm">حالة الإعدادات: {readiness.data?.complete===true?'مكتملة حسب الخادم':'غير مكتملة'}؛ السياسات غير المعتمدة: {Array.isArray(readiness.data?.missing_policies)?readiness.data.missing_policies.map((k:PolicyCode)=>POLICY_LABELS[k]??k).join('، '):'غير متاحة'}</p>}</Card>}
        {section === "schools" && <SchoolLinks key={connectionId} schools={rows(overview.data?.schools)} links={rows(d.links)} refs={refs} disabled={!editable} onSave={p => run(async () => { if (await ask("حفظ ربط المدرسة بالمعرفات الرسمية؟")) await rpc("wf_school_link_save", { _org: orgId, _id: p.id ?? null, _p: { ...p, connection_id: connectionId } }); })} />}
        {section === "accounts" && <><ReferenceList title="الحسابات" data={refs("accounts")} /><ReferenceList title="مراكز التكلفة" data={refs("costCenters")} /><MappingEditor key={`${connectionId}:accounts`} kinds={["revenue", "expense"]} mappings={rows(d.mappings)} refs={refs} disabled={!editable} onSave={saveMapping} /></>}
        {section === "customers" && <><ReferenceList title="العملاء" data={refs("customers")} /><ReferenceList title="الخدمات" data={refs("items")} /><MappingEditor key={`${connectionId}:customers`} kinds={["customer", "service", "revenue", "credit", "obligation"]} mappings={rows(d.mappings)} refs={refs} disabled={!editable} onSave={saveMapping} /></>}
        {section === "payments" && <><ReferenceList title="طرق السداد" data={refs("paymentAccounts")} /><ReferenceList title="الضرائب الرسمية — لا معدل افتراضي" data={refs("taxRates")} /><MappingEditor key={`${connectionId}:payments`} kinds={["payment", "tax"]} mappings={rows(d.mappings)} refs={refs} disabled={!editable} onSave={saveMapping} /></>}
        {section === "policies" && <div className="space-y-5">{POLICY_GROUPS.map(group => <section key={group.label}><h3 className="mb-3 font-bold">{group.label}</h3><div className="grid gap-3 lg:grid-cols-2">{group.codes.map(code => <WafeqPolicyForm accounts={refs("accounts")} key={`${connectionId}:${code}`} code={code} mapping={rows(d.mappings).find(m => m.category === "policy" && m.key === code)} disabled={!editable} onSave={saveMapping} />)}</div></section>)}</div>}
        {section === "sync" && <>
          <Card title="قراءة المراجع من وافق فقط"><p className="mb-3 text-sm text-muted-foreground">لا تنشئ المزامنة حسابات أو فواتير أو مدفوعات في وافق.</p><div className="flex flex-wrap gap-2">{(Object.keys(RESOURCE_LABELS) as WafeqResource[]).map(resource => <Button key={resource} variant="outline" disabled={busy || connection?.status !== "connected"} onClick={() => void run(async () => { if (!await ask(`قراءة ${RESOURCE_LABELS[resource]} من وافق؟`)) return; const result = await sync({ data: { ...base, resources: [resource] } }); if (!result.ok) throw new Error("sync_failed"); })}>{RESOURCE_LABELS[resource]}</Button>)}</div></Card>
          <SafeList title="نقاط المزامنة" data={rows(d.checkpoints)} />
          {!delegated && <Card title="قراءة حالات الإشعارات الحالية"><p className="mb-3 text-sm">قراءة المستند الحالي من وافق ومقارنته بالعملية المرتبطة؛ لا تُعدل أرصدة الطلاب، ولا يثبت محتوى الإشعار وحده حالة المستند.</p><Button variant="outline" disabled={busy || connection?.status !== 'connected'} onClick={() => void run(async () => { const r = await syncEvents({ data: base }); return `قرئت الحالات: ${r.processed} مطابقة، ${r.needsReview} تحتاج مراجعة؛ لا تغيير للأرصدة.`; })}>مزامنة حالات الأحداث</Button></Card>}
          <Card title="فروقات المطابقة"><Button variant="outline" disabled={busy} onClick={() => void run(async () => { await rpc("wf_reconcile_cached", args); }, "اكتملت مقارنة المراجع المحفوظة فقط؛ لا تعديل للأرصدة")}>مقارنة البيانات المحفوظة</Button>{rows(d.findings).length === 0 ? <EmptyState title="لا توجد فروقات مسجلة" /> : <div className="space-y-3">{rows(d.findings).map(f => <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><div><span className="text-sm">{text(f.code ?? f.kind ?? f.id)}</span> <Status value={f.status} /></div><Button variant="outline" disabled={busy || f.status === "resolved"} onClick={() => void run(async () => { const resolution = await askText("توضيح معالجة الفرق دون إعادة إرسال مالي", { required: true }); if (resolution !== null) await rpc("wf_finding_resolve", { _org: orgId, _finding: f.id, _resolution: resolution }); })}>تسجيل المعالجة</Button></div>)}</div>}</Card>
          {!delegated && <Card title="تحضير فقط — لا إرسال"><div className="flex flex-wrap gap-2"><Button disabled={busy} variant="outline" onClick={() => void run(async () => { const result = await tick({ data: { orgId } }); setWorkerResult(result.enabled); if (result.enabled !== false) throw new Error("unexpected_worker_state"); }, "أعاد الخادم enabled=false؛ لم تُعالج عمليات")}>فحص تعطيل العامل</Button></div>{workerResult !== null && <p className="mt-2 text-sm" dir="ltr">enabled={String(workerResult)}</p>}</Card>}
        </>}
        {section === "operations" && <>{!delegated && <Card title="تحضير الوقائع المالية المحفوظة"><p className="mb-3 text-sm">يستخدم أحداث المستحقات والتحصيلات الحالية فقط؛ لا ينشئ تحصيلًا أو سندًا جديدًا، ولا يرسل إلى وافق. الإعدادات غير المعتمدة تبقى محجوبة.</p><Button variant="outline" disabled={busy} onClick={() => void run(async () => { const r = await prepareOutbox({ data: base }); return `تحضير الطابور: ${r.prepared} جاهزة للمحاكاة، ${r.needsReview} تحتاج مراجعة؛ لا إرسال خارجي.`; })}>تحضير الطابور دون إرسال</Button></Card>}<WafeqOperations key={connectionId} orgId={orgId} connectionId={connectionId} schools={rows(overview.data?.schools)} delegated={delegated} /></>}
        {section === "audit" && <>{audit.isPending ? <LoadingState /> : audit.isError ? <ErrorState message="تعذر تحميل التدقيق" onRetry={() => void audit.refetch()} /> : <SafeList title="سجل التدقيق" data={Array.isArray(audit.data) ? audit.data : rows(audit.data?.items)} />}<SafeList title="أحداث الاتصال" data={rows(d.events)} /></>}
      </>}
    </>}
  </div>;
  function saveMapping(p: Row) { return run(async () => { if (delegated) return; if (await ask(p.approved ? "اعتماد هذا التعيين صراحة بصفة المالك؟" : "حفظ التعيين دون اعتماد؟")) await rpc("wf_mapping_save", { _org: orgId, _id: p.id ?? null, _p: { ...p, connection_id: connectionId } }); }); }
}

type ConnectionDraft = ReturnType<typeof blankConnection>;
function ConnectionForm({ orgId, connection, initialMethod, disabled, save, run }: { orgId: string; connection?: Row | undefined; initialMethod: "api_key" | "oauth"; disabled: boolean; save: (data: ConnectionDraft & { orgId: string; id: string | null }) => Promise<string>; run: Run }) {
  const [form, setForm] = useState<ConnectionDraft>(() => ({ ...blankConnection(), name: connection?.name ?? "", environment: connection?.environment ?? "demo", authMethod: connection?.auth_method ?? initialMethod, oauthClientId: connection?.oauth_client_id ?? "" }));
  const update = (key: keyof ConnectionDraft, value: string) => setForm(f => ({ ...f, [key]: value }));
  return <Card title={connection ? "تعديل الاتصال" : "إنشاء اتصال"}><form className="grid gap-3 sm:grid-cols-2" autoComplete="off" onSubmit={e => { e.preventDefault(); if (disabled) return; void run(async () => { if (!await ask("حفظ إعدادات الاتصال؟ لا يعني الحفظ نجاح الاختبار.")) return; const data = { ...form, orgId, id: connection?.id ?? null }; try { return await save(data); } finally { setForm(f => ({ ...f, apiKey: "", oauthClientSecret: "", webhookSecret: "" })); } }); }}>
    <Field label="اسم الاتصال"><Input required minLength={2} maxLength={120} disabled={disabled} value={form.name} onChange={e => update("name", e.target.value)} /></Field>
    <Field label="البيئة"><select className={SELECT} disabled={disabled} value={form.environment} onChange={e => update("environment", e.target.value)}><option value="demo">تجريبية Demo</option><option value="test">اختبار — محاكاة فقط</option><option value="live" disabled>إنتاج — غير متاح في هذه المرحلة</option></select></Field>
    <Field label="المصادقة"><select className={SELECT} disabled={disabled} value={form.authMethod} onChange={e => setForm(f => ({ ...f, authMethod: e.target.value as ConnectionDraft["authMethod"], apiKey: "", oauthClientId: "", oauthClientSecret: "" }))}><option value="api_key">API Key</option><option value="oauth">OAuth</option></select></Field>
    {(form.authMethod === "api_key" ? [["apiKey", "مفتاح API"]] : [["oauthClientId", "معرف تطبيق OAuth"], ["oauthClientSecret", "سر تطبيق OAuth"]]).map(([key, label]) => <Field key={key} label={label!}><Input type="password" autoComplete="new-password" dir="ltr" maxLength={key === "oauthClientId" ? 500 : 4000} disabled={disabled} value={form[key as keyof ConnectionDraft]} onChange={e => update(key as keyof ConnectionDraft, e.target.value)} /></Field>)}
    {form.authMethod === "oauth" && <WafeqOAuthRedirectField />}
    <p className="text-sm text-muted-foreground sm:col-span-2">الأسرار المحفوظة لا تُعرض. إعداد Webhook اختياري ومنفصل بعد الحفظ؛ لا يمنع القراءة والمزامنة اليدوية المعتمدة. اختيار Demo لا يثبت أن المنشأة الخارجية تجريبية.</p><Button disabled={disabled} type="submit">{form.authMethod === 'api_key' ? 'حفظ واختبار الاتصال' : 'حفظ إعدادات OAuth'}</Button>
  </form></Card>;
}
export function ReferenceList({ title, data }: { title: string; data: Row[] }) {
  return <Card title={title}>{data.length ? <ul className="grid max-h-72 gap-2 overflow-auto sm:grid-cols-2">{data.map((r, i) => { const names = wafeqNames(r); return <li key={`${idOf(r)}:${i}`} className="min-w-0 rounded-lg border p-3 text-sm"><p>{names.primary || idOf(r)}</p>{names.secondary && <p dir="ltr" className="text-start text-xs text-muted-foreground">{names.secondary}</p>}<p dir="ltr" className="break-all text-start text-xs text-muted-foreground">{idOf(r)}</p></li>; })}</ul> : <EmptyState title="لا توجد مراجع محفوظة" hint="زامن هذا المورد للقراءة قبل تعيين المعرفات." />}</Card>;
}
function mappingKind(m: Row): MappingKind {
  if (m.category === "payment" || m.category === "expense" || m.category === "tax") return m.category;
  const prefix = String(m.key ?? "").split(".")[0];
  return prefix === "customer" || prefix === "service" || prefix === "revenue" || prefix === "credit" || prefix === "obligation" ? prefix : "revenue";
}
function MappingEditor({ kinds, mappings, refs, disabled, onSave }: { kinds: MappingKind[]; mappings: Row[]; refs: (r: WafeqResource) => Row[]; disabled: boolean; onSave: (p: Row) => Promise<void> }) {
  const [kind, setKind] = useState<MappingKind>(kinds[0]!);
  const [id, setId] = useState("");
  const [source, setSource] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [approved, setApproved] = useState(false);
  function load(r?: Row) { const k = r ? mappingKind(r) : kinds[0]!; setId(r?.id ?? ""); setKind(k); setSource(r ? String(r.key ?? "").replace(`${k}.`, "") : ""); setValues(r?.value ?? {}); setApproved(r?.approved === true); }
  const valid = source.trim() && MAPPING_FIELDS[kind].every(f => !values[f.key] ? !f.required : refs(f.resource).some(r => idOf(r) === values[f.key]));
  return <Card title="تعيينات معتمدة بمعرفات رسمية"><div className="mb-3 flex flex-wrap gap-2"><Button variant="outline" disabled={disabled} onClick={() => load()}>تعيين جديد</Button>{mappings.filter(m => kinds.includes(mappingKind(m))).map(m => <Button key={m.id} variant="outline" disabled={disabled} onClick={() => load(m)}>{MAPPING_LABELS[mappingKind(m)]}: {text(m.key)} {m.approved === true ? "✓" : "— غير معتمد"}</Button>)}</div><form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); if (!disabled && valid) void onSave({ id: id || null, category: ["customer", "service", "credit", "obligation"].includes(kind) ? "revenue" : kind, key: `${kind}.${source.trim()}`, value: values, approved }); }}>
    <Field label="نوع التعيين"><select className={SELECT} disabled={disabled} value={kind} onChange={e => { setKind(e.target.value as MappingKind); setId(""); setValues({}); setApproved(false); }}>{kinds.map(k => <option key={k} value={k}>{MAPPING_LABELS[k]}</option>)}</select></Field>
    <Field label="معرف المصدر في ركاز (رسم/عميل/طريقة سداد)"><Input required maxLength={200} disabled={disabled} value={source} onChange={e => { setSource(e.target.value); setApproved(false); }} /></Field>
    {MAPPING_FIELDS[kind].map(f => <Pick key={f.key} label={f.label} value={values[f.key] ?? ""} disabled={disabled} required={f.required ?? false} options={refs(f.resource)} onChange={v => { setValues(x => ({ ...x, [f.key]: v })); setApproved(false); }} />)}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={approved} onChange={e => setApproved(e.target.checked)} />اعتماد صريح من المالك</label><Button type="submit" disabled={disabled || !valid}>حفظ التعيين</Button>
  </form></Card>;
}
function SchoolLinks({ schools, links, refs, disabled, onSave }: { schools: Row[]; links: Row[]; refs: (r: WafeqResource) => Row[]; disabled: boolean; onSave: (p: Row) => Promise<void> }) {
  const [school, setSchool] = useState("");
  const [branch, setBranch] = useState("");
  const [cost, setCost] = useState("");
  const [approved, setApproved] = useState(false);
  const existing = links.find(l => l.school_id === school);
  const valid = schools.some(s => idOf(s) === school) && refs("branches").some(r => idOf(r) === branch) && (!cost || refs("costCenters").some(r => idOf(r) === cost));
  return <Card title="ربط المدرسة بالمنشأة الرسمية للاتصال"><p className="mb-3 text-sm text-muted-foreground">المنشأة هي هوية الاتصال المختبرة. الفروع ومراكز التكلفة من مراجعها فقط.</p>{!schools.length ? <EmptyState title="لا توجد مدارس متاحة" /> : <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); if (!disabled && valid) void onSave({ id: existing?.id ?? null, school_id: school, branch_id: branch, cost_center_id: cost || null, approved }); }}><Pick label="المدرسة" value={school} options={schools} disabled={disabled} required onChange={v => { setSchool(v); const l = links.find(x => x.school_id === v); setBranch(l?.branch_id ?? ""); setCost(l?.cost_center_id ?? ""); setApproved(l?.approved === true); }} /><Pick label="الفرع الرسمي" value={branch} options={refs("branches")} disabled={disabled} required onChange={setBranch} /><Pick label="مركز التكلفة الرسمي (اختياري)" value={cost} options={refs("costCenters")} disabled={disabled} onChange={setCost} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={approved} disabled={disabled} onChange={e => setApproved(e.target.checked)} />اعتماد الربط إداريًا</label><Button type="submit" disabled={disabled || !valid}>حفظ ربط المدرسة</Button></form>}</Card>;
}
function SafeList({ title, data }: { title: string; data: Row[] }) {
  // Deliberate allowlist: never render payload, request, response, error, metadata, or secrets.
  return <Card title={title}>{!data.length ? <EmptyState title="لا توجد سجلات" /> : <div className="grid gap-3 sm:grid-cols-2">{data.map((r, i) => <article key={r.id ?? i} className="min-w-0 space-y-2 rounded-lg border p-3 text-sm"><p className="break-all">{text(r.action ?? r.event_type ?? r.operation_type ?? r.resource ?? r.id)}</p>{(r.status ?? r.state) && <Status value={r.status ?? r.state} />}<dl className="grid grid-cols-2 gap-2 text-xs text-muted-foreground"><dt>التاريخ</dt><dd>{fmt(r.created_at ?? r.updated_at ?? r.last_synced_at)}</dd>{r.attempts != null && <><dt>المحاولات</dt><dd>{text(r.attempts)}</dd></>}</dl></article>)}</div>}</Card>;
}
