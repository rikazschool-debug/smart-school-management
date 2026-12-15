// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn(),access:vi.fn(),read:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:mocks.rpc,from:mocks.from}}));
vi.mock('@/lib/wafeq-phase2.server',()=>({phase2Access:mocks.access,phase2Read:mocks.read}));
import { serviceSave } from '@/lib/wafeq-phase2-services.server';
import { WAFEQ_PHASE2_ITEMS, WAFEQ_PHASE2_ORGANIZATION } from '@/lib/wafeq-phase2-map';
import { WAFEQ_PHASE2_BRANCHES } from '@/lib/wafeq-phase2-services';
const item=WAFEQ_PHASE2_ITEMS[0]!;
const input={school_id:'school',year_id:'year',stage_id:null,grade_id:null,source_transport_type:'outbound',sku:item.sku,approved:true};
let row:Record<string,unknown>,saved=false;
beforeEach(()=>{vi.clearAllMocks();saved=false;row={id:'link',connection_id:'connection',...input};mocks.access.mockResolvedValue({revision:1,wafeq_organization_id:WAFEQ_PHASE2_ORGANIZATION});mocks.read.mockResolvedValue([{id:item.wafeq_item_id,sku:item.sku,is_active:true}]);mocks.rpc.mockImplementation(async()=>{saved=true;return {data:'link',error:null}});mocks.from.mockImplementation(table=>{const q={select:()=>q,eq:()=>q,single:async()=>({data:table==='wf_school_links'?{branch_id:WAFEQ_PHASE2_BRANCHES[item.branch_code]}:saved?row:null,error:null})};return q;});});
it('approved exact service save is reread with identical dimensions before returning verified persistence',async()=>{
 expect(await serviceSave('owner','org','connection',input)).toMatchObject({id:'link',approved:true,persistenceVerified:true});expect(mocks.from).toHaveBeenCalledWith('wf_phase2_service_links');expect(mocks.access).toHaveBeenCalledTimes(2);
});
it('a changed persisted dimension or connection cannot be reported as verified saved data',async()=>{
 row={...row,year_id:'other'};await expect(serviceSave('owner','org','connection',input)).rejects.toThrow('لم تتأكد إعادة قراءته');
 row={...input};mocks.access.mockResolvedValueOnce({revision:1,wafeq_organization_id:WAFEQ_PHASE2_ORGANIZATION}).mockResolvedValueOnce({revision:2,wafeq_organization_id:WAFEQ_PHASE2_ORGANIZATION});await expect(serviceSave('owner','org','connection',input)).rejects.toThrow('لم تتأكد إعادة قراءته');
});
it('missing or inactive provider item never approves or saves a mapping and blank SKU is rejected',async()=>{
 mocks.read.mockResolvedValue([{id:item.wafeq_item_id,sku:item.sku,is_active:false}]);await expect(serviceSave('owner','org','connection',input)).rejects.toThrow('غير متحقق');expect(mocks.rpc).not.toHaveBeenCalled();await expect(serviceSave('owner','org','connection',{...input,sku:''})).rejects.toThrow('الخريطة');
});