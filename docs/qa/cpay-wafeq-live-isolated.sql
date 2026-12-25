-- psql -v ON_ERROR_STOP=1 -v disposable_isolated_db=yes on a disposable, offline
-- clone with both VPS overlays applied. Needs a school with finance, integrations,
-- Wafeq, an academic year and an owner, and no configured C-Pay merchant.
\if :{?disposable_isolated_db}
\else
  \echo Refusing to run without disposable_isolated_db
  \quit
\endif
\if :disposable_isolated_db
begin;
do $trial$
  declare yr uuid; own uuid; school uuid; org uuid; merchant jsonb; wc uuid; rev int; apr jsonb; trial_secret text:=gen_random_uuid()::text; scope_denied boolean:=false;
  begin
   select s.id,s.org_id,u.id into strict school,org,own from public.schools s join public.organizations o on o.id=s.org_id and o.is_active cross join auth.users u where exists(select 1 from public.academic_years aa where aa.school_id=s.id) and public.section_enabled(s.org_id,'finance') and s.is_active and public._wf_owner(s.org_id,u.id) and public.section_enabled(s.org_id,'integrations') and public.section_enabled(s.org_id,'wafeq') order by s.id,u.id limit 1;
   merchant:=public._cpay_merchant_setup(own,org,school,0,'save',91301,91302,repeat('Q',72));
   if (merchant->>'revision')::int is distinct from 1 then raise exception 'qa_merchant_rev';end if;
   begin perform public._cpay_merchant_setup(own,org,gen_random_uuid(),0,'save',91304,91302,repeat('Q',72));exception when insufficient_privilege then scope_denied:=true;end;
   if not scope_denied then raise exception 'qa_scope_denial_missing';end if;
   wc:=public._wf_connection_save(own,org,null,jsonb_build_object('name','Isolated trial','auth_method','api_key','environment','live'),trial_secret,null,null);
   select revision into strict rev from public.wf_connections where id=wc and not financial_posting_enabled;
   if (public._wf_secret(wc)->>'api_key') is distinct from trial_secret then raise exception 'qa_cipher_roundtrip';end if;
   apr:=public._wf_read_approve(own,org,wc,rev,null,array['organizations'],clock_timestamp()+interval '1 hour','https://app.kalmalki.com');
   perform public._wf_read_check(own,wc,rev,null,'organizations','manage');
   perform public._wf_read_revoke(own,org,wc);
   begin perform public._wf_read_check(own,wc,rev,null,'organizations','manage'); raise exception 'qa_not_revoked';exception when others then if sqlerrm is distinct from 'read_approval_required' then raise;end if;end;
   if exists(select 1 from public.pg_school_gateways where gateway_id=(merchant->>'id')::uuid) then raise exception 'qa_enrolled'; end if;
   perform set_config('request.jwt.claim.sub',own::text,true);
   update public.wf_connections set wafeq_organization_id='qa-v2',status='connected',last_test_ok=true,last_test_at=now() where id=wc returning revision into rev;
   apr:=public._wf_read_approve(own,org,wc,rev,'qa-v2',array['organization','invoices','payments'],clock_timestamp()+interval '1 hour','https://app.kalmalki.com');
   perform public._wf_sync_set_enabled(own,org,wc,true);
   if public._wf_live_sync_check(own,wc,rev,(apr->>'id')::uuid) is not true then raise exception 'qa_sync'; end if;
   if public._wf_sync_claim()->>'connection' is distinct from wc::text then raise exception 'qa_sync_claim'; end if;
   perform public._wf_sync_set_enabled(own,org,wc,false);
   begin perform public._wf_live_sync_check(own,wc,rev,(apr->>'id')::uuid);raise exception 'qa_not_disabled';exception when others then if sqlerrm<>'automatic_sync_disabled' then raise;end if;end;
   if public._wf_live_dispatch_check(own,org,wc,gen_random_uuid(),rev,null) is not false then raise exception 'qa_unknown_operation';end if;
   select id into yr from public.academic_years where school_id=school limit 1;
   if yr is null then raise exception 'qa_year_missing';end if;
   begin perform public.wf_posting_set(org,wc,true,array[yr],'isolated negative control');raise exception 'qa_school_link';exception when others then if sqlerrm='qa_school_link' then raise;end if;end;
   insert into public.wf_reference(connection_id,resource,external_id,payload) values(wc,'branches','qa-branch','{"id":"qa-branch","is_active":true}');
   perform public._wf_phase1_branch_save(own,org,wc,null,school,'qa-branch',true,'qa-v2');
   perform public.wf_posting_set(org,wc,true,array[yr],'isolated positive control');
   if not exists(select 1 from public.wf_connections where id=wc and financial_posting_enabled) then raise exception 'qa_owner_switch';end if;
   if public._wf_live_dispatch_check(own,org,wc,gen_random_uuid(),rev,null) is not false then raise exception 'qa_wrong_id';end if;
   if public._wf_live_dispatch_check(own,gen_random_uuid(),wc,gen_random_uuid(),rev,null) is not false then raise exception 'qa_wrong_org';end if;
   declare x uuid; y uuid; op uuid; ss jsonb; cl jsonb; src jsonb;
   begin
   insert into public.students(school_id,full_name) values(school,'Synthetic Wafeq') returning id into x;
   insert into public.sf_obligations(student_id,school_id,year_id,term,kind,price_snapshot,original,amount) values(x,school,yr,1,'tuition','{}',51,51) returning id into y;
   begin perform public._wf_p2_authorize(own,org,wc,gen_random_uuid(),'read');raise exception 'qa_unknown_student';exception when insufficient_privilege then if sqlerrm <> 'student_outside_scope' then raise; end if;end;
   update public.wf_school_links set approved=false where connection_id=wc;
   begin perform public._wf_p2_authorize(own,org,wc,x,'read');raise exception 'qa_unlinked_student';exception when insufficient_privilege then if sqlerrm <> 'student_outside_scope' then raise; end if;end;
   update public.wf_school_links set approved=true where connection_id=wc;
   perform public._wf_p2_authorize(own,org,wc,x,'read');
   perform public._wf_p2_read_check(own,org,wc,x,'read',rev,'qa-v2','invoices');
   perform public._wf_document_scopes(own,org,wc,x);
   declare ev uuid; elig jsonb;
   begin
    insert into public.sf_events(org_id,school_id,student_id,action,subject_id) values(org,school,x,'obligation_create',y) returning id into ev;
    insert into public.sf_outbox(event_id,payload) values(ev,'{}'::jsonb) on conflict do nothing;
    elig:=public._wf_live_facts(own,org,wc,5);
    if not (elig->'facts' @> jsonb_build_array(jsonb_build_object('source',y))) then raise exception 'qa_live_fact';end if;
   end;
   src:=public._wf_source(org,'sf_obligations',y);
   insert into public.wf_operations(connection_id,school_id,source_type,source_id,operation,external_id,idempotency_key,request_hash,state,request_payload,source_hash,mapping_snapshot)
     values(wc,school,'sf_obligations',y::text,'invoice.create','qa',gen_random_uuid(),'qa','pending','{"_simulation_blockers":[],"_document_kind":"invoice"}',encode(extensions.digest(src::text,'sha256'),'hex'),public._wf_snapshot(wc,src)) returning id into op;
   cl:=public._wf_fin_claim(own,org,wc,op);
   if public._wf_live_dispatch_check(own,org,wc,op,rev,(cl->>'fence')::bigint) is not true then raise exception 'qa_good_claim';end if;
   if public._wf_live_dispatch_check(own,org,wc,op,rev+1,(cl->>'fence')::bigint) is not false then raise exception 'qa_revision';end if;
   if public._wf_live_dispatch_check(own,org,wc,op,rev,(cl->>'fence')::bigint+1) is not false then raise exception 'qa_lease';end if;
   perform public._wf_read_revoke(own,org,wc);
   if public._wf_live_dispatch_check(own,org,wc,op,rev,(cl->>'fence')::bigint) is not false then raise exception 'qa_revoke';end if;
   perform public._wf_fin_finish(own,org,wc,op,rev,(cl->>'fence')::bigint,'succeeded','synthetic-doc',0);
   if not exists(select 1 from public.wf_operations where id=op and state='unknown' and wafeq_id is null) then raise exception 'qa_unknown_recovery';end if;
   end;
   if exists(select 1 from public.wf_connections where id=wc and (financial_posting_enabled or sync_enabled)) then raise exception 'qa_not_closed';end if;
   if has_function_privilege('authenticated','public._wf_live_dispatch_check(uuid,uuid,uuid,uuid,integer,bigint)','execute') or has_function_privilege('anon','public._wf_live_sync_check(uuid,uuid,integer,uuid)','execute') then raise exception 'qa_bad_grant';end if;
   declare gate uuid:=(merchant->>'id')::uuid; st uuid; ga uuid; ob uuid; req uuid; b jsonb; ng uuid:=gen_random_uuid(); out1 jsonb; out2 jsonb; got boolean; total int;
   begin
   update public.pg_events set created_at=now()-interval '1 minute' where gateway_id=gate and event='cpay_profile_saved';
   perform public._cpay_merchant_setup(own,org,school,1,'probe',null,null,null);
   perform public._cpay_merchant_setup(own,org,school,1,'passed',null,null,null);
   begin perform public._cpay_live_manage(own,gate,org,school,1,'enable',null);raise exception 'qa_unverified_enable';exception when others then if sqlerrm<>'cpay_activation_refused' then raise;end if;end;
   perform public._cpay_live_manage(own,gate,org,school,1,'attest',10001);
   perform public._cpay_live_manage(own,gate,org,school,1,'enable',null);
   insert into public.students(school_id,full_name) values(school,'Isolated QA Student') returning id into st;
   insert into public.guardians(school_id,full_name,user_id,phone,email) values(school,'Isolated QA Guardian',own,'0500000000','guardian@example.invalid') returning id into ga;
   insert into public.student_guardians(school_id,guardian_id,student_id,relationship,can_follow,verified,verified_by,verified_at) values(school,ga,st,'father',true,true,own,now());
   insert into public.sf_obligations(student_id,school_id,year_id,term,kind,price_snapshot,original,amount) values(st,school,yr,1,'tuition','{}',100,100) returning id into ob;
   req:=(public.pg_begin_live(st,ob,null,gen_random_uuid())->>'id')::uuid;
   if req is null then raise exception 'qa_begin';end if;
   begin perform public._cpay_live_checkout(req,gen_random_uuid(),'claim',null,null,null);raise exception 'qa_wrong_actor';exception when others then if sqlerrm<>'cpay_request' then raise;end if;end;
   b:=public._cpay_live_checkout(req,own,'claim',null,null,null);
   begin perform public._cpay_live_checkout(req,own,'claim',null,null,null);raise exception 'qa_replay';exception when others then if sqlerrm<>'cpay_stale' then raise;end if;end;
   perform public._cpay_live_checkout(req,own,'check',(b->>'guid')::uuid,null,null);
   perform public._cpay_live_checkout(req,own,'commit',(b->>'guid')::uuid,10002,'https://checkout.example.invalid/fake');
   begin perform public._cpay_live_result(gate,1,91301,91302,b->>'invoice',ng,repeat('a',64),10002,10003,10,100,99);raise exception 'qa_mismatch';exception when others then if sqlerrm<>'cpay_mismatch' then raise;end if;end;
   out1:=public._cpay_live_result(gate,1,91301,91302,b->>'invoice',ng,repeat('a',64),10002,10003,10,100,100);
   out2:=public._cpay_live_result(gate,1,91301,91302,b->>'invoice',ng,repeat('a',64),10002,10003,10,100,100);
   if out1#>>'{replay,status}' is distinct from 'paid' or out2#>>'{replay,duplicate}' is distinct from 'true' or out1#>>'{replay,collection_id}' is distinct from out2#>>'{replay,collection_id}' then raise exception 'qa_payment_duplicate';end if;
   if (select count(*) from public.sf_allocations where obligation_id=ob and amount=100)<>1 or (public._sf_balance(ob)->>'remaining')::numeric<>0 then raise exception 'qa_reconciliation';end if;
   begin perform public._cpay_live_result(gate,1,91301,91302,b->>'invoice',ng,repeat('b',64),10002,10003,10,100,100);raise exception 'qa_changed_replay';exception when others then if sqlerrm<>'cpay_conflicting_replay' then raise;end if;end;
   out2:=public._cpay_workspace(own,org);
   if out2#>>'{counts,matched}' <> '1' or jsonb_array_length(out2->'notifications') <> 1 or out2#>>'{operations,0,provider_status}' is distinct from 'paid'
     or out2#>>'{operations,0,checkout_url}' is not null or out2#>>'{gateways,0,merchants,0,active}' is distinct from 'true' or out2::text like '%checkout.example.invalid%' or out2::text like '%QQQQQQQQQQQ%' then raise exception 'qa_workspace';end if;
   begin perform public._cpay_workspace(gen_random_uuid(),org);raise exception 'qa_not_owner';exception when insufficient_privilege then null;end;
   perform public._cpay_live_manage(own,gate,org,school,1,'disable',null);
   if exists(select 1 from public.pg_school_gateways where gateway_id=gate) then raise exception 'qa_disable';end if;
   if has_table_privilege('authenticated','public.cpay_live_orders','select') or has_table_privilege('anon','public.cpay_live_notices','insert') or has_function_privilege('authenticated','public._cpay_live_manage(uuid,uuid,uuid,uuid,int,text,bigint)','execute') then raise exception 'qa_cpay_grants';end if;
   end;
  end $trial$;
rollback;
\endif
