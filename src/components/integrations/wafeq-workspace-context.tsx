import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import type { WafeqRow } from '@/lib/wafeq-display';
import { STATUS_LABELS, type WafeqFilters } from '@/lib/wafeq-model';
import { SELECT } from '@/components/ui/native-select';
import { Button } from '@/components/ui/button';
import { PageSections } from '@/components/ui/page-sections';
import { ACCOUNTING_PANELS, FINANCE_DESTINATIONS, OPERATION_PANELS, connectionPreferenceKey, financeDestination, resolveWorkspaceConnection } from './wafeq-workspace-state';

export function useWafeqConnectionScope(orgId: string, connections: WafeqRow[], explicit?: string, adding = false) {
  const [preference, setPreference] = useState<{ org: string; key: string; saved: string }>({ org: '', key: '', saved: '' });
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const key = data.session?.user.id ? connectionPreferenceKey(data.session.user.id, orgId) : '';
      let saved = ''; try { saved = key ? localStorage.getItem(key) ?? '' : ''; } catch { /* Display preferences are optional. */ }
      setPreference({ org: orgId, key, saved });
    }).catch(() => { if (active) setPreference({ org: orgId, key: '', saved: '' }); });
    return () => { active = false; };
  }, [orgId]);
  const loaded = preference.org === orgId;
  const resolved = resolveWorkspaceConnection(connections, explicit, loaded ? preference.saved : undefined, adding || (!explicit && !loaded));
  useEffect(() => {
    const id = resolved.connection?.['id'];
    if (!loaded || !id || !preference.key) return;
    try { localStorage.setItem(preference.key, String(id));
      if (preference.saved !== String(id)) setPreference(current => ({ ...current, saved: String(id) })); } catch { /* Never block navigation on storage. */ }
  }, [loaded, preference.key, resolved.connection?.['id']]);
  return { ...resolved, loaded };
}
export function WafeqConnectionIdentity({ connection }: { connection: WafeqRow }) {
  return <dl aria-label="سياق اتصال وافق" className="grid gap-3 rounded-xl border bg-muted/20 p-4 text-sm sm:grid-cols-3">
    <div><dt className="text-muted-foreground">الاتصال</dt><dd className="mt-1 font-semibold">{String(connection['name'] ?? '—')} · {STATUS_LABELS[String(connection['status']) as keyof typeof STATUS_LABELS] ?? 'غير متحقق'}</dd><dd className="break-all text-xs text-muted-foreground"><bdi>{String(connection['id'] ?? '')}</bdi></dd></div>
    <div><dt className="text-muted-foreground">المنشأة</dt><dd className="mt-1 font-semibold">{String(connection['wafeq_organization_name'] || connection['wafeq_organization_id'] || 'لم تُتحقق المنشأة')}</dd></div>
    <div><dt className="text-muted-foreground">البيئة / الإرسال العام</dt><dd className="mt-1"><bdi>{String(connection['environment'] ?? '—')}</bdi> · {connection['financial_posting_enabled'] === true ? 'مفتوح ضمن النطاق المعتمد' : 'مغلق'}</dd></div>
  </dl>;
}
export function WafeqUnavailableConnection() { return <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">الاتصال المطلوب أو المحفوظ غير متاح أو غير مصرح به. اختر اتصالًا جديدًا؛ لم يتم التبديل إلى اتصال آخر.</p>; }
export function WafeqCrossLink({ area, filters, connectionId, panel = 'overview', children }: { area: 'technical' | 'financial'; filters: WafeqFilters; connectionId: string; panel?: string; children?: React.ReactNode }) {
  const cls = 'inline-flex min-h-11 items-center rounded-md border px-4 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring';
  return area === 'technical' ? <Link className={cls} to="/app/finance" search={{ ...filters, v: 'wafeq', wf_connection: connectionId, wf_tab: panel }}>{children ?? 'فتح التكامل المحاسبي'}</Link> : <Link className={cls} to="/app/integrations" search={{ ...filters, tab: 'services', svc: 'wafeq', wf_connection: connectionId, wf_tab: panel === 'overview' ? 'connection' : panel }}>{children ?? 'فتح إعدادات الاتصال'}</Link>;
}
export function WafeqFinanceNavigation({ panel, onChange }: { panel: string; onChange: (tab: string) => void }) {
  const destination = financeDestination(panel);
  const panels = destination === 'setup' ? ACCOUNTING_PANELS : destination === 'operations' ? OPERATION_PANELS : [];
  return <div className="space-y-3">
    <label className="grid gap-1 text-sm sm:hidden">وجهة التكامل المحاسبي<select className={SELECT} value={destination} onChange={e => onChange(e.target.value === 'setup' ? 'accounts' : e.target.value)}>{FINANCE_DESTINATIONS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
    <div className="hidden sm:block"><PageSections label="وجهات التكامل المحاسبي" items={FINANCE_DESTINATIONS} value={destination} onValueChange={v => onChange(v === 'setup' ? 'accounts' : v)} /></div>
    {!!panels.length && <nav aria-label="لوحات الوجهة" className="flex flex-wrap gap-2">{panels.map(p => <Button key={p.value} variant={p.value === panel ? 'secondary' : 'outline'} aria-current={p.value === panel ? 'page' : undefined} onClick={() => onChange(p.value)}>{p.label}</Button>)}</nav>}
  </div>;
}

export function WafeqSchoolPicker({ schools, value, onChange }: { schools: WafeqRow[]; value: string; onChange: (id: string) => void }) {
  return <label className="grid max-w-xl gap-1 text-sm">نطاق المدرسة<select className={SELECT} value={value} onChange={e=>onChange(e.target.value)}><option value="">كل المدارس المصرح بها</option>{value&&!schools.some(s=>s['id']===value)&&<option value={value}>مدرسة غير متاحة — اختر نطاقًا جديدًا</option>}{schools.map(s=><option key={String(s['id'])} value={String(s['id'])}>{String(s['name'])}</option>)}</select></label>;
}
