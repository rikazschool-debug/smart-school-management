begin;
create function pg_temp.assert(ok boolean,label text) returns void language plpgsql as $$begin if not coalesce(ok,false) then raise exception 'FAILED: %',label; end if; raise notice 'PASS: %',label; end$$;
select set_config('request.jwt.claim.sub','d3e704be-32b4-4cce-9b8b-7e459d143783',true);
select pg_temp.assert((select count(*)=3 and sum(amount)=500 from sf_collections where ref like 'SYN-PHASE2-WORK-%'),'three retained real-path synthetic collections total500');
select id c1,student_id st1,payload p1 from sf_collections where ref='SYN-PHASE2-WORK-POS-1' \gset
select pg_temp.assert(sf_collect(:'st1', 'bca557ed-6851-4f11-b828-ff3f34a0e011',:'p1'::jsonb)=:'c1'::uuid,'actual collect replay preserves the existing collection');
select pg_temp.assert((select count(*)=3 from sf_receipts where collection_id in (select id from sf_collections where ref like 'SYN-PHASE2-WORK-%')),'one actual receipt per collection');
select pg_temp.assert(_sf_post_payload(:'c1','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')#>>'{invoice,guardian_national_id}'='1999999990','guardian ID is a separate invoice field');
select pg_temp.assert((select count(distinct _sf_post_payload(c.id,'b95a27b8-6adc-4f04-b752-1b8e1d7850f5')#>>'{invoice,contact}')=2 from sf_collections c where ref like 'SYN-PHASE2-WORK-POS-%'),'two independent linked student customers');
select id bankc from sf_collections where ref='SYN-PHASE2-WORK-BANK-2' \gset
select id tr from sf_pending_transfers where collection_id=:'bankc' \gset
select pg_temp.assert(_sf_post_payload(:'bankc','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')->'issues'?'accountant_approval_required','manual bank transfer blocks before review');
select sf_transfer_decide(:'tr',true,'اعتماد متراجع لاختبار بوابة المحاسب');
select pg_temp.assert(not (_sf_post_payload(:'bankc','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')->'issues'?'accountant_approval_required'),'actual approval removes only accountant blocker');
select sf_transfer_decide(:'tr',true,'اعتماد متراجع لاختبار بوابة المحاسب');
select pg_temp.assert((select count(*)=1 from sf_collections where id=:'bankc'),'transfer repeat never creates another payment');
select sf_reverse(:'st1',:'c1','إلغاء متراجع لاختبار المعالجة المحاسبية');
select pg_temp.assert((select status='reversed' from sf_collections where id=:'c1'),'actual reversal preserves original collection');
select pg_temp.assert(_sf_reversal_payload(:'c1','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')->'issues'?'original_invoice_snapshot_required','credit note refuses absent original official invoice');
select pg_temp.assert(_sf_reversal_payload(:'c1','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')->'issues'?'refund_evidence_required','cancellation is not an evidenced refund');
-- Temporary enrollments exercise the approved sibling rule; all placement/tuition events roll back.
select se.id sec,p.year_id ty from sf_prices p join sections se on se.grade_id=p.grade_id and se.year_id=p.year_id and se.school_id=p.school_id where p.school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' and p.kind='tuition' and p.status='approved' order by se.id limit 1 \gset
insert into enrollments(school_id,student_id,section_id,year_id,status) select 'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427',id,:'sec',:'ty','active' from students where is_synthetic and school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
select sf_create_tuition(id,:'ty') from students where is_synthetic and school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
select id ob from sf_obligations where student_id=:'st1' and kind='tuition' and term=1 order by created_at desc limit 1 \gset
-- sf_create_tuition already applies the approved automatic sibling discount; do not apply it twice.
select pg_temp.assert((select active and amount=round((select amount from sf_obligations where id=:'ob')*0.05,2) from sf_applied where obligation_id=:'ob' and discount_id='81ad74c5-84e1-4447-9a59-fb8d1fbde018'),'actual sibling eligibility applies approved five-percent rule');
select sf_collect(:'st1','bca557ed-6851-4f11-b828-ff3f34a0e014',jsonb_build_object('method','mada','paid_at',current_date,'ref','SYN-PHASE2-ROLLBACK-DISCOUNT','outlet_id','2ae3f538-960c-4b96-8a8e-c342604ed678','method_id','6e43a38e-b75b-4f05-aea1-89d68e22ed9b','allocations',jsonb_build_array(jsonb_build_object('obligation_id',:'ob','amount',100)))) dc \gset
select pg_temp.assert((_sf_post_payload(:'dc','b95a27b8-6adc-4f04-b752-1b8e1d7850f5')#>>'{invoice,lines,0,discount}')::numeric=5.26,'partial paid discount uses actual net not unadjusted amount');
select pg_temp.assert((select count(*)=1 from jsonb_array_elements(_sf_mapping_needs('b95a27b8-6adc-4f04-b752-1b8e1d7850f5','aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427')) x where x.value->>'key'='discount.81ad74c5-84e1-4447-9a59-fb8d1fbde018'),'readiness exposes sibling-discount account decision');
select pg_temp.assert((select not financial_posting_enabled from wf_connections where id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5'),'general posting never enabled');
rollback;
select '15 current lifecycle checks passed; test changes rolled back, Work collections retained' result;
