/** Owner-confirmed contact-only execution; financial transport is never available here. */
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { phase2Access, phase2Read, phase2Students, phase2Lookup } from './wafeq-phase2.server';
import {
  contactPayloadMatches, PHASE2_ACADEMIC_YEAR_FIELD, PHASE2_CONTACT_FIELD_SPECS,
  phase2AcademicYearField, phase2ContactFieldMap, phase2ContactFieldsReady, phase2TextField,
  studentContactPlan, studentNumberField, studentContactMissing, studentContactPayload,
  p2Row, type P2Row, type Phase2FieldSpec,
} from './wafeq-phase2';
import { approvedRead, WAFEQ_WRITE_TEST_CONNECTIONS } from './wafeq.server';
import { authHeaders } from './wafeq';
import { requestHash, validateContract } from './wafeq/financial';

export function contactWriteAuthority(secret: P2Row, connection: string) {
  if (!WAFEQ_WRITE_TEST_CONNECTIONS.has(connection) || secret['environment'] !== 'demo' || secret['status'] !== 'connected') throw new Error('إنشاء العملاء غير مصرح لهذا الاتصال');
  if (secret['auth_method'] === 'oauth') {
    const scopes = Array.isArray(secret['scopes']) ? secret['scopes'] : String(secret['scopes'] ?? '').split(/\s+/);
    if (!scopes.includes('contacts.write') || !secret['access_token']) throw new Error('يلزم تصريح إنشاء جهات الاتصال في وافق');
  } else if (!secret['api_key']) throw new Error('صلاحية الاتصال غير مكتملة');
}
const evidenceKeys = ['id', 'student_number', 'rikaz_number', 'name', 'national_id', 'address', 'school', 'academic_year', 'stage', 'grade', 'section', 'birth_date', 'gender', 'guardian_name', 'guardian_national_id', 'guardian_email', 'guardian_relationship', 'guardians', 'phone'] as const;
export function contactExecutionEvidence(student: P2Row) {
  if (studentContactMissing(student).length || student['referenceConflict'] === true || !/^[12][0-9]{9}$/.test(String(student['national_id'])) || !/^[12][0-9]{9}$/.test(String(student['guardian_national_id']))) throw new Error('بيانات الطالب أو هويته أو بيانات ولي الأمر غير مكتملة؛ لا يُنشأ عميل');
  return requestHash(Object.fromEntries(evidenceKeys.map(key => [key, student[key] ?? ''])));
}
async function runRpc(name: string, args: P2Row) {
  const r = await supabaseAdmin.rpc(name as never, args as never);
  if (r.error) throw new Error('تعذر إجراء العميل؛ تحقق من البيانات والصلاحية أو محاولة سابقة غير محسومة. لا تعِد الإرسال');
  return p2Row(r.data);
}
function assertSameAuthority(current: P2Row, initial: P2Row, approval: { id?: string }, connection: string) {
  contactWriteAuthority(current, connection);
  if (current['revision'] !== initial['revision'] || current['wafeq_organization_id'] !== initial['wafeq_organization_id'] || approvedRead(current, connection, 'customers').id !== approval.id) throw new Error('تغير الاتصال أو التصريح؛ لا إرسال');
}
function fieldSnapshot(fields: P2Row[]) {
  return requestHash({ contacts: phase2ContactFieldMap(fields), academicYear: phase2AcademicYearField(fields)?.['id'] ?? null });
}
async function audit(actor: string, org: string, connection: string, action: string, after: P2Row) {
  const r = await supabaseAdmin.rpc('_wf_audit' as never, { _org: org, _connection: connection, _actor: actor, _action: action, _before: null, _after: after, _reason: null } as never);
  if (r.error) throw new Error('تعذر تسجيل تدقيق جهة الاتصال');
}

/** Reuse unique compatible definitions; create only an absent approved demo field and prove it by GET. */
async function ensurePhase2Fields(actor: string, org: string, connection: string, initial: P2Row, approval: { id?: string }) {
  let fields = await phase2Read(actor, org, connection, 'custom-fields', 'customers');
  const specs: readonly Phase2FieldSpec[] = [...PHASE2_CONTACT_FIELD_SPECS, PHASE2_ACADEMIC_YEAR_FIELD];
  for (const spec of specs) {
    if (phase2TextField(fields, spec)) continue;
    const related = fields.filter(field => (field['name_ar'] === spec.label || field['name'] === spec.label || field['name'] === spec.name) && Array.isArray(field['apply_to']) && field['apply_to'].includes(spec.applyTo));
    if (related.length) throw new Error(`تعريف الحقل «${spec.label}» مكرر أو غير متوافق؛ لا يُنشأ بديل`);
    const current = await phase2Access(actor, org, connection);
    assertSameAuthority(current, initial, approval, connection);
    const headers = authHeaders(current['auth_method'] === 'oauth' ? { kind: 'bearer', value: String(current['access_token']) } : { kind: 'apiKey', value: String(current['api_key']) }, String(current['wafeq_organization_id']));
    headers.set('Content-Type', 'application/json');
    const digest = requestHash([connection, current['revision'], current['wafeq_organization_id'], spec]);
    headers.set('X-Wafeq-Idempotency-Key', `${digest.slice(0, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}-${digest.slice(16, 20)}-${digest.slice(20, 32)}`);
    await audit(actor, org, connection, 'student.contact.field.requested', { key: spec.key, apply_to: spec.applyTo });
    const response = await fetch('https://api.wafeq.com/v1/custom-fields/', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000), headers,
      body: JSON.stringify({ name: spec.name, name_ar: spec.label, apply_to: [spec.applyTo], config: { field_type: 'TEXT' }, is_active: true, is_required: false, is_line_item_field: false }),
    });
    if (!response.ok) {
      await audit(actor, org, connection, response.status >= 400 && response.status < 500 ? 'student.contact.field.rejected' : 'student.contact.field.unknown', { key: spec.key, apply_to: spec.applyTo, http_status: response.status });
      await response.body?.cancel();
      throw new Error(`تعذر تجهيز الحقل «${spec.label}» برمز HTTP ${response.status}؛ لم تُرسل جهة الاتصال`);
    }
    await response.body?.cancel();
    fields = await phase2Read(actor, org, connection, 'custom-fields', 'customers');
    const created = phase2TextField(fields, spec);
    if (!created) throw new Error(`لم تثبت القراءة اللاحقة تعريف الحقل «${spec.label}»`);
    await audit(actor, org, connection, 'student.contact.field.verified', { key: spec.key, field_id: created['id'], apply_to: spec.applyTo });
  }
  return fields;
}

export async function executePhase2Contact(actor: string, org: string, connection: string, studentId: string, confirmed: boolean) {
  if (confirmed !== true) throw new Error('يلزم تأكيد إنشاء العميل');
  const initial = await phase2Access(actor, org, connection); // owner, not delegated reference authority
  contactWriteAuthority(initial, connection);
  const approval = approvedRead(initial, connection, 'customers');
  const roster = await phase2Students(actor, org, connection, 0, '', studentId), student = roster.students[0];
  if (!student) throw new Error('الطالب خارج النطاق');
  const evidence = contactExecutionEvidence(student);
  // Refuse another academic record carrying the same national identity in this group.
  const peers = await phase2Students(actor, org, connection, 0, String(student.national_id));
  if (peers.total !== 1 || peers.students[0]?.id !== studentId) throw new Error('هوية الطالب مشتركة بين سجلات؛ يلزم حسم التعارض دون دمج');
  const fields = await ensurePhase2Fields(actor, org, connection, initial, approval), field = studentNumberField(fields);
  if (!field || !phase2ContactFieldsReady(fields) || !phase2AcademicYearField(fields)) throw new Error('لم تكتمل تعريفات حقول جهة الاتصال والعام الدراسي');
  const contacts = await phase2Read(actor, org, connection, 'contacts', 'customers');
  const plan = studentContactPlan(student, contacts, true, field, student.previous ?? undefined, fields);
  if (plan.action === 'blocked') throw new Error(plan.match.reason);
  const finish = async (run: string, state: string, contact: string | null) => runRpc('_wf_p2_contact_finish', { _actor: actor, _run: run, _state: state, _contact: contact });
  // Recovery is GET-only and does not require repeating any write.
  if (plan.action === 'reuse') {
    const result = await phase2Lookup(actor, org, connection, studentId, true);
    const prior = await supabaseAdmin.from('wf_phase2_contact_runs').select('id').eq('connection_id', connection).eq('student_id', studentId).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (prior.error) throw new Error('تعذر قراءة المحاولة السابقة');
    if (prior.data) await finish(prior.data.id, 'succeeded', plan.contactId);
    return { ...result, reason: 'حُفظ الربط بعد قراءة الهوية والمراجع والبيانات الدراسية من وافق؛ لم يُرسل طلب إنشاء جديد' };
  }
  const patch = plan.action === 'repair' || plan.action === 'update';
  const payload = validateContract('contact', plan.payload!, patch ? 'PATCH' : 'POST');
  const hash = requestHash({ evidence, action: plan.action, contact: patch ? plan.contactId : null, payload, fields: fieldSnapshot(fields) });
  const claim = await runRpc('_wf_p2_contact_claim', { _actor: actor, _org: org, _connection: connection, _student: studentId, _revision: initial['revision'], _organization: initial['wafeq_organization_id'], _hash: hash });
  if (claim['dispatch'] !== true) throw new Error('توجد محاولة سابقة؛ استرجاع النتيجة بالقراءة فقط، ولا يُعاد إرسال إنشاء العميل');
  const run = String(claim['id']);
  let rejected = false;
  try {
    const current = await phase2Access(actor, org, connection);
    assertSameAuthority(current, initial, approval, connection);
    const freshStudent = (await phase2Students(actor, org, connection, 0, '', studentId)).students[0];
    if (!freshStudent || contactExecutionEvidence(freshStudent) !== evidence) throw new Error('تغيرت بيانات الطالب؛ لا إرسال');
    const freshFields = await phase2Read(actor, org, connection, 'custom-fields', 'customers');
    if (fieldSnapshot(freshFields) !== fieldSnapshot(fields)) throw new Error('تغير تعريف حقول الطالب');
    const freshField = studentNumberField(freshFields);
    if (!freshField) throw new Error('تغير تعريف حقل رقم الطالب');
    const freshContacts = await phase2Read(actor, org, connection, 'contacts', 'customers');
    const freshPlan = studentContactPlan(freshStudent, freshContacts, true, freshField, freshStudent.previous ?? undefined, freshFields);
    if (freshPlan.action !== plan.action || requestHash(freshPlan.payload) !== requestHash(plan.payload)) throw new Error('تغيرت المطابقة؛ لا إرسال');
    // The final credential read follows the duplicate scan, never before it.
    const transport = await phase2Access(actor, org, connection);
    assertSameAuthority(transport, initial, approval, connection);
    const id = patch ? plan.contactId : '';
    if (id && !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('معرّف عميل غير صالح');
    const headers = authHeaders(transport['auth_method'] === 'oauth' ? { kind: 'bearer', value: String(transport['access_token']) } : { kind: 'apiKey', value: String(transport['api_key']) }, String(transport['wafeq_organization_id']));
    headers.set('Content-Type', 'application/json'); headers.set('X-Wafeq-Idempotency-Key', run);
    const response = await fetch(`https://api.wafeq.com/v1/contacts/${id ? `${id}/` : ''}`, { method: patch ? 'PATCH' : 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000), headers, body: JSON.stringify(payload) });
    // Do not log response prose or interpret a failed/unknown response as safe to resend.
    if (!response.ok) { rejected = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429; await response.body?.cancel(); await finish(run, rejected ? 'rejected' : 'unknown', null); throw new Error('لم يؤكد وافق حفظ العميل؛ لن يُعاد الإرسال تلقائيًا'); }
    await response.body?.cancel();
    const result = await phase2Lookup(actor, org, connection, studentId, true);
    if (!result.contactId || result.contactId !== (patch ? plan.contactId : result.contactId)) throw new Error('لم تثبت القراءة اللاحقة هوية العميل والمراجع والبيانات الدراسية');
    await finish(run, 'succeeded', result.contactId);
    return { ...result, reason: patch ? 'حُدثت جهة الاتصال نفسها وحُفظ الربط بعد التحقق الفعلي من جميع الحقول' : 'أُنشئ العميل وحُفظ الربط بعد التحقق الفعلي من جميع الحقول' };
  } catch (error) {
    // Never recycle a claim after a timeout, connection loss, stale fence or failed readback.
    if (!rejected) await finish(run, 'unknown', null).catch(() => undefined);
    throw error;
  }
}

/** Narrow readback assertion used by tests and non-writing recovery checks. */
export function phase2ContactReadbackProven(student: P2Row, contact: P2Row, fields: P2Row[]) {
  const field = studentNumberField(fields);
  return !!field && contactPayloadMatches(contact, studentContactPayload(student, field, fields, contact));
}
