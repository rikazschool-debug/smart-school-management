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


create temp table original_maps as select * from wf_mappings where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5';
select _wf_mapping_save(:'actor',:'org',null,jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','revenue','key','revenue.extra','value',jsonb_build_object('account_id',:'rev415','tax_schema_version',2),'approved',true)) general_map \gset
select pg_temp.assert((select approved and value->>'account_id'=:'rev415' and not value ? 'tax_rate_id' from wf_mappings where id=:'general_map'),'general 415 saves approved without generic tax');
select _wf_mapping_save(:'actor',:'org',null,jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','receivable','key','receivable.opening','value',jsonb_build_object('account_id',:'ar112'),'approved',true)) opening_map \gset
select pg_temp.assert((select value->>'account_id'=:'ar112' and approved from wf_mappings where id=:'opening_map'),'opening 112 saves and reads back');
select pg_temp.assert((select count(*)=1 from jsonb_array_elements(_wf_setup_sources(:'actor',:'org','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','receivable','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',null)->'items') x where x.value->>'key'='receivable.opening'),'opening source visible in existing catalog');
update guardians set national_id='1999999990' where is_synthetic and school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
insert into sf_obligations(student_id,school_id,year_id,term,kind,original,amount,status,price_snapshot) values(:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y',1,'extra:d705a876-1d6b-4265-96ee-0052e4d3cb33',500,500,'pending','{}') returning id ob_extra \gset
insert into sf_obligations(student_id,school_id,year_id,term,kind,original,amount,status,price_snapshot) values(:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y',2,'tuition',1000,1000,'pending','{}') returning id ob_open \gset
insert into sf_carry_runs(org_id,request_key,from_key,to_key,scope,reason) values(:'org',gen_random_uuid(),'2025/2026','2026/2027','{}','اختبار تعيين رصيد افتتاحي') returning id carry_run \gset
insert into sf_carries(org_id,run_id,student_id,obligation_id,source_school_id,source_year_id,to_key,direction,amount) values(:'org',:'carry_run',:'st',:'ob_open','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y','2026/2027','debit',1000);
insert into sf_collections(org_id,student_id,school_id,amount,method,paid_at,status,outlet_id,method_id,request_key,payload,created_by) values(:'org',:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',1500,'card',current_date,'recorded','2ae3f538-960c-4b96-8a8e-c342604ed678','6e43a38e-b75b-4f05-aea1-89d68e22ed9b',gen_random_uuid(),'{}',:'actor') returning id col \gset
insert into sf_allocations(collection_id,obligation_id,amount) values(:'col',:'ob_extra',500),(:'col',:'ob_open',1000);

select _sf_post_payload(:'col','b95a27b8-6adc-4f04-b752-1b8e1d7850f5') posting \gset
select pg_temp.assert((:'posting'::jsonb)->>'ok'='true' and (:'posting'::jsonb)#>>'{invoice,lines,0,tax_rate}'=:'sales15','existing approved uniform tax is reused');
update wf_mappings set disabled_at=now() where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' and key='revenue.extra.12153ce5-d0a8-4c77-86b0-b2f758a2fb69';
select _sf_post_payload(:'col','b95a27b8-6adc-4f04-b752-1b8e1d7850f5') posting \gset
select pg_temp.assert((:'posting'::jsonb)->>'ok'='false' and (:'posting'::jsonb)->'issues'?'tax_mapping_missing:tax.extra.12153ce5-d0a8-4c77-86b0-b2f758a2fb69','missing approved type tax blocks posting');
select pg_temp.assert((:'posting'::jsonb)#>>'{invoice,lines,0,account}'=:'rev415' and (:'posting'::jsonb)#>>'{invoice,lines,0,tax_rate}' is null,'general account fallback supplies no inferred tax');
select pg_temp.assert((select count(*)=1 from jsonb_array_elements(_sf_mapping_needs('b95a27b8-6adc-4f04-b752-1b8e1d7850f5','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427')) x where x.value->>'key'='tax.extra.12153ce5-d0a8-4c77-86b0-b2f758a2fb69'),'readiness reports separate missing type tax');
select _wf_mapping_save(:'actor',:'org',null,jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','tax','key','tax.extra.12153ce5-d0a8-4c77-86b0-b2f758a2fb69','value',jsonb_build_object('tax_rate_id',:'sales15'),'approved',false)) tax_map \gset
select pg_temp.assert(_sf_post_payload(:'col','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')->>'ok'='false','draft type tax does not authorize posting');
select _wf_mapping_save(:'actor',:'org',:'tax_map',jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','tax','key','tax.extra.12153ce5-d0a8-4c77-86b0-b2f758a2fb69','value',jsonb_build_object('tax_rate_id',:'sales15'),'approved',true));
select _sf_post_payload(:'col','b95a27b8-6adc-4f04-b752-1b8e1d7850f5') posting \gset
select pg_temp.assert((:'posting'::jsonb)->>'ok'='true' and (:'posting'::jsonb)#>>'{invoice,lines,0,account}'=:'rev415' and (:'posting'::jsonb)#>>'{invoice,lines,0,tax_rate}'=:'sales15','approved separate type tax combines with general 415');
select pg_temp.assert((:'posting'::jsonb)#>>'{opening_settlement,0,account}'=:'ar112' and (:'posting'::jsonb)#>>'{opening_settlement,0,tax_rate}' is null,'opening remains debt only without revenue or tax');
update wf_mappings set effective_to=current_date-1,effective_from=current_date-2 where id=:'tax_map';
select pg_temp.assert(_sf_post_payload(:'col','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')->>'ok'='false','expired type tax blocks posting');
select pg_temp.expect_mapping_error(:'actor',:'org',jsonb_build_object('connection_id','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','school_id','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427','category','tax','key','tax.extra.12153ce5-d0a8-4c77-86b0-b2f758a2fb69','value',jsonb_build_object('tax_rate_id',:'purchase15'),'approved',true));
select pg_temp.assert(true,'type sales tax rejects purchase VAT');
select pg_temp.assert((select count(*) from wf_operations where connection_id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5')=:op_before and (select not financial_posting_enabled from wf_connections where id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5'),'no operation staged and general posting stays off');
rollback;
select '13 targeted checks passed; all fixture writes rolled back' result;
