import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { buildSourcePreview, type JsonRow } from './wafeq/financial';
async function rpc(fn:string,args:JsonRow):Promise<any>{const r=await supabaseAdmin.rpc(fn as never,args as never);if(r.error)throw new Error('تعذر تنفيذ عملية وافق المصرح بها');return r.data;}
export async function stageFinancialPreview(actor:string,org:string,connection:string,projection:JsonRow) {
 const preview=buildSourcePreview(projection['source'] as JsonRow,projection['mapping_snapshot'] as JsonRow);
 const id=await rpc('_wf_stage_preview',{_actor:actor,_org:org,_connection:connection,_type:preview.source['source_type'],_id:preview.source['id'],_source_hash:projection['source_hash'],_operation:preview.operation,_request:{...preview.payload,_simulation_blockers:preview.blockers},_mapping:preview.mappingSnapshot});
 return {id,blockers:preview.blockers,simulationOnly:true,realPostingEnabled:false};
}
/** No fetch parameter and no live transport: synthetic outcome cannot become Wafeq confirmation. */
export async function simulateFinancialOperation(actor:string,org:string,connection:string,id:string) {
 const claim=await rpc('_wf_sim_claim',{_actor:actor,_org:org,_connection:connection,_id:id});
 const blockers=(claim.request as JsonRow)['_simulation_blockers'];
 const outcome=Array.isArray(blockers)&&blockers.length===0?'succeeded':'needs_review';
 await rpc('_wf_sim_finish',{_actor:actor,_org:org,_connection:connection,_id:id,_fence:claim.fence,_outcome:outcome,_result:{synthetic:true,blockers:blockers??[],noExternalRequest:true},_retry_seconds:0});
 return {simulationOnly:true,outcome,realPostingEnabled:false};
}
