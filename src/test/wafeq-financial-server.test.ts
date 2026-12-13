import{beforeEach,describe,it,expect,vi}from'vitest';
const rpc=vi.hoisted(()=>vi.fn());
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc}}));
import{simulateFinancialOperation}from'../lib/wafeq-financial.server';
const claim=()=>({fence:1,operation:'contact.create',idempotency_key:crypto.randomUUID(),organization_id:'synthetic:connection',attempts:1,request:{name:'Synthetic contact',external_id:'fact',_document_kind:'contact',_simulation_blockers:[]},source:{school_id:'school'}});
beforeEach(()=>{rpc.mockReset();rpc.mockImplementation((fn)=>Promise.resolve({data:fn==='_wf_sim_claim'?claim():null,error:null}));});
describe('fenced server worker dispatch',()=>{
 it('dispatches the contract and completes through the saved fence',async()=>{
  expect(await simulateFinancialOperation('actor','org','connection','operation')).toEqual({simulationOnly:true,outcome:'succeeded',realPostingEnabled:false});
  expect(rpc).toHaveBeenCalledWith('_wf_sim_finish',expect.objectContaining({_fence:1,_outcome:'succeeded',_result:expect.objectContaining({synthetic:true,providerAcceptance:false,noExternalRequest:true})}));
 });
 it('missing policy completes as needs review, not official success',async()=>{rpc.mockImplementation(fn=>Promise.resolve({data:fn==='_wf_sim_claim'?{...claim(),request:{...claim().request,_simulation_blockers:['D02']}}:null,error:null}));expect((await simulateFinancialOperation('actor','org','connection','operation')).outcome).toBe('needs_review');});
 it('failed claim never reaches completion or transport',async()=>{rpc.mockResolvedValue({data:null,error:{message:'denied'}});await expect(simulateFinancialOperation('actor','org','connection','operation')).rejects.toThrow();expect(rpc).toHaveBeenCalledTimes(1);});
 it('stale completion remains failed',async()=>{rpc.mockImplementation(fn=>Promise.resolve(fn==='_wf_sim_finish'?{data:null,error:{message:'expired'}}:{data:claim(),error:null}));await expect(simulateFinancialOperation('actor','org','connection','operation')).rejects.toThrow();});
});