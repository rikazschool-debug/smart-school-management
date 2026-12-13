import { beforeEach, describe, expect, it, vi } from 'vitest';
const {rpc,from} = vi.hoisted(() => ({rpc:vi.fn(),from:vi.fn()}));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc, from } }));
import { syncAccountingEvents } from '../lib/wafeq-status.server';
const connection='22222222-2222-4222-8222-222222222222';
const approval={id:'approval',connection,revision:1,organization:'demo',resources:['customers'],expiresAt:'2099-01-01T00:00:00Z',origin:'https://rikaz.test'};
const secret={org_id:'org',environment:'demo',status:'connected',revision:1,wafeq_organization_id:'demo',read_approval:approval,auth_method:'api_key',api_key:'synthetic'};
function query(data:unknown){const q:any={select:()=>q,eq:()=>q,in:()=>q,order:()=>q,limit:async()=>({data,error:null})};return q;}
beforeEach(()=>{vi.stubEnv('SUPABASE_URL','https://czoaudsfbinpkwqsmhrd.supabase.co');rpc.mockReset();from.mockReset();rpc.mockImplementation(fn=>Promise.resolve({data:fn==='_wf_secret'?secret:null,error:null}));from.mockImplementation(table=>query(table==='wf_webhook_events'?[{event_id:'event',event_type:'contact.updated',organization_id:'demo',payload:{payload:{id:'doc',name:'old-event'}}}]:[{request_payload:{name:'current',external_id:'fact'},operation:'contact.create'}]));});
describe('current external event state reader',()=>{
 it('uses current retrieved state rather than old signed event contents',async()=>{
  const network=vi.fn(async(_input: RequestInfo | URL)=>new Response('{"id":"doc","name":"current","external_id":"fact"}'));
  expect(await syncAccountingEvents('actor','org',connection,network)).toEqual({processed:1,needsReview:0,noBalanceChanges:true});
  expect(String(network.mock.calls[0]?.[0])).toContain('/contacts/doc/');
  expect(rpc).toHaveBeenCalledWith('_wf_event_read_finish',expect.objectContaining({_matched:true,_approval_id:'approval'}));
 });
 it('unlinked events stay review-only even after successful read',async()=>{
  from.mockImplementation(table=>query(table==='wf_webhook_events'?[{event_id:'event',event_type:'contact.updated',organization_id:'demo',payload:{payload:{id:'doc'}}}]:[]));
  expect((await syncAccountingEvents('actor','org',connection,vi.fn(async()=>new Response('{"id":"doc"}')))).needsReview).toBe(1);
 });
 it('wrong event organization never makes an external read',async()=>{
  from.mockImplementation(()=>query([{event_id:'event',event_type:'contact.updated',organization_id:'other',payload:{payload:{id:'doc'}}}]));const network=vi.fn();
  await expect(syncAccountingEvents('actor','org',connection,network)).rejects.toThrow('event_organization_changed');expect(network).not.toHaveBeenCalled();
 });
});