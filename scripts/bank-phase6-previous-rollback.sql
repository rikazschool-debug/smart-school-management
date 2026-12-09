-- Phase 06 previous-payment and manual-finance acceptance. Entire fixture is rolled back with ROLLBACK_EVIDENCE.
-- No existing financial row is read for writing; all organizations/users/students/payments below are synthetic and disposable.
do $test$
declare
  uid uuid:=gen_random_uuid(); org uuid; sch uuid; yr uuid; bid uuid; acc uuid; g uuid;
  sts uuid[]:=array[]::uuid[]; obs uuid[]:=array[]::uuid[]; cols uuid[]:=array[]::uuid[]; recs text[]:=array[]::text[];
  st uuid; ob uuid; cid uuid; rid uuid; t uuid; c uuid; m uuid; run jsonb; before jsonb; after jsonb; result jsonb:='{}';
  i int; amt numeric; ref text; expected int; n int; pending_id uuid; cash_id uuid; rejected_id uuid; rejected_col uuid;
begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated','bank6-rollback-'||uid||'@rikaz.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"اختبار تراجعي"}',now(),now());
  insert into auth.identities(id,user_id,provider_id,provider,identity_data,created_at,updated_at) values(gen_random_uuid(),uid,uid::text,'email',jsonb_build_object('sub',uid::text,'email','bank6-rollback-'||uid||'@rikaz.test'),now(),now());
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
  org:=public.create_organization('اختبار تراجعي للمطابقة '||uid,'مدرسة تراجعية');
  select id into strict sch from public.schools where org_id=org;
  insert into public.academic_years(school_id,name,start_date,end_date,is_current) values(sch,'1448/1449','2026-08-01','2027-07-31',true) returning id into yr;
  select id into strict bid from public.banks where code='RJHI' and org_id is null;
  acc:=public.bank_account_save(jsonb_build_object('school_id',sch,'bank','RJHI','iban','SA7880000000608010167527','beneficiary','مستفيد تراجعي'));
  g:=gen_random_uuid(); insert into public.guardians(id,school_id,user_id,full_name) values(g,sch,uid,'ولي الأسرة التراجعية');
  for i in 1..3 loop
    st:=gen_random_uuid(); sts:=sts||st;
    insert into public.students(id,school_id,full_name,status) values(st,sch,'ابن تراجعي '||i,'active');
    insert into public.student_guardians(school_id,student_id,guardian_id,relationship,verified,can_follow) values(sch,st,g,'father',true,true);
    ob:=gen_random_uuid(); obs:=obs||ob;
    insert into public.sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) values(ob,st,sch,yr,1,'tuition','{"synthetic":true}',10000,10000);
  end loop;
  perform set_config('rikaz.sf_transfer_ok','on',true);
  -- 56: three existing payments for the same family, each independently linked by reference/date/payer.
  for i in 1..3 loop
    amt:=case i when 1 then 5000 when 2 then 3000 else 2000 end; cid:=gen_random_uuid(); cols:=cols||cid;
    insert into public.sf_collections(id,org_id,student_id,school_id,request_key,payload,amount,method,paid_at,ref,payer,status,created_by)
    values(cid,org,sts[i],sch,gen_random_uuid(),'{"synthetic_rollback":true}',amt,'bank',current_date,'PREV-MULTI','محول سابق','pending_accounting',uid);
    insert into public.sf_allocations(collection_id,obligation_id,amount) values(cid,obs[i],amt);
    rid:=gen_random_uuid(); recs:=recs||('RC-T-'||left(rid::text,8));
    insert into public.sf_receipts(id,org_id,school_id,student_id,collection_id,number,snapshot) values(rid,org,sch,sts[i],cid,recs[i],'{"synthetic_rollback":true}');
  end loop;
  before:=(select jsonb_build_object('collections',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from public.sf_collections x where org_id=org),'receipts',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from public.sf_receipts x where org_id=org),'allocations',(select coalesce(jsonb_agg(to_jsonb(x) order by x.collection_id,x.obligation_id),'[]') from public.sf_allocations x join public.sf_collections c2 on c2.id=x.collection_id where c2.org_id=org)));
  insert into public.bank_transactions(account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,payer_name) values(acc,'in','statement','SAR','PREV-MULTI-'||uid,'PREV-MULTI',10000,current_date,'محول سابق') returning id into t;
  run:=public._bank_match_engine(org,sch,jsonb_build_object('txn',t),'manual',uid);
  select count(*) into n from public.bank_transaction_matches where transaction_id=t and kind='previous' and status='possible';
  result:=result||jsonb_build_object('56a_three_previous_detected',n=3,'56a_count',n,'56a_run',run);
  for m in select x.id from public.bank_transaction_matches x where x.transaction_id=t and x.status='possible' order by x.matched_amount loop
    perform public.bank_match_action(m,'confirm',jsonb_build_object('reason','ربط سداد سابق بدليل المرجع والتاريخ واسم المحول'));
  end loop;
  select count(*),coalesce(sum(matched_amount),0) into n,amt from public.bank_transaction_matches where transaction_id=t and kind='previous' and status='confirmed';
  result:=result||jsonb_build_object('56b_three_links_one_transaction',n=3 and amt=10000,'56b_count',n,'56b_matched',amt,'56b_receipts_shown',(select count(*)=3 from public.bank_transaction_matches x where x.transaction_id=t and x.status='confirmed' and public._bank_match_row(x)->'collection'->>'receipt_number'=any(recs)));
  after:=(select jsonb_build_object('collections',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from public.sf_collections x where org_id=org),'receipts',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from public.sf_receipts x where org_id=org),'allocations',(select coalesce(jsonb_agg(to_jsonb(x) order by x.collection_id,x.obligation_id),'[]') from public.sf_allocations x join public.sf_collections c2 on c2.id=x.collection_id where c2.org_id=org)));
  result:=result||jsonb_build_object('56c_existing_payments_receipts_allocations_unchanged',before=after,'56c_no_collection_links_before_phase07',not exists(select 1 from public.bank_collection_links where transaction_id=t));
  c:=gen_random_uuid(); insert into public.bank_transfer_claims(id,guardian_id,school_id,account_id,request_key,transfer_date,amount,claimed_ref) values(c,g,sch,acc,gen_random_uuid(),current_date,10000,'PREV-MULTI');
  begin perform public.bank_match_manual(t,c,'{"reason":"محاولة تحصيل جديد ممنوعة"}'); result:=result||jsonb_build_object('56d_new_collection_blocked',false); exception when others then result:=result||jsonb_build_object('56d_new_collection_blocked',true); end;
  -- Unrelated payments must not be grouped merely because their amounts add up to the transaction.
  for i in 1..3 loop
    amt:=case i when 1 then 5000 when 2 then 3000 else 2000 end;
    insert into public.sf_collections(org_id,student_id,school_id,request_key,payload,amount,method,paid_at,ref,payer,status,created_by)
    values(org,sts[i],sch,gen_random_uuid(),'{"synthetic_rollback":true}',amt,'bank',current_date,'OTHER-'||i,'محول آخر','pending_accounting',uid);
  end loop;
  insert into public.bank_transactions(account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,payer_name) values(acc,'in','statement','SAR','UNRELATED-'||uid,'UNRELATED-REF',10000,current_date,'محول مختلف') returning id into t;
  run:=public._bank_match_engine(org,sch,jsonb_build_object('txn',t),'manual',uid);
  result:=result||jsonb_build_object('56e_unrelated_sum_not_grouped',not exists(select 1 from public.bank_transaction_matches where transaction_id=t));
  -- 68: full reversal after previous-payment linkage is special handling; match history and payments remain.
  t:=(select transaction_id from public.bank_transaction_matches where kind='previous' and status='confirmed' order by created_at limit 1);
  insert into public.bank_transactions(account_id,direction,source,currency,bank_txn_id,amount,reversal_of) values(acc,'reversal','statement','SAR','REV-'||uid,10000,t);
  result:=result||jsonb_build_object('68_full_reversal_of_previous_payment', (select match_status='special' from public.bank_transactions where id=t) and (select count(*)=3 from public.bank_transaction_matches where transaction_id=t and status='confirmed') and before=after);

  -- 58: pending manual transfer is shown and linked, never approved or duplicated by the matching engine.
  cid:=gen_random_uuid(); insert into public.sf_collections(id,org_id,student_id,school_id,request_key,payload,amount,method,paid_at,ref,payer,status,created_by) values(cid,org,sts[1],sch,gen_random_uuid(),'{"synthetic_rollback":true}',1200,'bank',current_date,'PREV-PENDING','محول بانتظار','pending_accounting',uid);
  pending_id:=gen_random_uuid(); insert into public.sf_pending_transfers(id,org_id,school_id,student_id,request_key,payload,amount,status,collection_id,created_by) values(pending_id,org,sch,sts[1],gen_random_uuid(),'{"method":"bank","ref":"PREV-PENDING"}',1200,'pending',cid,uid);
  insert into public.bank_transactions(account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,payer_name) values(acc,'in','statement','SAR','PREV-PENDING-'||uid,'PREV-PENDING',1200,current_date,'محول بانتظار') returning id into t;
  run:=public._bank_match_engine(org,sch,jsonb_build_object('txn',t),'manual',uid);
  select id into m from public.bank_transaction_matches where transaction_id=t and collection_id=cid and status='possible';
  result:=result||jsonb_build_object('58a_pending_previous_detected_with_status',m is not null and public.bank_match_detail(m)->'collection'->>'review_status'='pending','58a_detail',public.bank_match_detail(m)->'collection');
  perform public.bank_match_action(m,'confirm',jsonb_build_object('reason','ربط بالسداد القائم فقط'));
  result:=result||jsonb_build_object('58b_pending_cycle_preserved', (select status='pending' and collection_id=cid from public.sf_pending_transfers where id=pending_id) and (select status='pending_accounting' and not accounting_confirmed from public.sf_collections where id=cid) and (select count(*)=1 from public.sf_collections where org_id=org and amount=1200) and (select match_status='previous_payment' from public.bank_transactions where id=t));

  -- 93: existing manual cycle remains authoritative. All these writes are isolated and rolled back.
  perform set_config('rikaz.sf_transfer_ok','',true);
  begin cid:=public.sf_collect(sts[1],gen_random_uuid(),jsonb_build_object('method','bank','paid_at',current_date,'ref','DIRECT-BANK','allocations',jsonb_build_array(jsonb_build_object('obligation_id',obs[1],'amount',10)))); result:=result||jsonb_build_object('93a_direct_bank_still_requires_transfer_cycle',false); exception when others then result:=result||jsonb_build_object('93a_direct_bank_still_requires_transfer_cycle',true); end;
  cid:=public.sf_transfer_submit(sts[1],gen_random_uuid(),jsonb_build_object('method','bank','paid_at',current_date,'ref','MANUAL-PENDING','payer','محول يدوي','allocations',jsonb_build_array(jsonb_build_object('obligation_id',obs[1],'amount',100))));
  select id into pending_id from public.sf_pending_transfers where collection_id=cid;
  set constraints all immediate;
  result:=result||jsonb_build_object('93b_manual_bank_cycle_pending', (select status='pending' from public.sf_pending_transfers where id=pending_id) and exists(select 1 from public.sf_receipts where collection_id=cid));
  insert into public.bank_transactions(account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,payer_name) values(acc,'in','statement','SAR','MANUAL-PENDING-'||uid,'MANUAL-PENDING',100,current_date,'محول يدوي') returning id into t;
  run:=public._bank_match_engine(org,sch,jsonb_build_object('txn',t),'manual',uid);
  result:=result||jsonb_build_object('93c_engine_does_not_approve_manual_payment',(select status='pending' from public.sf_pending_transfers where id=pending_id));
  rid:=public.sf_transfer_decide(pending_id,true,null);
  result:=result||jsonb_build_object('93d_existing_approval_path_unchanged',rid=cid and (select status='approved' from public.sf_pending_transfers where id=pending_id));
  cash_id:=public.sf_collect(sts[2],gen_random_uuid(),jsonb_build_object('method','cash','paid_at',current_date,'allocations',jsonb_build_array(jsonb_build_object('obligation_id',obs[2],'amount',50))));
  set constraints all immediate;
  result:=result||jsonb_build_object('93e_cash_cycle_unchanged',exists(select 1 from public.sf_collections where id=cash_id and method='cash') and exists(select 1 from public.sf_receipts where collection_id=cash_id));
  rejected_col:=public.sf_transfer_submit(sts[3],gen_random_uuid(),jsonb_build_object('method','bank','paid_at',current_date,'ref','MANUAL-REJECT','allocations',jsonb_build_array(jsonb_build_object('obligation_id',obs[3],'amount',75))));
  select id into rejected_id from public.sf_pending_transfers where collection_id=rejected_col;
  set constraints all immediate;
  rid:=public.sf_transfer_decide(rejected_id,false,'رفض تراجعي للاختبار');
  result:=result||jsonb_build_object('93f_existing_rejection_reversal_unchanged',rid=rejected_col and (select status='rejected' from public.sf_pending_transfers where id=rejected_id) and (select status='reversed' from public.sf_collections where id=rejected_col));
  result:=result||jsonb_build_object('rollback_only','all synthetic auth, banking and finance writes are discarded by this exception');
  raise exception 'ROLLBACK_EVIDENCE:%',result;
end $test$;
