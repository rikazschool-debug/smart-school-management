\set QUIET on
-- Full phase-2 settlement cycle on synthetic fixtures only. Everything rolls back.
begin;
create function pg_temp.assert(ok boolean,msg text) returns void language plpgsql as $$
begin if not coalesce(ok,false) then raise exception 'FAIL %',msg; end if; raise notice 'PASS %',msg; end $$;
create function pg_temp.expect_error(stmt text,msg text) returns void language plpgsql as $$
declare refused boolean:=false; begin begin execute stmt; exception when others then refused:=true; end;
 if not refused then raise exception 'FAIL % was accepted',msg; end if; raise notice 'PASS % refused',msg; end $$;
select id conn from wf_connections where name='اختبار' and org_id='a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074' \gset
select id st from students where is_synthetic and school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' order by full_name limit 1 \gset
select id pos from sf_outlets where id='2ae3f538-960c-4b96-8a8e-c342604ed678' \gset
select id method from sf_pay_methods where id='6e43a38e-b75b-4f05-aea1-89d68e22ed9b' \gset

insert into wf_reference(connection_id,resource,external_id,payload) values
 (:'conn','accounts','SYN-CASH','{"is_payment_enabled":true,"classification":"ASSET"}'),
 (:'conn','accounts','SYN-SHORT','{}'),
 (:'conn','accounts','SYN-SURPLUS','{}');
insert into bank_accounts(bank_id,org_id,school_id,beneficiary_name,iban,is_synthetic)
 select bank_id,'a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','حساب تسوية تجريبي — يُراجع','SA9480000000000000000001',true
 from bank_accounts where id='9b471fe5-e6c4-4c0f-8f14-fe5453ae344b' returning id bank \gset
insert into sf_outlets(org_id,school_id,code,name,kind,bank_account_id) values
 ('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','SYN-BANK','بنك تسوية تجريبي','bank_account',:'bank') returning id bankout \gset
update sf_outlets set bank_account_id=:'bank' where id=:'pos';
insert into sf_outlets(org_id,school_id,code,name,kind,wafeq_account_id,shortage_wafeq_account,surplus_wafeq_account) values
 ('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','SYN-BOX-A','صندوق تجريبي أ','cash_box','SYN-CASH','SYN-SHORT','SYN-SURPLUS'),
 ('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','SYN-BOX-B','صندوق تجريبي ب','cash_box','SYN-CASH','SYN-SHORT','SYN-SURPLUS');
select id boxa from sf_outlets where code='SYN-BOX-A' \gset
select id boxb from sf_outlets where code='SYN-BOX-B' \gset

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d3e704be-32b4-4cce-9b8b-7e459d143783"}',true);
select sf_box_open(:'boxa') sessa \gset
select sf_box_open(:'boxb') sessb \gset
reset role;
set local role service_role;
select set_config('request.jwt.claims','{"sub":"d3e704be-32b4-4cce-9b8b-7e459d143783"}',true);
insert into sf_collections(org_id,student_id,school_id,amount,method,paid_at,status,outlet_id,box_session_id,request_key,payload,created_by)
 values('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074',:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',1000,'cash','2026-12-14','pending_accounting',:'boxa',:'sessa',gen_random_uuid(),'{}','d3e704be-32b4-4cce-9b8b-7e459d143783');
insert into sf_collections(org_id,student_id,school_id,amount,method,paid_at,status,outlet_id,method_id,request_key,payload,created_by)
 values('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074',:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',10000,'mada','2099-01-01','pending_accounting',:'pos',:'method',gen_random_uuid(),'{}','d3e704be-32b4-4cce-9b8b-7e459d143783') returning id poscol \gset

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d3e704be-32b4-4cce-9b8b-7e459d143783"}',true);
select sf_box_transfer(:'sessa',:'boxb',400,'SYN-TRANSFER-1') tr \gset
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6"}',true);
select sf_box_transfer_decide(:'tr',true);
reset role;
set local role service_role;
select pg_temp.assert(_sf_box_expected(:'sessa')=600 and _sf_box_expected(:'sessb')=400,'box transfer A=600 B=400');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d3e704be-32b4-4cce-9b8b-7e459d143783"}',true);
select sf_box_close(:'sessa',590,'ca937c29-9591-43cb-a32f-ed950ec22085','عجز اختباري موثق');
select set_config('request.jwt.claims','{"sub":"ca937c29-9591-43cb-a32f-ed950ec22085"}',true);
select sf_box_decide(:'sessa',true);
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6"}',true);
select sf_box_adjust(:'sessa',-5,'تصحيح عجز تجريبي موثق') adj \gset
select set_config('request.jwt.claims','{"sub":"ca937c29-9591-43cb-a32f-ed950ec22085"}',true);
select pg_temp.expect_error(format('select public.sf_box_adjust(%L,5,%L)',:'sessa','محاولة غير مصرح بها'),'unauthorized correction');

reset role;
set local role service_role;
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6"}',true);
select pg_temp.expect_error(format('select public.sf_box_adjust_stage(%L,%L,%L)',:'adj',:'conn','ca937c29-9591-43cb-a32f-ed950ec22085'),'unauthorized correction staging');
select sf_box_adjust_stage(:'adj',:'conn','ff319c62-8349-4a22-b9d6-7d42dda7e1c6') op1 \gset
select sf_box_adjust_stage(:'adj',:'conn','ff319c62-8349-4a22-b9d6-7d42dda7e1c6') op2 \gset
select pg_temp.assert((select expected=600 and counted=590 and difference=-10 from sf_box_sessions where id=:'sessa'),'original approved session immutable');
select pg_temp.assert((select sum((x->>'amount_to_bcy')::numeric)=0 from jsonb_array_elements((_sf_box_adjust_payload(:'adj',:'conn')->'payload')->'line_items')x),'balanced correction journal');
select pg_temp.assert(:'op1'::uuid=:'op2'::uuid and (select count(*)=1 from wf_operations where source_type='sf_box_adjustments' and source_id=:'adj'),'idempotent correction preview');
select pg_temp.assert((select attempts=0 and state='blocked' from wf_operations where id=:'op1'),'correction preview never sent');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d3e704be-32b4-4cce-9b8b-7e459d143783"}',true);
select sf_pos_settle(:'pos','2099-01-01','SYN-POS-REF','SYN-TAX-DOC',true,81,12,'فرق عمولة تجريبي موثق',true) pos_settle \gset
select sf_pos_settle(:'pos','2099-01-01',_save=>true) existing \gset
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6"}',true);
select sf_pos_diff_approve((((:'pos_settle'::jsonb)->>'id')::uuid)::uuid);
select sf_box_deposit(:'sessa',:'bankout',590,'SYN-DEPOSIT-1','2099-01-01') dep \gset
select pg_temp.expect_error(format('select public.sf_box_deposit(%L,%L,1,%L,%L)',:'sessa',:'bankout','SYN-DEPOSIT-1','2099-01-01'),'duplicate deposit reference');
reset role;
set local role service_role;
select pg_temp.assert((select fee_diff=1 and net=9907 and diff_status='approved' from sf_pos_settlements where id=((:'pos_settle'::jsonb)->>'id')::uuid),'POS actual fee, VAT and independent difference approval');
select pg_temp.assert((:'existing'::jsonb)->>'existing'='true' and (select count(*)=1 from sf_pos_settlements where outlet_id=:'pos' and day='2099-01-01'),'duplicate POS settlement prevented');

insert into bank_transactions(account_id,org_id,school_id,bank_txn_id,bank_ref,direction,amount,booking_date,value_date,description,source,status)
 values
 (:'bank','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','SYN-TXN-BOX','SYN-TXN-BOX','in',590,'2099-01-01','2099-01-01','إيداع صندوق تجريبي','mock','received'),
 (:'bank','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','SYN-TXN-P1','SYN-TXN-P1','in',6000,'2099-01-01','2099-01-01','تسوية جهاز تجريبية 1','mock','received'),
 (:'bank','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','SYN-TXN-P2','SYN-TXN-P2','in',3907,'2099-01-01','2099-01-01','تسوية جهاز تجريبية 2','mock','received');
select id txnbox from bank_transactions where bank_txn_id='SYN-TXN-BOX' \gset
select id txnp1 from bank_transactions where bank_txn_id='SYN-TXN-P1' \gset
select id txnp2 from bank_transactions where bank_txn_id='SYN-TXN-P2' \gset

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6"}',true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6"}',true);
select sf_deposit_match('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','box',:'dep',:'txnbox',590) mbox \gset
select sf_deposit_match('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','pos',((:'pos_settle'::jsonb)->>'id')::uuid,:'txnp1',6000) mp1 \gset
select sf_deposit_match('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','pos',((:'pos_settle'::jsonb)->>'id')::uuid,:'txnp2',3907) mp2 \gset
select pg_temp.expect_error(format('select public.sf_deposit_match(%L,%L,%L,%L,1)','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','box',:'dep',:'txnbox'),'deposit overmatch');
reset role;
set local role service_role;
select pg_temp.assert((select sum(amount)=9907 from sf_deposit_matches where kind='pos' and source_id=((:'pos_settle'::jsonb)->>'id')::uuid and status='matched'),'split POS settlement fully matched');
select pg_temp.assert((select sum(amount)=590 from sf_deposit_matches where kind='box' and source_id=:'dep' and status='matched'),'cash-box deposit fully matched');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6"}',true);
select sf_deposit_unmatch('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'mp1','إعادة اختبار المطابقة');
select sf_deposit_match('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','pos',((:'pos_settle'::jsonb)->>'id')::uuid,:'txnp1',6000) mp1b \gset
reset role;
set local role service_role;
select set_config('request.jwt.claims','{"sub":"ff319c62-8349-4a22-b9d6-7d42dda7e1c6"}',true);
select pg_temp.assert((select count(*)=2 and sum(amount)=9907 from sf_deposit_matches where kind='pos' and source_id=((:'pos_settle'::jsonb)->>'id')::uuid and status='matched'),'unmatch and rematch keep capped totals');
select pg_temp.assert(exists(select 1 from jsonb_array_elements(sf_posting_report('aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','2020-01-01','2100-01-01','ff319c62-8349-4a22-b9d6-7d42dda7e1c6')->'rows')r where r->>'id'=:'op1' and r->>'state'='blocked' and (r->>'external_send')::boolean=false),'posting report reads the blocked operation without claiming a send');
select pg_temp.expect_error(format('select public.sf_posting_report(%L,%L,%L,%L)','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','2020-01-01','2100-01-01','ca937c29-9591-43cb-a32f-ed950ec22085'),'unauthorized posting report');
rollback;
