DO $patch$
DECLARE d text; old text;
BEGIN
 d:=pg_get_functiondef('public._sf_collection_channel()'::regprocedure);
 old:='IF NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) THEN'; if strpos(d,old)=0 then raise exception 'channel authority changed'; end if;
 execute replace(d,old,'IF NOT is_org_owner(x.org_id) AND NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) THEN');
 d:=pg_get_functiondef('public.sf_post_gate(uuid)'::regprocedure);
 old:=' RETURN jsonb_build_object(''ok'', jsonb_array_length(v_iss)=0'; if strpos(d,old)=0 then raise exception 'gate changed'; end if;
 execute replace(d,old,$part$ IF c.status='reversed' THEN v_iss:=v_iss||'["collection_reversed"]'; END IF;
 IF c.method='bank' AND NOT coalesce((_wf_source(c.org_id,'sf_collections',c.id)->>'transfer_approved')::boolean,false) THEN v_iss:=v_iss||'["accountant_approval_required"]'; END IF;
 RETURN jsonb_build_object('ok', jsonb_array_length(v_iss)=0$part$);
 d:=pg_get_functiondef('public._sf_mapping_needs(uuid,uuid)'::regprocedure);
 old:=' ) n'; if strpos(d,old)=0 then raise exception 'needs changed'; end if;
 execute replace(d,old,$part$ union all select distinct 'discount.'||d.id::text,'revenue',d.name||' — حساب الخصم المعتمد'
 from sf_discounts d where d.active and _school=any(d.school_ids) and not exists(select 1 from wf_mappings w where w.connection_id=_connection and w.category='revenue' and w.key='discount.'||d.id::text and w.approved and w.disabled_at is null and w.cancelled_at is null and (w.school_id is null or w.school_id=_school) and nullif(w.value->>'account_id','') is not null)
 ) n$part$);
 d:=pg_get_functiondef('public.wf_readiness(uuid,uuid)'::regprocedure);
 old:='s.is_active and s.kind=''school'' order by s.name'; if strpos(d,old)=0 then raise exception 'school ready changed'; end if;
 d:=replace(d,old,'s.is_active and s.kind=''school'' and exists(select 1 from wf_school_links l where l.connection_id=c.id and l.school_id=s.id and l.cancelled_at is null) order by s.name');
 old:='array[''revenue'',''payment'',''expense'',''discount'']'; if strpos(d,old)=0 then raise exception 'kinds changed'; end if;
 d:=replace(d,old,'array[''revenue'',''payment'',''expense'',''discount'',''receivable'']');
 old:='    select count(*) into n from ('; if strpos(d,old)=0 then raise exception 'customer readiness changed'; end if;
 d:=replace(d,old,$part$    for item in select value from jsonb_array_elements(_sf_mapping_needs(c.id,sch.id)) loop
      if not exists(select 1 from jsonb_array_elements(missing_setup) x where x.value->>'key'=item->>'key' and x.value->>'school_id'=sch.id::text) then
        required:=required+1; missing_setup:=missing_setup||jsonb_build_array(jsonb_build_object('code','mapping','school_id',sch.id,'key',item->>'key','label',item->>'label'));
      end if;
    end loop;
    select count(*) into n from ($part$);
 old:='      union select g.id from public.guardians g where g.school_id=sch.id and exists(select 1 from public.student_guardians sg where sg.guardian_id=g.id and sg.school_id=sch.id and sg.verified)'; if strpos(d,old)=0 then raise exception 'guardian readiness changed'; end if;
 d:=replace(d,old,'');
 old:=') people where not exists('; if strpos(d,old)=0 then raise exception 'people readiness changed'; end if;
 d:=replace(d,old,') people where exists(select 1 from sf_obligations o where o.student_id=people.id) and not exists(select 1 from wf_customer_links cl where cl.connection_id=c.id and cl.party_kind=''student'' and cl.party_id=people.id and cl.status=''linked'') and not exists(');
 execute d;
END $patch$;