-- Phase 2 engine: discount, extra fee, opening balance (no revenue), credit note. Rolled back.
begin;
select id st from students where is_synthetic and school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' limit 1 \gset
select year_id y from sf_obligations where school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' order by created_at desc limit 1 \gset
select id conn from wf_connections where name='اختبار' \gset
update guardians set national_id='1999999990' where is_synthetic;
insert into sf_obligations(student_id,school_id,year_id,term,kind,original,amount,status,price_snapshot) values(:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y',1,'tuition',10000,9000,'pending','{}') returning id ob1 \gset
insert into sf_obligations(student_id,school_id,year_id,term,kind,original,amount,status,price_snapshot) values(:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y',1,'extra:d705a876-1d6b-4265-96ee-0052e4d3cb33',500,500,'pending','{}') returning id ob2 \gset
insert into sf_obligations(student_id,school_id,year_id,term,kind,original,amount,status,price_snapshot) values(:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y',2,'tuition',1000,1000,'pending','{}') returning id ob3 \gset
insert into sf_carry_runs(org_id,request_key,from_key,to_key,scope,reason) values('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074',gen_random_uuid(),'2025/2026','2026/2027','{}','اختبار رصيد افتتاحي') returning id run \gset
insert into sf_carries(org_id,run_id,student_id,obligation_id,source_school_id,source_year_id,to_key,direction,amount) values('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074',:'run',:'st',:'ob3','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',:'y','2026/2027','debit',1000);
insert into sf_collections(org_id,student_id,school_id,amount,method,paid_at,status,outlet_id,method_id,request_key,payload,created_by) values('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074',:'st','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',10500,'card',current_date,'recorded','2ae3f538-960c-4b96-8a8e-c342604ed678','6e43a38e-b75b-4f05-aea1-89d68e22ed9b',gen_random_uuid(),'{}','ff319c62-8349-4a22-b9d6-7d42dda7e1c6') returning id col \gset
insert into sf_allocations(collection_id,obligation_id,amount) values(:'col',:'ob1',9000),(:'col',:'ob2',500),(:'col',:'ob3',1000);
select jsonb_pretty(_sf_post_payload(:'col',:'conn'));
select (_sf_reversal_payload(:'col',:'conn'))->'issues' as before_reverse;
update sf_collections set status='reversed' where id=:'col';
select jsonb_pretty(_sf_reversal_payload(:'col',:'conn') - 'opening_restore');
select jsonb_pretty(_sf_mapping_needs(:'conn','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'));
rollback;
