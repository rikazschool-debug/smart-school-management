import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Download, Eye, FileCheck2, Loader2, Printer } from 'lucide-react';
import { downloadWafeqStudentDocument, downloadWafeqStudentInvoice } from '@/lib/wafeq-phase2.functions';
import { Button } from '@/components/ui/button';
import type { DocumentRow } from '@/lib/wafeq-documents';

// The caller keys this component by connection + document: a late result can never
// become the next document's file. Only the server-authorized Wafeq original is used.
export function WafeqOfficialDocument({ orgId, connectionId, document: d }: { orgId: string; connectionId: string; document: DocumentRow }) {
  const invoice = useServerFn(downloadWafeqStudentInvoice), other = useServerFn(downloadWafeqStudentDocument);
  const [file, setFile] = useState<{ blob: Blob; filename: string }>();
  const [actionError, setActionError] = useState('');
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) return;
    const next = URL.createObjectURL(file.blob); setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  const prepare = useMutation({ mutationFn: async () => {
    if (!d['studentId'] || !d['_display_branch'] || !['invoices', 'payments', 'credit_notes'].includes(String(d['resource']))) throw new Error('لا تتوفر نسخة ضمن نطاق الطالب المعتمد');
    const base = { orgId, connectionId, studentId: String(d['studentId']) };
    const result = d['resource'] === 'invoices'
      ? await invoice({ data: { ...base, invoiceId: String(d['id']) } })
      : await other({ data: { ...base, documentId: String(d['id']), kind: d['resource'] === 'payments' ? 'payment' : 'credit' } });
    const raw = atob(result.base64);
    if (result.official !== true || !raw.startsWith('%PDF-')) throw new Error('لم تُرجع الخدمة نسخة أصلية صالحة من وافق؛ لم تُنشأ نسخة بديلة');
    return { blob: new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))], { type: 'application/pdf' }), filename: result.filename };
  }, onSuccess: setFile });
  const available = !!d['studentId'] && !!d['_display_branch'] && ['invoices', 'payments', 'credit_notes'].includes(String(d['resource']));
  const open = (print: boolean) => {
    setActionError('');
    const tab = window.open(print ? '' : url, '_blank');
    if (!tab) { setActionError('اسمح بفتح نافذة النسخة الأصلية، أو استخدم تحميل الأصل'); return; }
    tab.opener = null;
    if (print) {
      // Register on the embedded original, not the transient about:blank Window:
      // navigation to the PDF would discard that Window's load listener.
      tab.document.title = 'طباعة النسخة الأصلية من وافق';
      tab.document.body.style.margin = '0';
      const frame = tab.document.createElement('iframe');
      frame.title = 'النسخة الأصلية من وافق';
      frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
      frame.addEventListener('load', () => {
        try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
        catch { setActionError('استخدم أمر الطباعة في عارض النسخة الأصلية أو بعد تحميلها'); }
      }, { once: true });
      frame.src = url;
      tab.document.body.replaceChildren(frame);
    }
  };
  return <section aria-label="النسخة الأصلية من وافق" className="space-y-3 rounded-xl border bg-muted/30 p-4">
    <div className="flex items-center gap-2"><FileCheck2 className="size-5 text-primary" aria-hidden="true"/><h4 className="font-semibold">النسخة الأصلية من وافق</h4></div>
    <p className="text-sm text-muted-foreground">تجهيز نسخة المستند الصادر من وافق فقط، دون إنشاء فاتورة أو سند جديد.</p>
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {!file && <Button className="col-span-2" disabled={!available || prepare.isPending} onClick={() => { setActionError(''); prepare.mutate(); }}>
        {prepare.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true"/> : <FileCheck2 className="size-4" aria-hidden="true"/>}{prepare.isPending ? 'جارٍ تجهيز الأصل…' : prepare.isError ? 'إعادة تجهيز النسخة الرسمية' : 'تجهيز النسخة الرسمية'}
      </Button>}
      <Button variant="outline" disabled={!url} onClick={() => open(false)}><Eye className="size-4" aria-hidden="true"/>عرض الأصل</Button>
      <Button variant="outline" disabled={!url} onClick={() => {
        if (!file) return;
        const a = window.document.createElement('a'); a.href = url; a.download = file.filename;
        window.document.body.appendChild(a); a.click(); a.remove();
      }}><Download className="size-4" aria-hidden="true"/>تحميل الأصل</Button>
      <Button variant="outline" disabled={!url} onClick={() => open(true)}><Printer className="size-4" aria-hidden="true"/>طباعة الأصل</Button>
    </div>
    {file && <p role="status" className="text-sm text-primary">النسخة الأصلية جاهزة للعرض والتحميل والطباعة.</p>}
    {!available && <p className="text-sm text-muted-foreground">يلزم ربط طالب فريد ونطاق عرض متحقق لإتاحة النسخة.</p>}
    {prepare.isError && <p role="alert" className="text-sm text-destructive">{prepare.error instanceof Error ? prepare.error.message : 'تعذر تجهيز الأصل؛ حاول مرة أخرى'}</p>}
    {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
    {file && <p className="text-xs text-muted-foreground">تفتح الطباعة النسخة الأصلية في نافذة مستقلة؛ يمكنك أيضًا طباعتها من عارض PDF بعد التحميل.</p>}
  </section>;
}