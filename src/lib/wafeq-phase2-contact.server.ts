/** Owner-confirmed contact-only execution; financial transport is never available here. */
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { phase2Access, phase2Read, phase2Students, phase2Lookup } from './wafeq-phase2.server';
import { studentContactPlan, studentNumberField, studentContactMissing, p2Row, type P2Row } from './wafeq-phase2';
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
export function contactExecutionEvidence(student: P2Row) {
  if (studentContactMissing(student).length || student['referenceConflict'] === true || !/^[12][0-9]{9}$/.test(String(student['national_id'])) || !/^[12][0-9]{9}$/.test(String(student['guardian_national_id']))) throw new Error('بيانات الطالب أو هويته أو بيانات ولي الأمر غير مكتملة؛ لا يُنشأ عميل');
  return requestHash({ id:student['id'], number:student['student_number'], name:student['name'], identity:student['national_id'], address:student['address'], guardians:student['guardians'], phone:student['phone'] });
}
async function runRpc(name: string, args: P2Row) {
  const r = await supabaseAdmin.rpc(name as never,args as never);
  if(r.error) throw new Error('تعذر إجراء العميل؛ تحقق من البيانات والصلاحية أو محاولة سابقة غير محسومة. لا تعِد الإرسال');
  return p2Row(r.data);
}
export async function executePhase2Contact(actor: string, org: string, connection: string, studentId: string, confirmed: boolean) {
  if(confirmed !== true) throw new Error('يلزم تأكيد إنشاء العميل');
  const initial = await phase2Access(actor,org,connection); // owner, not delegated reference authority
  contactWriteAuthority(initial,connection);
  const approval = approvedRead(initial,connection,'customers');
  const roster = await phase2Students(actor,org,connection,0,'',studentId), student = roster.students[0];
  if(!student) throw new Error('الطالب خارج النطاق');
  const evidence = contactExecutionEvidence(student);
  // Refuse another academic record carrying the same national identity in this group.
  const peers = await phase2Students(actor,org,connection,0,String(student.national_id));
  if(peers.total !== 1 || peers.students[0]?.id !== studentId) throw new Error('هوية الطالب مشتركة بين سجلات؛ يلزم حسم التعارض دون دمج');
  const fields = await phase2Read(actor,org,connection,'custom-fields','customers'), field = studentNumberField(fields);
  const contacts = await phase2Read(actor,org,connection,'contacts','customers');
  const plan = studentContactPlan(student,contacts,true,field,student.previous ?? undefined);
  if(plan.action === 'blocked' || !field) throw new Error(plan.match.reason);
  const finish = async (run: string, state: string, contact: string | null) => runRpc('_wf_p2_contact_finish',{_actor:actor,_run:run,_state:state,_contact:contact});
  // Recovery is GET-only and does not require repeating any write.
  if(plan.action === 'reuse') {
    const result = await phase2Lookup(actor,org,connection,studentId,true);
    const prior = await supabaseAdmin.from('wf_phase2_contact_runs').select('id').eq('connection_id',connection).eq('student_id',studentId).maybeSingle();
    if(prior.error) throw new Error('تعذر قراءة المحاولة السابقة');
    if(prior.data) await finish(prior.data.id,'succeeded',plan.contactId);
    return {...result,reason:'حُفظ الربط بعد قراءة الهوية والمرجعين من وافق؛ لم يُرسل طلب إنشاء جديد'};
  }
  const payload = validateContract('contact',plan.payload!,plan.action === 'repair' ? 'PATCH' : 'POST');
  const hash = requestHash({evidence,action:plan.action,contact:plan.action === 'repair' ? plan.contactId : null,payload,field:field['id']});
  const claim = await runRpc('_wf_p2_contact_claim',{_actor:actor,_org:org,_connection:connection,_student:studentId,_revision:initial['revision'],_organization:initial['wafeq_organization_id'],_hash:hash});
  if(claim['dispatch'] !== true) throw new Error('توجد محاولة سابقة؛ استرجاع النتيجة بالقراءة فقط، ولا يُعاد إرسال إنشاء العميل');
  const run = String(claim['id']);
  let rejected = false;
  try {
    const current = await phase2Access(actor,org,connection);
    contactWriteAuthority(current,connection);
    if(current['revision'] !== initial['revision'] || current['wafeq_organization_id'] !== initial['wafeq_organization_id'] || approvedRead(current,connection,'customers').id !== approval.id) throw new Error('تغير الاتصال أو التصريح؛ لا إرسال');
    const freshStudent = (await phase2Students(actor,org,connection,0,'',studentId)).students[0];
    if(!freshStudent || contactExecutionEvidence(freshStudent) !== evidence) throw new Error('تغيرت بيانات الطالب؛ لا إرسال');
    const freshFields = await phase2Read(actor,org,connection,'custom-fields','customers');
    if(requestHash(studentNumberField(freshFields)) !== requestHash(field)) throw new Error('تغير تعريف حقل رقم الطالب');
    const freshContacts = await phase2Read(actor,org,connection,'contacts','customers');
    const freshPlan = studentContactPlan(freshStudent,freshContacts,true,field,freshStudent.previous ?? undefined);
    if(freshPlan.action !== plan.action || requestHash(freshPlan.payload) !== requestHash(plan.payload)) throw new Error('تغيرت المطابقة؛ لا إرسال');
    // The final credential read follows the duplicate scan, never before it.
    const transport = await phase2Access(actor,org,connection);
    contactWriteAuthority(transport,connection);
    if(transport['revision'] !== initial['revision'] || transport['wafeq_organization_id'] !== initial['wafeq_organization_id'] || approvedRead(transport,connection,'customers').id !== approval.id) throw new Error('تغير تصريح الاتصال');
    const id = plan.action === 'repair' ? plan.contactId : '';
    if(id && !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('معرّف عميل غير صالح');
    const headers = authHeaders(transport['auth_method'] === 'oauth' ? {kind:'bearer',value:String(transport['access_token'])} : {kind:'apiKey',value:String(transport['api_key'])},String(transport['wafeq_organization_id']));
    headers.set('Content-Type','application/json'); headers.set('X-Wafeq-Idempotency-Key',run);
    const response = await fetch(`https://api.wafeq.com/v1/contacts/${id ? `${id}/` : ''}`, { method:plan.action === 'repair' ? 'PATCH' : 'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers,body:JSON.stringify(payload) });
    // Do not log response prose or interpret a failed/unknown response as safe to resend.
    if(!response.ok) { rejected = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429; await finish(run,rejected ? 'rejected' : 'unknown',null); throw new Error('لم يؤكد وافق إنشاء العميل؛ لن يُعاد الإرسال تلقائيًا'); }
    await response.body?.cancel();
    const result = await phase2Lookup(actor,org,connection,studentId,true);
    if(!result.contactId) throw new Error('لم تثبت القراءة اللاحقة هوية العميل والمرجعين');
    await finish(run,'succeeded',result.contactId);
    return {...result,reason:'أُنشئ أو استُكمل العميل وحُفظ الربط بعد التحقق الفعلي من الهوية والمرجعين'};
  } catch(error) {
    // Never recycle a claim after a timeout, connection loss, stale fence or failed readback.
    if(!rejected) await finish(run,'unknown',null).catch(()=>undefined);
    throw error;
  }
}