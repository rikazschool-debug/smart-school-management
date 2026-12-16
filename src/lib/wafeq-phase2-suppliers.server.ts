/** Independent supplier registry/read/link. No procurement document or Wafeq write transport. */
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { phase2Access, phase2Read } from './wafeq-phase2.server';
import { p2Rows, p2Row, supplierMatch, type P2Row } from './wafeq-phase2';
import { savePhase2Simulation } from './wafeq-phase2-execution.server';
import { createIsolatedProvider } from './wafeq/isolated-provider';
import { dispatchFinancial, recoverFinancial } from './wafeq/worker';
import { validateContract, requestHash } from './wafeq/financial';
import { contactWriteAuthority } from './wafeq-phase2-contact.server';
import { authHeaders } from './wafeq';
export async function phase2RegisteredSuppliers(actor: string, org: string, connection: string) {
  await phase2Access(actor, org, connection);
  const [suppliers,links] = await Promise.all([supabaseAdmin.from('pc_suppliers').select('id,name,code,active').eq('org_id',org).eq('active',true).order('code').limit(500),supabaseAdmin.from('wf_phase2_supplier_links').select('supplier_id,contact_id,organization,connection_revision,verified_at').eq('org_id',org).eq('connection_id',connection)]);
  if(suppliers.error || links.error || suppliers.data.length===500)throw new Error('تعذر اكتمال قراءة سجل الموردين');
  return { suppliers: suppliers.data, links: links.data, noProviderWrites: true };
}
export async function phase2SupplierLookup(actor: string, org: string, connection: string, supplierId: string, action: 'preview' | 'link' | 'simulate' | 'create'): Promise<P2Row> {
  const secret = await phase2Access(actor, org, connection);
  const registry = await phase2RegisteredSuppliers(actor,org,connection), supplier = registry.suppliers.find(s=>s.id===supplierId);
  if(!supplier)throw new Error('المورد خارج السجل المصرح به');
  const links=p2Rows(registry.links).filter(l=>l['supplier_id']===supplierId && l['organization']===secret['wafeq_organization_id']);
  const prior=links[0]?.['contact_id'];
  const contacts = await phase2Read(actor,org,connection,'contacts','suppliers',{external_id:`rikaz:supplier:${supplierId}`});
  const match=supplierMatch(supplier,contacts,typeof prior==='string'?prior:undefined);
  if(action==='preview')return {...match,noProviderWrites:true};
  if(action==='link'){
    if(!match.contactId || !['ready','linked'].includes(match.state))throw new Error(match.reason);
    const proof=(await phase2Read(actor,org,connection,'contacts','suppliers',{},match.contactId))[0];
    if(!proof || !['ready','linked'].includes(supplierMatch(supplier,[proof],typeof prior==='string'?prior:undefined).state))throw new Error('تغيرت بيانات المورد أثناء التحقق');
    const fresh=await phase2Access(actor,org,connection);
    if(fresh['wafeq_organization_id']!==secret['wafeq_organization_id']||fresh['revision']!==secret['revision'])throw new Error('تغير الاتصال أثناء التحقق من المورد');
    const r=await supabaseAdmin.rpc('_wf_p2_supplier_link',{_actor:actor,_org:org,_connection:connection,_supplier:supplierId,_organization:String(fresh['wafeq_organization_id']),_revision:Number(fresh['revision']),_contact:match.contactId,_proof:proof as never});
    if(r.error)throw new Error('تعذر حفظ ربط المورد؛ تحقق من التفرد والمنشأة وصلاحية المدير');
    const persisted=await supabaseAdmin.from('wf_phase2_supplier_links').select('supplier_id,contact_id,organization,connection_revision,verified_at').eq('id',String(r.data)).eq('org_id',org).eq('connection_id',connection).single();
    const current=await phase2Access(actor,org,connection);
    if(persisted.error||!persisted.data?.verified_at||persisted.data.supplier_id!==supplierId||persisted.data.contact_id!==match.contactId||persisted.data.organization!==fresh['wafeq_organization_id']||persisted.data.connection_revision!==fresh['revision']||current['revision']!==fresh['revision']||current['wafeq_organization_id']!==fresh['wafeq_organization_id'])throw new Error('لم تتأكد إعادة قراءة ربط المورد بنفس المرجع والاتصال؛ أعد القراءة دون إنشاء مورد آخر');
    return {...match,id:r.data,saved:true,persistenceVerified:true,noProviderWrites:true};
  }
  if(action==='create')return executePhase2Supplier(actor,org,connection,supplierId);
  if(match.state!=='missing')throw new Error(match.reason);
  const payload=validateContract('contact',{name:supplier.name,is_supplier:true,external_id:`rikaz:supplier:${supplierId}`});
  const provider=createIsolatedProvider(),request={kind:'contact' as const,method:'POST' as const,payload,organization:'isolated-phase2',idempotencyKey:supplierId};
  const first=await dispatchFinancial(provider,request),recovery=await recoverFinancial(provider,request);
  if(first.outcome!=='succeeded'||recovery.outcome!=='succeeded')throw new Error('تعذر إثبات محاكاة المورد');
  return savePhase2Simulation(actor,org,connection,null,supplierId,'supplier.create',payload,{outcome:first.outcome,documentId:first.result['documentId'],recovered:true,noTrustedLinkSaved:true},undefined,secret);
}

async function supplierRpc(name: string, args: P2Row) {
  const r = await supabaseAdmin.rpc(name as never,args as never);
  if(r.error)throw new Error('تعذر إجراء المورد؛ توجد محاولة سابقة أو تغيرت الصلاحية. استرجع النتيجة بالقراءة أولًا');
  return p2Row(r.data);
}
/** Real supplier creation is independent from students and restricted to an exact active registry record. */
export async function executePhase2Supplier(actor: string, org: string, connection: string, supplierId: string): Promise<P2Row> {
  const initial=await phase2Access(actor,org,connection);contactWriteAuthority(initial,connection);
  const registry=await phase2RegisteredSuppliers(actor,org,connection),supplier=registry.suppliers.find(s=>s.id===supplierId);
  if(!supplier)throw new Error('المورد خارج السجل المسجل والمفعّل');
  let contacts=await phase2Read(actor,org,connection,'contacts','suppliers',{external_id:`rikaz:supplier:${supplierId}`});
  const plan=supplierMatch(supplier,contacts);
  if(plan.contactId&&['ready','linked'].includes(plan.state))return phase2SupplierLookup(actor,org,connection,supplierId,'link');
  if(plan.state!=='missing')throw new Error(plan.reason);
  const payload=validateContract('contact',{name:supplier.name,is_supplier:true,external_id:`rikaz:supplier:${supplierId}`});
  const hash=requestHash({supplierId,payload});
  const claim=await supplierRpc('_wf_p2_supplier_claim',{_actor:actor,_org:org,_connection:connection,_supplier:supplierId,_revision:initial['revision'],_organization:initial['wafeq_organization_id'],_hash:hash});
  if(claim['dispatch']!==true)throw new Error('توجد محاولة مورد سابقة؛ استرجاع النتيجة بالقراءة فقط، ولا يُعاد الإرسال');
  const run=String(claim['id']);let rejected=false;
  try{
    const current=await phase2Access(actor,org,connection);contactWriteAuthority(current,connection);
    if(current['revision']!==initial['revision']||current['wafeq_organization_id']!==initial['wafeq_organization_id'])throw new Error('تغير الاتصال؛ لا إرسال');
    const freshRegistry=await phase2RegisteredSuppliers(actor,org,connection),fresh=freshRegistry.suppliers.find(s=>s.id===supplierId);
    if(!fresh||requestHash(fresh)!==requestHash(supplier))throw new Error('تغير سجل المورد؛ لا إرسال');
    contacts=await phase2Read(actor,org,connection,'contacts','suppliers',{external_id:`rikaz:supplier:${supplierId}`});
    if(supplierMatch(fresh,contacts).state!=='missing')throw new Error('ظهرت مطابقة أثناء التنفيذ؛ لا إنشاء');
    const transport=await phase2Access(actor,org,connection);contactWriteAuthority(transport,connection);
    const headers=authHeaders(transport['auth_method']==='oauth'?{kind:'bearer',value:String(transport['access_token'])}:{kind:'apiKey',value:String(transport['api_key'])},String(transport['wafeq_organization_id']));
    headers.set('Content-Type','application/json');headers.set('X-Wafeq-Idempotency-Key',run);
    const response=await fetch('https://api.wafeq.com/v1/contacts/',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers,body:JSON.stringify(payload)});
    if(!response.ok){rejected=response.status>=400&&response.status<500&&response.status!==408&&response.status!==429;await supplierRpc('_wf_p2_supplier_finish',{_actor:actor,_run:run,_state:rejected?'rejected':'unknown',_contact:null});throw new Error('لم يؤكد وافق إنشاء المورد؛ لن يُعاد الإرسال تلقائيًا');}
    await response.body?.cancel();
    const linked=await phase2SupplierLookup(actor,org,connection,supplierId,'link');
    if(!linked['persistenceVerified']||!linked['contactId'])throw new Error('لم يثبت حفظ ربط المورد وإعادة قراءته');
    await supplierRpc('_wf_p2_supplier_finish',{_actor:actor,_run:run,_state:'succeeded',_contact:linked['contactId']});
    return{...linked,created:true,noFinancialDocuments:true};
  }catch(error){if(!rejected)await supplierRpc('_wf_p2_supplier_finish',{_actor:actor,_run:run,_state:'unknown',_contact:null}).catch(()=>undefined);throw error;}
}
