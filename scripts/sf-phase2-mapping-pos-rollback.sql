-- Phase 2 general extra-fee/opening mappings and POS input VAT. Entire fixture rolls back.
begin;
create function pg_temp.assert(ok boolean,label text) returns void language plpgsql as $$
begin if not coalesce(ok,false) then raise exception 'FAILED: %',label; end if; raise notice 'PASS: %',label; end $$;
create function pg_temp.expect_mapping_error(actor uuid,org uuid,p jsonb) returns void language plpgsql as $$
begin
  begin execute 'select public._wf_mapping_save($1,$2,null,$3)' using actor,org,p;
  exception when others then return; end;
  raise exception 'expected mapping refusal';
end $$;

select org_id org from wf_connections where id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' \gset
select created_by actor from wf_mappings where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and created_by is not null limit 1 \gset
select id st from students where is_synthetic and school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' order by full_name limit 1 \gset
select year_id y from sf_extra_fees where id='d705a876-1d6b-4265-96ee-0052e4d3cb33' \gset
select external_id rev415 from wf_reference where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and resource='accounts' and payload->>'account_code'='415' \gset
select external_id ar112 from wf_reference where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and resource='accounts' and payload->>'account_code'='112' \gset
select external_id vat218 from wf_reference where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and resource='accounts' and payload->>'account_code'='218' \gset
select external_id purchase15 from wf_reference where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and resource='tax_rates' and payload->>'name'='VAT on Purchases' and (payload->>'rate')::numeric=0.15 \gset
select external_id sales15 from wf_reference where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and resource='tax_rates' and payload->>'name'='VAT on Sales' \gset
select count(*) op_before from wf_operations where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' \gset

select pg_temp.assert((select count(*)=1 from jsonb_array_elements(_wf_setup_sources(:'actor',:'org','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','revenue','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',null)->'items') x where x.value->>'key'='revenue.extra'),'general extra-fee source is listed');
select pg_temp.assert((select count(*)=1 from jsonb_array_elements(_wf_setup_sources(:'actor',:'org','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','receivable','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',null)->'items') x where x.value->>'key'='receivable.opening'),'opening receivable source is listed');

select _wf_mapping_save(:'actor',:'org',null,jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','revenue','key','revenue.extra','value',(select value from wf_mappings where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and key='revenue.extra.12153ce5-d0a8-4c77-86b0-b2f758a2fb69'),'approved',true)) general_map \gset
select _wf_mapping_save(:'actor',:'org',null,jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','receivable','key','receivable.opening','value',jsonb_build_object('account_id',:'ar112'),'approved',true)) opening_map \gset
select pg_temp.assert((select value->>'account_id'=:'rev415' from wf_mappings where id=:'general_map'),'general extra fees select account 415');
select pg_temp.assert((select value->>'account_id'=:'ar112' from wf_mappings where id=:'opening_map'),'opening receivables select account 112');
select pg_temp.expect_mapping_error(:'actor',:'org',jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','receivable','key','receivable.opening','value',jsonb_build_object('account_id',:'rev415'),'approved',true));
select pg_temp.assert(true,'opening mapping rejects revenue account 415');

update wf_mappings set disabled_at=now() where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and key='revenue.extra.12153ce5-d0a8-4c77-86b0-b2f758a2fb69';
select pg_temp.assert(_sf_mapping_needs('b95a27b8-6adc-4f04-b752-1b8e1d7850f5','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427')='[]'::jsonb,'general extra mapping satisfies fallback and opening mapping satisfies receivable');

update guardians set national_id='1999999990' where is_synthetic and school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
insert into sf_obligations(student_id,school_id,year_id,term,kind,original,amount,status,price_snapshot) values(:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y',1,'extra:d705a876-1d6b-4265-96ee-0052e4d3cb33',500,500,'pending','{}') returning id ob_extra \gset
insert into sf_obligations(student_id,school_id,year_id,term,kind,original,amount,status,price_snapshot) values(:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y',2,'tuition',1000,1000,'pending','{}') returning id ob_open \gset
insert into sf_carry_runs(org_id,request_key,from_key,to_key,scope,reason) values(:'org',gen_random_uuid(),'2025/2026','2026/2027','{}','اختبار تعيين رصيد افتتاحي') returning id carry_run \gset
insert into sf_carries(org_id,run_id,student_id,obligation_id,source_school_id,source_year_id,to_key,direction,amount) values(:'org',:'carry_run',:'st',:'ob_open','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y','2026/2027','debit',1000);
insert into sf_collections(org_id,student_id,school_id,amount,method,paid_at,status,outlet_id,method_id,request_key,payload,created_by) values(:'org',:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',1500,'card',current_date,'recorded','2ae3f538-960c-4b96-8a8e-c342604ed678','6e43a38e-b75b-4f05-aea1-89d68e22ed9b',gen_random_uuid(),'{}',:'actor') returning id col \gset
insert into sf_allocations(collection_id,obligation_id,amount) values(:'col',:'ob_extra',500),(:'col',:'ob_open',1000);
select _sf_post_payload(:'col','b95a27b8-6adc-4f04-b752-1b8e1d7850f5') posting \gset
select pg_temp.assert((:'posting'::jsonb)->>'ok'='true','posting payload has no mapping blocker');
select pg_temp.assert((:'posting'::jsonb)#>>'{invoice,lines,0,account}'='acc_4jk9zHBwUHGyipVVqo6jDm' and (:'posting'::jsonb)#>>'{invoice,lines,0,tax_rate}'='tax_Ykun2b5GEeMZFZTMpvBQ32','extra line uses 415 and 15 percent sales tax');
select pg_temp.assert((:'posting'::jsonb)#>>'{opening_settlement,0,account}'='acc_iTgQeRsDLsxhnjQJy4oJhc' and (:'posting'::jsonb)#>>'{opening_settlement,0,tax_rate}' is null,'opening settlement uses 112 without revenue tax');
select pg_temp.assert((:'posting'::jsonb)->'commission'->>'input_vat'='0' and (:'posting'::jsonb)->'commission'->>'tax_return_included'='false','collection estimate never claims input VAT before settlement evidence');

insert into sf_pos_settlements(org_id,outlet_id,school_id,day,txn_count,gross,fee,fee_vat,net,bank_ref,fee_doc_ref,fee_vat_recoverable,created_by,diff_status) values(:'org','2ae3f538-960c-4b96-8a8e-c342604ed678','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','2099-01-02',1,10000,80,12,9908,'SYN-POS-MAPPING',null,false,:'actor','none') returning id pos_settlement \gset
select _sf_pos_settlement_payload(:'pos_settlement','b95a27b8-6adc-4f04-b752-1b8e1d7850f5') pos_nonrec \gset
select pg_temp.assert((:'pos_nonrec'::jsonb)->>'ok'='true' and (:'pos_nonrec'::jsonb)->'tax_return'->>'input_vat'='0' and (:'pos_nonrec'::jsonb)->'tax_return'->>'treatment'='nonrecoverable_expense','nonrecoverable POS VAT remains expense and outside input VAT');
select pg_temp.assert((select count(*)=2 and sum((x.value->>'amount')::numeric)=0 and min(x.value->>'amount')='-92.00' and max(x.value->>'amount')='92.00' from jsonb_array_elements((:'pos_nonrec'::jsonb)->'payload'->'line_items') x),'nonrecoverable journal balances fee plus VAT at 92');

update sf_pos_settlements set fee_vat_recoverable=true,fee_doc_ref='SYN-VAT-218-DOC' where id=:'pos_settlement';
select pg_temp.assert(_sf_pos_settlement_payload(:'pos_settlement','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')->'issues'?'mapping_missing:expense.pos_commission','recoverable VAT blocks without approved purchase-tax mapping');
select pg_temp.expect_mapping_error(:'actor',:'org',jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','expense','key','expense.pos_commission','value',jsonb_build_object('account_id',(select fee_wafeq_account from sf_outlets where id='2ae3f538-960c-4b96-8a8e-c342604ed678'),'tax_rate_id',:'sales15'),'approved',true));
select pg_temp.assert(true,'POS purchase-tax mapping rejects sales tax');
select _wf_mapping_save(:'actor',:'org',null,jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','expense','key','expense.pos_commission','value',jsonb_build_object('account_id',(select fee_wafeq_account from sf_outlets where id='2ae3f538-960c-4b96-8a8e-c342604ed678'),'tax_rate_id',:'purchase15'),'approved',true)) pos_map \gset
select _sf_pos_settlement_payload(:'pos_settlement','b95a27b8-6adc-4f04-b752-1b8e1d7850f5') pos_rec \gset
select pg_temp.assert((:'pos_rec'::jsonb)->>'ok'='true' and (:'pos_rec'::jsonb)->'tax_return'->>'included'='true' and ((:'pos_rec'::jsonb)->'tax_return'->>'input_vat')::numeric=12 and (:'pos_rec'::jsonb)->'tax_return'->>'purchase_tax_rate'=:'purchase15','documented POS VAT uses purchase tax and includes input VAT 12');
select pg_temp.assert((select count(*)=1 from jsonb_array_elements((:'pos_rec'::jsonb)->'payload'->'line_items') x where x.value->>'account'=:'vat218' and x.value->>'amount'='12.00'),'recoverable VAT debits account 218 by 12');
select pg_temp.assert((select sum((x.value->>'amount')::numeric)=0 from jsonb_array_elements((:'pos_rec'::jsonb)->'payload'->'line_items') x),'recoverable POS journal remains balanced');
select pg_temp.assert((select count(*) from wf_operations where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5')=:op_before,'no external operation or send was staged');
select pg_temp.assert((select not financial_posting_enabled from wf_connections where id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5'),'general financial posting remains disabled');
rollback;
create function pg_temp.assert(ok boolean,label text) returns void language plpgsql as $$
begin if not coalesce(ok,false) then raise exception 'FAILED: %',label; end if; raise notice 'PASS: %',label; end $$;

select pg_temp.assert((select count(*)=0 from wf_mappings where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and key in ('revenue.extra','receivable.opening','expense.pos_commission')),'rollback left no test mappings');
select pg_temp.assert((select count(*)=0 from sf_pos_settlements where day='2099-01-02' and bank_ref='SYN-POS-MAPPING'),'rollback left no POS settlement');
select '18/18 phase-2 mapping and POS tax checks passed; rolled back' result;
