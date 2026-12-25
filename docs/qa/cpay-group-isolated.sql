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
  declare yr uuid; own uuid; school uuid; org uuid; merchant jsonb; wc uuid; rev int; apr jsonb; trial_secret text:=gen_random_uuid()::text; s2id uuid; g2 uuid; token uuid;
  begin
   select s.id,s.org_id,u.id into strict school,org,own from public.schools s join public.organizations o on o.id=s.org_id and o.is_active cross join auth.users u where exists(select 1 from public.academic_years aa where aa.school_id=s.id) and public.section_enabled(s.org_id,'finance') and s.is_active and public._wf_owner(s.org_id,u.id) and public.section_enabled(s.org_id,'integrations') and public.section_enabled(s.org_id,'wafeq') and exists(select 1 from schools s2 where s2.id<>s.id and s2.org_id=s.org_id and s2.is_active) order by s.id,u.id limit 1;
   select id into strict s2id from public.schools where org_id=org and id<>school and is_active order by id limit 1;
   select id into strict yr from public.academic_years where school_id=school limit 1;
   perform set_config('request.jwt.claim.sub',own::text,true);
   if has_function_privilege('authenticated','public._cpay_group_admin(uuid,uuid,text,int,bigint,text,uuid,uuid,bigint,int)','execute')
    or has_function_privilege('anon','public._cpay_group_runtime(uuid,uuid,int)','execute')
    or has_table_privilege('authenticated','public.cpay_group_connections','select,insert,update,delete,truncate') then raise exception 'qa_permissions';end if;
   begin perform public._cpay_group_admin(gen_random_uuid(),org,'read',0);raise exception 'qa_foreign_actor';exception when insufficient_privilege then null;end;
   perform public._cpay_group_admin(own,org,'save',0,91302,repeat('C',72));
   begin perform public._cpay_group_admin(own,org,'bind',1,91302,repeat('S',72),null,gen_random_uuid(),91304,0);raise exception 'qa_wrong_school';exception when insufficient_privilege then null;end;
   merchant:=public._cpay_group_admin(own,org,'bind',1,91302,repeat('Q',72),null,school,91301,0);
   g2:=(public._cpay_group_admin(own,org,'bind',1,91302,repeat('M',72),null,s2id,91304,0)->>'id')::uuid;
   if jsonb_array_length(public._cpay_group_admin(own,org,'read',0)->'events')<>1 then raise exception 'qa_audit';end if;
   if g2 is null or g2=(merchant->>'id')::uuid or (select count(*) from public.cpay_group_connections where org_id=org)<>1 then raise exception 'qa_connection_count';end if;
   if exists(select 1 from public.pg_gateways where org_id=org and credential_cipher=repeat('C',72)) then raise exception 'qa_key_copy';end if;
   token:=(public._cpay_group_admin(own,org,'start',1)->>'probe')::uuid;
   begin perform public._cpay_group_admin(own,org,'success',1,null,null,gen_random_uuid());raise exception 'qa_wrong_probe';exception when others then if sqlerrm<>'cpay_stale' then raise;end if;end;
   perform public._cpay_group_admin(own,org,'success',1,null,null,token);
   begin perform public._cpay_group_admin(own,org,'success',1,null,null,token);raise exception 'qa_duplicate_probe';exception when others then if sqlerrm<>'cpay_stale' then raise;end if;end;
   if exists(select 1 from pg_school_gateways where gateway_id in (g2,(merchant->>'id')::uuid)) then raise exception 'qa_probe_enabled';end if;
   declare gate uuid:=(merchant->>'id')::uuid; st uuid; ga uuid; ob uuid; req uuid; b jsonb; ng uuid:=gen_random_uuid(); out1 jsonb; out2 jsonb; got boolean; total int;
   begin
   begin perform public._cpay_live_manage(own,gate,org,school,1,'enable',null);raise exception 'qa_unverified_enable';exception when others then if sqlerrm<>'cpay_activation_refused' then raise;end if;end;
   perform public._cpay_live_manage(own,gate,org,school,1,'attest',10001);
   perform public._cpay_live_manage(own,gate,org,school,1,'enable',null);
   if (select count(*) from pg_school_gateways where org_id=org and gateway_id in (gate,g2))<>1 or exists(select 1 from pg_school_gateways where gateway_id=g2) then raise exception 'qa_sibling_enabled';end if;
   if public._cpay_group_runtime(org,gate,1)->>'cipher' is distinct from repeat('C',72) or public._cpay_group_runtime(gen_random_uuid(),gate,1) is not null or public._cpay_group_runtime(org,g2,1) is not null then raise exception 'qa_runtime';end if;
   begin perform public._cpay_group_admin(own,org,'save',1,91302,repeat('K',72));raise exception 'qa_active_rotation';exception when others then if sqlerrm<>'cpay_in_use' then raise;end if;end;
   begin perform public._cpay_live_manage(own,gate,org,s2id,1,'disable',null);raise exception 'qa_sibling';exception when others then if sqlerrm<>'cpay_stale' then raise;end if;end;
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
   perform public._cpay_live_manage(own,gate,org,school,1,'disable',null);
   begin perform public._cpay_group_admin(own,org,'save',1,91302,repeat('K',72));raise exception 'qa_pending_rotation';exception when others then if sqlerrm<>'cpay_in_use' then raise;end if;end;
   perform public._cpay_live_manage(own,gate,org,school,1,'enable',null);
   begin perform public._cpay_live_result(g2,1,91304,91302,b->>'invoice',ng,repeat('a',64),10002,10003,10,100,100);raise exception 'qa_cross_gateway';exception when others then if sqlerrm<>'cpay_binding' then raise;end if;end;
   begin perform public._cpay_live_result(gate,1,91304,91302,b->>'invoice',ng,repeat('a',64),10002,10003,10,100,100);raise exception 'qa_cross_merchant';exception when others then if sqlerrm<>'cpay_scope' then raise;end if;end;
   out1:=public._cpay_live_result(gate,1,91301,91302,b->>'invoice',ng,repeat('a',64),10002,10003,10,100,100);
   out2:=public._cpay_live_result(gate,1,91301,91302,b->>'invoice',ng,repeat('a',64),10002,10003,10,100,100);
   if out1#>>'{replay,status}' is distinct from 'paid' or out2#>>'{replay,duplicate}' is distinct from 'true' or out1#>>'{replay,collection_id}' is distinct from out2#>>'{replay,collection_id}' then raise exception 'qa_payment_duplicate';end if;
   if (select count(*) from public.sf_allocations where obligation_id=ob and amount=100)<>1 or (public._sf_balance(ob)->>'remaining')::numeric<>0 then raise exception 'qa_reconciliation';end if;
   begin perform public._cpay_live_result(gate,1,91301,91302,b->>'invoice',ng,repeat('b',64),10002,10003,10,100,100);raise exception 'qa_changed_replay';exception when others then if sqlerrm<>'cpay_conflicting_replay' then raise;end if;end;
   out2:=public._cpay_workspace(own,org);
   if out2#>>'{counts,matched}' <> '1' or jsonb_array_length(out2->'notifications') <> 1 or out2#>>'{operations,0,provider_status}' is distinct from 'paid'
     or out2#>>'{operations,0,checkout_url}' is not null or not exists(select 1 from jsonb_array_elements(out2->'gateways') gg where gg->>'id'=gate::text and gg#>>'{merchants,0,active}'='true') or out2::text like '%checkout.example.invalid%' or out2::text like '%QQQQQQQQQQQ%' then raise exception 'qa_workspace';end if;
   begin perform public._cpay_workspace(gen_random_uuid(),org);raise exception 'qa_not_owner';exception when insufficient_privilege then null;end;
   perform public._cpay_live_manage(own,gate,org,school,1,'disable',null);
   if exists(select 1 from public.pg_school_gateways where gateway_id=gate) then raise exception 'qa_disable';end if;
   if not exists(select 1 from public.cpay_group_connections where org_id=org and revision=1 and test_ok) then raise exception 'qa_lost_group';end if;
   perform public._cpay_live_manage(own,g2,org,s2id,1,'attest',10004);
   perform public._cpay_live_manage(own,g2,org,s2id,1,'enable',null);
   if exists(select 1 from public.pg_school_gateways where gateway_id=gate) then raise exception 'qa_isolation';end if;
   perform public._cpay_live_manage(own,g2,org,s2id,1,'disable',null);
   perform public._cpay_group_admin(own,org,'save',1,91302,repeat('K',72));
   if exists(select 1 from public.pg_gateways where id in (gate,g2) and (revision<>2 or last_test_ok or live_verified_revision is not null)) or public._cpay_group_runtime(org,gate,1) is not null then raise exception 'qa_stale'; end if;
   if has_table_privilege('authenticated','public.cpay_live_orders','select') or has_table_privilege('anon','public.cpay_live_notices','insert') or has_function_privilege('authenticated','public._cpay_live_manage(uuid,uuid,uuid,uuid,int,text,bigint)','execute') then raise exception 'qa_cpay_grants';end if;
   end;
  end $trial$;
rollback;
\endif
