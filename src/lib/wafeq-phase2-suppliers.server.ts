/** Independent supplier registry/read/link. No procurement document or Wafeq write transport. */
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { phase2Access, phase2Read } from './wafeq-phase2.server';
import { p2Rows, p2Row, supplierMatch, type P2Row } from './wafeq-phase2';
import { savePhase2Simulation } from './wafeq-phase2-execution.server';
import { createIsolatedProvider } from './wafeq/isolated-provider';
import { dispatchFinancial, recoverFinancial } from './wafeq/worker';
import { validateContract } from './wafeq/financial';
export async function phase2RegisteredSuppliers(actor: string, org: string, connection: string) {
  await phase2Access(actor, org, connection);
  const [suppliers,links] = await Promise.all([supabaseAdmin.from('pc_suppliers').select('id,name,code,active').eq('org_id',org).eq('active',true).order('code').limit(500),supabaseAdmin.from('wf_phase2_supplier_links').select('supplier_id,contact_id,organization,connection_revision,verified_at').eq('org_id',org).eq('connection_id',connection)]);
  if(suppliers.error || links.error || suppliers.data.length===500)throw new Error('تعذر اكتمال قراءة سجل الموردين');
  return { suppliers: suppliers.data, links: links.data, noProviderWrites: true };
}
export async function phase2SupplierLookup(actor: string, org: string, connection: string, supplierId: string, action: 'preview' | 'link' | 'simulate') {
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
  if(match.state!=='missing')throw new Error(match.reason);
  const payload=validateContract('contact',{name:supplier.name,is_supplier:true,external_id:`rikaz:supplier:${supplierId}`});
  const provider=createIsolatedProvider(),request={kind:'contact' as const,method:'POST' as const,payload,organization:'isolated-phase2',idempotencyKey:supplierId};
  const first=await dispatchFinancial(provider,request),recovery=await recoverFinancial(provider,request);
  if(first.outcome!=='succeeded'||recovery.outcome!=='succeeded')throw new Error('تعذر إثبات محاكاة المورد');
  return savePhase2Simulation(actor,org,connection,null,supplierId,'supplier.create',payload,{outcome:first.outcome,documentId:first.result['documentId'],recovered:true,noTrustedLinkSaved:true},undefined,secret);
}
