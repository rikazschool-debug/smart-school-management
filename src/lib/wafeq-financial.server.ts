import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { dispatchFinancial, type DispatchRequest } from './wafeq/worker';
import { createIsolatedProvider } from './wafeq/isolated-provider';
import { buildSourcePreview, FINANCIAL_CONTRACTS, type DocumentKind, type JsonRow } from './wafeq/financial';
async function rpc(fn:string,args:JsonRow):Promise<any>{const r=await supabaseAdmin.rpc(fn as never,args as never);if(r.error)throw new Error('تعذر تنفيذ عملية وافق المصرح بها');return r.data;}
export async function stageFinancialPreview(actor:string,org:string,connection:string,projection:JsonRow) {
 const preview=buildSourcePreview(projection['source'] as JsonRow,projection['mapping_snapshot'] as JsonRow);
 const id=await rpc('_wf_stage_preview',{_actor:actor,_org:org,_connection:connection,_type:preview.source['source_type'],_id:preview.source['id'],_source_hash:projection['source_hash'],_operation:preview.operation,_request:{...preview.payload,_simulation_blockers:preview.blockers,_document_kind:preview.kind},_mapping:preview.mappingSnapshot});
 return {id,blockers:preview.blockers,simulationOnly:true,realPostingEnabled:false};
}
/** No fetch parameter and no live transport: synthetic outcome cannot become Wafeq confirmation. */
export async function simulateFinancialOperation(actor:string,org:string,connection:string,id:string) {
 const claim=await rpc('_wf_sim_claim',{_actor:actor,_org:org,_connection:connection,_id:id});
 const raw=claim.request as JsonRow;
 const blockers=Array.isArray(raw['_simulation_blockers'])?raw['_simulation_blockers'].map(String):['unverified_contract'];
 const source=claim.source as JsonRow;
 const operation=String(claim.operation??'');
 const kind=String(raw['_document_kind']??operation.split('.')[0]) as DocumentKind;
 if (!(kind in FINANCIAL_CONTRACTS)) blockers.push('unsupported_document_kind');
 const payload=Object.fromEntries(Object.entries(raw).filter(([key])=>!key.startsWith('_')));
 const request:DispatchRequest={kind,method:operation.endsWith('.update')?'PATCH':'POST',payload,idempotencyKey:String(claim.idempotency_key??''),organization:String(claim.organization_id??''),...(raw['_original_document_id']?{documentId:String(raw['_original_document_id'])}:{})};
 const result=kind in FINANCIAL_CONTRACTS?await dispatchFinancial(createIsolatedProvider(),request,blockers,Number(claim.attempts??1)):{outcome:'needs_review' as const,retrySeconds:0,result:{synthetic:true,code:'unsupported_contract',noExternalRequest:true}};
 await rpc('_wf_sim_finish',{_actor:actor,_org:org,_connection:connection,_id:id,_fence:claim.fence,_outcome:result.outcome,_result:{...result.result,school_id:source['school_id']},_retry_seconds:result.retrySeconds});
 return {simulationOnly:true,outcome:result.outcome,realPostingEnabled:false};
}
