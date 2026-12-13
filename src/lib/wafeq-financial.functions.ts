import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
const scope=z.object({orgId:z.string().uuid(),connectionId:z.string().uuid()});
const source=scope.extend({sourceType:z.enum(['sf_obligations','sf_collections','pc_expenses','sf_carries','sf_credit_moves','students','guardians','pc_requests','pc_disb','pc_custodies','pc_refunds']),sourceId:z.string().uuid()});
export const prepareWafeqPreview=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(source).handler(async({data,context})=>{
 const r=await context.supabase.rpc('wf_checked_call' as never,{_org:data.orgId,_connection:data.connectionId,_call:'wf_preview_source',_args:{_type:data.sourceType,_id:data.sourceId}} as never);
 const checked=r.data as unknown as {ok:boolean;data:Record<string,unknown>};
 if(r.error||!checked?.ok)throw new Error('المصدر خارج الصلاحية أو غير متاح');
 const {stageFinancialPreview}=await import('./wafeq-financial.server');
 return stageFinancialPreview(context.userId,data.orgId,data.connectionId,checked.data);
});
export const simulateWafeqOperation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(scope.extend({operationId:z.string().uuid()})).handler(async({data,context})=>{
 // Run only against the explicitly authorized test backend, never a later production binding.
 if(process.env['SUPABASE_URL']!=='https://czoaudsfbinpkwqsmhrd.supabase.co')throw new Error('المحاكاة متاحة في بيئة الاختبار فقط');
 const {simulateFinancialOperation}=await import('./wafeq-financial.server');
 return simulateFinancialOperation(context.userId,data.orgId,data.connectionId,data.operationId);
});
