import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { authHeaders } from './wafeq';
import { approvedRead, wafeqSecret } from './wafeq.server';
import { isConnectionTestBackend } from './connection-test-policy';
import { matchStudent, p2Row, p2Rows, studentNumberField, verifyPhase2Items, type P2Row } from './wafeq-phase2';
import { phase2InvoicePreview } from './wafeq-phase2-invoice.server';
async function rpc(name: string, args: P2Row) { const r = await supabaseAdmin.rpc(name as never, args as never); if (r.error) throw new Error('تعذر الإجراء؛ تحقق من الصلاحية والمرجع والمنشأة'); return r.data as unknown; }
export async function phase2Access(actor: string, org: string, connection: string) {
  if (!isConnectionTestBackend(process.env['SUPABASE_URL'])) throw new Error('بيئة الاختبار فقط');
  await rpc('_wf_connection_authorize', { _actor: actor, _org: org, _connection: connection, _action: 'manage' });
  if (await rpc('_wf_owner', { _org: org, _actor: actor }) !== true) throw new Error('مدير النظام فقط');
  const secret = await wafeqSecret(connection);
  if (secret['org_id'] !== org || secret['environment'] !== 'demo' || secret['status'] !== 'connected' || !secret['wafeq_organization_id']) throw new Error('يلزم اتصال متحقق في بيئة الاختبار');
  return secret;
}
/** Strict GET-only, rechecked before and after every page. No provider write capability. */
export async function phase2Read(actor: string, org: string, connection: string, path: 'items' | 'custom-fields' | 'contacts' | 'invoices' | 'credit-notes', resource: 'items' | 'customers' | 'suppliers' | 'invoices' | 'creditNotes', params: Record<string, string> = {}, document?: string) {
  const initial = await phase2Access(actor, org, connection), approval = approvedRead(initial, connection, resource);
  if (document && !/^[A-Za-z0-9_-]{1,200}$/.test(document)) throw new Error('معرّف مستند غير صالح');
  const base = `https://api.wafeq.com/v1/${path}/`, expectedPath = new URL(`${base}${document ? `${document}/` : ''}`).pathname;
  let url = `${base}${document ? `${document}/` : ''}?${new URLSearchParams(params)}`, visits = 0;
  const visited = new Set<string>(), result: P2Row[] = [];
  const recheck = async () => { const current = await phase2Access(actor, org, connection); const a = approvedRead(current, connection, resource); if (a.id !== approval.id || current['revision'] !== initial['revision'] || current['wafeq_organization_id'] !== initial['wafeq_organization_id']) throw new Error('تغير الاتصال أو التصريح أثناء القراءة'); await rpc('_wf_read_check', { _actor: actor, _connection: connection, _revision: current['revision'], _organization: a.organization, _resource: resource, _action: 'manage' }); return current; };
  while (url) {
    const u = new URL(url);
    if (visited.has(url) || ++visits > 100 || u.origin !== 'https://api.wafeq.com' || u.pathname !== expectedPath || u.username || u.password || u.hash) throw new Error('قراءة غير مكتملة؛ لا يمكن إثبات غياب السجل');
    visited.add(url); const current = await recheck();
    const response = await fetch(url, { method: 'GET', redirect: 'manual', headers: authHeaders(current['auth_method'] === 'oauth' ? { kind: 'bearer', value: String(current['access_token']) } : { kind: 'apiKey', value: String(current['api_key']) }, approval.organization), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`تعذر قراءة وافق (${response.status})؛ لا يعني ذلك غياب السجل`);
    const raw = await response.text(); if (raw.length > 2_000_000) throw new Error('استجابة أكبر من الحد');
    const body = p2Row(JSON.parse(raw)); await recheck();
    if (document) return [body];
    if (!Array.isArray(body['results'])) throw new Error('نتيجة القراءة غير مكتملة');
    result.push(...p2Rows(body['results'])); if (result.length > 10000) throw new Error('قراءة غير مكتملة؛ تجاوز حد الصفحة');
    if (body['next'] === null || body['next'] === undefined || body['next'] === '') break;
    if (typeof body['next'] !== 'string') throw new Error('ترقيم غير صالح'); url = new URL(body['next'], url).href;
  }
  return result;
}
export async function phase2Catalog(actor: string, org: string, connection: string) {
  const [items, fields] = await Promise.all([phase2Read(actor, org, connection, 'items', 'items'), phase2Read(actor, org, connection, 'custom-fields', 'customers')]);
  const numberField = studentNumberField(fields);
  return { items: verifyPhase2Items(items), fields, studentFieldReady: !!numberField, studentFieldReason: numberField ? 'حقل نصي لجهات الاتصال يحفظ الأصفار الأولى' : 'يلزم تهيئة حقل رقم الطالب في وافق', liveRead: true, noProviderWrites: true };
}
export async function phase2Students(actor: string, org: string, connection: string, offset: number, query: string, studentId?: string) {
  await phase2Access(actor, org, connection);
  const schoolResult = await supabaseAdmin.from('schools').select('id,name').eq('org_id', org);
  if (schoolResult.error) throw new Error('تعذر قراءة المدارس');
  const schools = schoolResult.data;
  if (!schools.length) return { students: [], total: 0 };
  let request = supabaseAdmin.from('students').select('id,school_id,full_name,national_id', { count: 'exact' }).in('school_id', schools.map(s => s.id)).order('id').range(offset, offset + 49);
  if (query) request = request.ilike('full_name', `%${query.replace(/[%_]/g, '')}%`);
  if (studentId) request = request.eq('id', studentId);
  const r = await request; if (r.error) throw new Error('تعذر قراءة الطلاب');
  const ids = r.data.map(s => s.id); if (!ids.length) return { students: [], total: r.count ?? 0 };
  const [refs, guardians, links] = await Promise.all([
    supabaseAdmin.from('wf_student_refs' as never).select('*').eq('org_id', org).in('student_id', ids),
    supabaseAdmin.from('student_guardians').select('student_id,guardian_id,guardians(full_name,national_id,phone)').in('student_id', ids),
    supabaseAdmin.from('wf_customer_links').select('party_id,wafeq_contact_id,student_number,wafeq_organization_id,verified_at').eq('org_id', org).eq('connection_id', connection).eq('party_kind', 'student').is('ended_at', null).in('party_id', ids),
  ]);
  if (refs.error || guardians.error || links.error) throw new Error('تعذر قراءة مرجع الطالب أو أولياء الأمور');
  return { students: r.data.map(s => { const ref = p2Rows(refs.data).find(r => r['student_id'] === s.id) ?? {}; const gs = p2Rows(guardians.data).filter(g => g['student_id'] === s.id).map(g => p2Row(g['guardians'])); const complete = gs.filter(g => g['full_name'] && g['national_id'] && g['phone']); const g = complete[0] ?? gs[0] ?? {}; return { id: s.id, school_id: s.school_id, school: schools.find(h => h.id === s.school_id)?.name, name: s.full_name, national_id: s.national_id, student_number: ref['student_number'] ?? '', address: ref['address'] ?? '', guardian_name: g['full_name'] ?? '', guardian_national_id: g['national_id'] ?? '', phone: g['phone'] ?? '', guardian_count: gs.length, previous: links.data.find(l => l.party_id === s.id)?.wafeq_contact_id ?? null }; }), total: r.count ?? 0 };
}
async function studentScope(actor: string, org: string, connection: string, student: string) {
  const r = await phase2Students(actor, org, connection, 0, '', student);
  const s = r.students.find(s => s.id === student); if (!s) throw new Error('الطالب خارج النطاق'); return s;
}
export async function phase2Lookup(actor: string, org: string, connection: string, studentId: string, save = false) {
  const student = await studentScope(actor, org, connection, studentId);
  const fields = await phase2Read(actor, org, connection, 'custom-fields', 'customers'), field = studentNumberField(fields);
  const exact = student.student_number ? await phase2Read(actor, org, connection, 'contacts', 'customers', { external_id: String(student.student_number) }) : [];
  const contacts = exact.some(c => c['external_id'] === student.student_number) ? exact : await phase2Read(actor, org, connection, 'contacts', 'customers', { is_customer: 'true' });
  const match = matchStudent(student, contacts, true, field, student.previous ?? undefined);
  if (save) {
    if (!field || !match.contactId || !['ready', 'linked'].includes(match.state)) throw new Error(match.reason);
    const secret = await phase2Access(actor, org, connection);
    const proof = (await phase2Read(actor, org, connection, 'contacts', 'customers', {}, match.contactId))[0]!;
    const currentMatch = matchStudent(student, [proof], true, field, student.previous ?? undefined);
    if (!['ready', 'linked'].includes(currentMatch.state)) throw new Error(currentMatch.reason);
    await rpc('_wf_phase2_link_verified', { _actor: actor, _org: org, _connection: connection, _student: studentId, _number: student.student_number, _organization: secret['wafeq_organization_id'], _contact: match.contactId, _field: field['id'], _proof: proof });
  }
  return { ...match, saved: save, noProviderWrites: true };
}
export async function phase2BulkPreview(actor: string, org: string, connection: string, offset: number, q: string) {
  const roster = await phase2Students(actor, org, connection, offset, q);
  const [contacts, fields] = await Promise.all([phase2Read(actor, org, connection, 'contacts', 'customers', { is_customer: 'true' }), phase2Read(actor, org, connection, 'custom-fields', 'customers')]);
  const field = studentNumberField(fields);
  return { total: roster.total, students: roster.students.map(s => ({ ...s, match: matchStudent(s, contacts, true, field, s.previous ?? undefined) })), previewOnly: true, noProviderWrites: true };
}
export async function phase2PreviewSource(actor: string, org: string, connection: string, studentId: string, obligationId: string) {
  await phase2Access(actor, org, connection);
  const p = p2Row(await rpc('_wf_source_projection', { _actor: actor, _org: org, _connection: connection, _type: 'sf_obligations', _id: obligationId }));
  const source = p2Row(p['source']); if (source['student_id'] !== studentId) throw new Error('الفاتورة خارج نطاق الطالب');
  const student = await studentScope(actor, org, connection, studentId);
  const catalog = await phase2Catalog(actor, org, connection);
  const snapshot = p2Row(p['mapping_snapshot']);
  const secret = await phase2Access(actor, org, connection); snapshot['wafeq_organization_id'] = secret['wafeq_organization_id'];
  const link = await supabaseAdmin.from('wf_customer_links').select('*').eq('org_id', org).eq('connection_id', connection).eq('party_id', studentId).eq('party_kind', 'student').is('ended_at', null).maybeSingle();
  if (link.error) throw new Error('تعارض ربط الطالب');
  if (link.data) snapshot['linked_student_customer'] = { ...link.data, student_id: studentId, contact_id: link.data.wafeq_contact_id };
  const terms = await supabaseAdmin.from('terms').select('id').eq('year_id', String(source['year_id'])).eq('available', true).order('start_date');
  if (terms.error) throw new Error('تعذر التحقق من تقويم الفصول');
  const preview = phase2InvoicePreview(source, snapshot, student, catalog.fields, terms.data.map((_, index) => index + 1));
  const validItems = new Set(catalog.items.filter(i => i.state === 'verified').map(i => i.itemId));
  if (p2Rows(preview.payload['line_items']).some(l => !validItems.has(l['item'] as never))) preview.blockers.push('الصنف غير متحقق ضمن خريطة الأصناف الـ64');
  const year = await supabaseAdmin.from('academic_years').select('name').eq('id', String(source['year_id'])).maybeSingle();
  return { ...preview, branchName: student.school, yearName: year.data?.name ?? 'غير متحقق', term: source['term'], approvedTotal: source['amount'], realSendAllowed: false, message: 'معاينة فقط؛ إرسال مسودة فعلية يحتاج تصريح اختبار محدد' };
}
export async function phase2Documents(actor: string, org: string, connection: string, studentId: string) {
  await phase2Access(actor, org, connection);
  const link = await supabaseAdmin.from('wf_customer_links').select('wafeq_contact_id,verified_at,wafeq_organization_id').eq('org_id', org).eq('connection_id', connection).eq('party_id', studentId).eq('party_kind', 'student').is('ended_at', null).single();
  const secret = await phase2Access(actor, org, connection);
  if (link.error || !link.data.verified_at || link.data.wafeq_organization_id !== secret['wafeq_organization_id']) throw new Error('يلزم ربط طالب متحقق قبل قراءة مستنداته');
  const contactId = link.data.wafeq_contact_id;
  const [invoices, credits] = await Promise.all([phase2Read(actor, org, connection, 'invoices', 'invoices', { contact: String(contactId) }), phase2Read(actor, org, connection, 'credit-notes', 'creditNotes', { contact: String(contactId) })]);
  return { invoices: invoices.filter(i => String(p2Row(i['contact'])['id'] ?? i['contact']) === contactId), credits: credits.filter(i => String(p2Row(i['contact'])['id'] ?? i['contact']) === contactId), realRead: true };
}
export async function phase2Download(actor: string, org: string, connection: string, studentId: string, invoiceId: string) {
  const documents = await phase2Documents(actor, org, connection, studentId);
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(invoiceId) || !documents.invoices.some(i => i['id'] === invoiceId)) throw new Error('المستند خارج نطاق الطالب');
  const secret = await phase2Access(actor, org, connection), approval = approvedRead(secret, connection, 'invoices');
  await rpc('_wf_read_check', { _actor: actor, _connection: connection, _revision: secret['revision'], _organization: approval.organization, _resource: 'invoices', _action: 'manage' });
  const r = await fetch(`https://api.wafeq.com/v1/invoices/${encodeURIComponent(invoiceId)}/download/`, { method: 'GET', redirect: 'manual', headers: authHeaders(secret['auth_method'] === 'oauth' ? { kind: 'bearer', value: String(secret['access_token']) } : { kind: 'apiKey', value: String(secret['api_key']) }, approval.organization), signal: AbortSignal.timeout(15000) });
  if (!r.ok || !r.headers.get('content-type')?.includes('application/pdf')) throw new Error('النسخة الرسمية غير متاحة من وافق؛ لم تُنشأ نسخة بديلة');
  if (Number(r.headers.get('content-length')) > 2_000_000) { await r.body?.cancel(); throw new Error('النسخة الرسمية تتجاوز حد التنزيل'); }
  const reader = r.body?.getReader(); if (!reader) throw new Error('النسخة الرسمية غير متاحة');
  const chunks: Uint8Array[] = []; let length = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; length += value.byteLength; if (length > 2_000_000) throw new Error('النسخة الرسمية تتجاوز حد التنزيل'); chunks.push(value); } } finally { await reader.cancel(); }
  const bytes = Buffer.concat(chunks); if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new Error('النسخة الرسمية غير صالحة');
  const current = await phase2Access(actor, org, connection); if (approvedRead(current, connection, 'invoices').id !== approval.id) throw new Error('تغير التصريح أثناء التنزيل');
  return { base64: bytes.toString('base64'), filename: `${invoiceId}.pdf`, official: true };
}