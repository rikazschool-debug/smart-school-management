import { useState } from 'react';
import { WafeqSection } from './wafeq-ui';
import { Button } from '@/components/ui/button';
import { POLICY_LABELS, type PolicyCode } from '@/lib/wafeq-model';
import { readinessTarget } from './wafeq-workspace-state';
import type { WafeqRow } from '@/lib/wafeq-display';
const rows = (value: unknown): WafeqRow[] => Array.isArray(value) ? value : [];
export function followUpIssues(data: WafeqRow | undefined, findings: WafeqRow[], schools: WafeqRow[]) {
  const allowed = (item: WafeqRow) => !item['school_id'] || schools.some(s => s['id'] === item['school_id']);
  const setup = rows(data?.['missing_setup']).filter(allowed);
  const policies = Array.isArray(data?.['missing_policies']) ? data['missing_policies'] as string[] : [];
  return [
    ...setup.map(item => { const code = String(item['key'] ?? item['code'] ?? ''); const panel = readinessTarget(code); return { code, school: String(item['school_id'] ?? ''), label: String(item['label'] ?? 'تعيين يحتاج مراجعة'), panel, priority: panel === 'connection' ? 0 : panel === 'schools' ? 1 : 2, effect: 'يوقف تجهيز العمليات التي تحتاج هذا الربط', next: panel === 'channels' ? 'استكمل إعداد الوسيلة أو المنفذ في ركاز' : panel === 'payments' ? 'عيّن حساب وافق للوسيلة الأساسية ضمن المدرسة المختارة' : 'راجع التعيين واعتمده ضمن المدرسة المختارة' }; }),
    ...policies.filter(code => !setup.some(item => String(item['key'] ?? item['code']).includes(code))).map(code => ({ code, school: '', label: POLICY_LABELS[code as PolicyCode] ?? 'سياسة غير معتمدة', panel: 'policies', priority: 3, effect: 'يوقف العمليات التي تتطلب هذه السياسة', next: 'راجع القرار والفترة واعتمد السياسة' })),
    ...findings.filter(f => f['status'] !== 'resolved' && allowed(f)).map(f => ({ code: `finding:${String(f['id'])}`, school: String(f['school_id'] ?? ''), label: 'فرق مطابقة يحتاج مراجعة', panel: 'sync', priority: 4, effect: 'تحتاج نتيجة المستند إلى مراجعة', next: 'قارن المستند والمصدر وسجل معالجة الفرق' })),
  ].sort((a,b) => a.priority - b.priority);
}
export function WafeqFollowUp({ data, findings, schools, pending, failed, onOpen, delegated = false }: { data?: WafeqRow | undefined; findings: WafeqRow[]; schools: WafeqRow[]; pending: boolean; failed: boolean; onOpen: (panel: string, school: string, code: string) => void; delegated?: boolean }) {
  const [all, setAll] = useState(false);
  const issues = followUpIssues(data, findings, schools);
  const known = data && (Array.isArray(data['missing_setup']) || Array.isArray(data['missing_policies']));
  return <WafeqSection title="يحتاج إجراء" defaultOpen {...(!pending && !failed && known ? { count: issues.length } : {})}>
    {pending ? <p role="status">جارٍ التحقق من الجاهزية…</p> : failed || !known ? <p role="alert">تعذر التحقق من النواقص؛ لا تعني هذه الحالة أن الإعداد مكتمل.</p> : <>
      <p className="text-sm text-muted-foreground">{issues.length ? 'الأعلى أثرًا أولًا، ضمن المدارس المصرح بها فقط.' : 'لا توجد نواقص في البيانات التي تم التحقق منها.'}</p>
      <ul className="divide-y">{(all ? issues : issues.slice(0,5)).map((issue, index) => <li key={`${issue.code}:${issue.school}:${index}`} className="grid gap-3 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-1"><p className="font-semibold">{issue.label}</p><p className="text-xs text-muted-foreground">{String(schools.find(s => s['id'] === issue.school)?.['name'] ?? 'النطاق المختار')} · {issue.effect}</p><p className="text-xs">الخطوة التالية: {issue.next}</p></div>
        {delegated && issue.panel !== 'sync' ? <span className="self-center text-xs text-muted-foreground">يتطلب مدير النظام</span> : <Button variant="outline" onClick={() => onOpen(issue.panel, issue.school, issue.code)}>فتح المعالجة</Button>}
      </li>)}</ul>
      {issues.length > 5 && <Button variant="ghost" onClick={() => setAll(!all)}>{all ? 'عرض أهم خمسة' : `عرض الكل (${issues.length})`}</Button>}
    </>}
  </WafeqSection>;
}
