import { WafeqSection } from './wafeq-ui';
import { Button } from '@/components/ui/button';
import { POLICY_LABELS, type PolicyCode } from '@/lib/wafeq-model';
import { readinessTarget } from './wafeq-workspace-state';
import type { WafeqRow } from '@/lib/wafeq-display';
const rows = (value: unknown): WafeqRow[] => Array.isArray(value) ? value : [];
export function WafeqFollowUp({ data, findings, schools, pending, failed, onOpen }: { data?: WafeqRow; findings: WafeqRow[]; schools: WafeqRow[]; pending: boolean; failed: boolean; onOpen: (panel: string, school: string, code: string) => void }) {
  const setup = rows(data?.['missing_setup']).filter(item => !item['school_id'] || schools.some(s => s['id'] === item['school_id']));
  const policies = Array.isArray(data?.['missing_policies']) ? data['missing_policies'] as string[] : [];
  const issues = [
    ...setup.map(item => ({ code: String(item['key'] ?? item['code'] ?? ''), school: String(item['school_id'] ?? ''), label: String(item['label'] ?? 'تعيين يحتاج مراجعة'), panel: readinessTarget(String(item['key'] ?? item['code'] ?? '')) })),
    ...policies.filter(code => !setup.some(item => String(item['code']).includes(code))).map(code => ({ code, school: '', label: POLICY_LABELS[code as PolicyCode] ?? 'سياسة غير معتمدة', panel: 'policies' })),
    ...findings.filter(f => f['status'] !== 'resolved' && (!f['school_id'] || schools.some(s => s['id'] === f['school_id']))).map(f => ({ code: `finding:${String(f['id'])}`, school: String(f['school_id'] ?? ''), label: 'فرق مطابقة يحتاج مراجعة', panel: 'sync' })),
  ];
  const known = data && (Array.isArray(data['missing_setup']) || Array.isArray(data['missing_policies']));
  return <WafeqSection title="يحتاج إجراء" defaultOpen {...(!pending && !failed && known ? { count: issues.length } : {})}>
    {pending ? <p role="status">جارٍ التحقق من الجاهزية…</p> : failed || !known ? <p role="alert">تعذر التحقق من النواقص؛ لا تعني هذه الحالة أن الإعداد مكتمل.</p> : <>
      <p className="text-sm text-muted-foreground">{issues.length ? `${issues.length} عنصرًا في هذه القائمة يحتاج إجراء. نتائج المحاكاة ليست مستندات رسمية.` : 'لا توجد نواقص في البيانات التي تم التحقق منها.'}</p>
      <ul className="space-y-2">{issues.map((issue, index) => <li key={`${issue.code}:${issue.school}:${index}`} className="grid gap-3 rounded-lg border p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
        <div><p className="font-semibold">{issue.label}</p><p className="text-xs text-muted-foreground">{String(schools.find(s => s['id'] === issue.school)?.['name'] ?? (issue.school ? 'مدرسة ضمن النطاق المصرح' : 'اختر المدرسة في لوحة المعالجة'))}</p></div>
        <Button variant="outline" onClick={() => onOpen(issue.panel, issue.school, issue.code)}>فتح المعالجة</Button>
      </li>)}</ul>
    </>}
  </WafeqSection>;
}
