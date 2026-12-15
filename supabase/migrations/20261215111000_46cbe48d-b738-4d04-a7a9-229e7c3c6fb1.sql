REVOKE EXECUTE ON FUNCTION public.wf_phase1_reference(uuid,uuid,text,text,integer),public.wf_phase1_summary(uuid,uuid),public.wf_phase1_branch_save(uuid,uuid,uuid,uuid,text,boolean,text) FROM authenticated;
CREATE FUNCTION public._wf_phase1_reference(_actor uuid,_org uuid,_connection uuid,_resource text,_q text DEFAULT '',_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; result jsonb; total integer;
BEGIN
 perform _wf_guard(_org,_actor,'manage'); perform _wf_connection_authorize(_actor,_org,_connection,'view'); select * into c from wf_connections where id=_connection and org_id=_org;
 if _resource not in ('organizations','branches','customers','suppliers','items','payment_accounts','accounts','tax_rates','financial_settings') then raise exception 'resource_not_allowed'; end if;
 select count(*) into total from wf_reference r where r.connection_id=c.id and r.resource=_resource and r.removed_at is null and coalesce(r.payload->>'is_active','true')<>'false' and (coalesce(_q,'')='' or concat(r.payload->'name',r.payload->>'name_ar',r.payload->>'name_en',r.payload->>'sku',r.payload->>'account_code') ilike '%'||left(_q,120)||'%');
 select coalesce(jsonb_agg(x.item),'[]') into result from (select jsonb_build_object('external_id',r.external_id,'resource',r.resource,'name',r.payload->'name','name_ar',r.payload->>'name_ar','name_en',r.payload->>'name_en','sku',r.payload->>'sku','account_code',r.payload->>'account_code','synced_at',r.synced_at) item from wf_reference r where r.connection_id=c.id and r.resource=_resource and r.removed_at is null and coalesce(r.payload->>'is_active','true')<>'false' and (coalesce(_q,'')='' or concat(r.payload->'name',r.payload->>'name_ar',r.payload->>'name_en',r.payload->>'sku',r.payload->>'account_code') ilike '%'||left(_q,120)||'%') order by r.external_id limit 50 offset greatest(0,least(coalesce(_offset,0),1000000))) x;
 return jsonb_build_object('items',result,'total',total,'organization',c.wafeq_organization_id);
END $$;
CREATE FUNCTION public._wf_phase1_summary(_actor uuid,_org uuid,_connection uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; school record; kind text; source jsonb; counts jsonb:='{}'; missing jsonb:='[]'; total integer; linked integer; matched boolean;
BEGIN
 perform _wf_guard(_org,_actor,'manage'); perform _wf_connection_authorize(_actor,_org,_connection,'view'); select * into c from wf_connections where id=_connection and org_id=_org;
 foreach kind in array array['service','payment'] loop total:=0; linked:=0;
 for school in select id,name from schools where org_id=_org and is_active loop
 for source in select value from jsonb_array_elements(coalesce(_wf_setup_sources(_actor,_org,c.id,kind,school.id,null)->'items','[]')) loop
 total:=total+1;
 select exists(select 1 from wf_mappings m join wf_reference r on r.connection_id=m.connection_id and r.external_id=case when kind='service' then m.value->>'item_id' else m.value->>'account_id' end and r.resource=case when kind='service' then 'items' else 'accounts' end where m.connection_id=c.id and m.school_id=school.id and m.key=source->>'key' and m.approved and m.cancelled_at is null and m.disabled_at is null and m.effective_from<=current_date and (m.effective_to is null or m.effective_to>=current_date) and r.removed_at is null and coalesce(r.payload->>'is_active','true')<>'false' and c.status='connected') into matched;
 if matched then linked:=linked+1; else missing:=missing||jsonb_build_array(jsonb_build_object('kind',kind,'label',source->>'label','school_name',school.name)); end if;
 end loop; end loop; counts:=counts||jsonb_build_object(kind,jsonb_build_object('total',total,'linked',linked)); end loop;
 return jsonb_build_object('counts',counts,'missing',missing,'review',(select count(*) from wf_findings where connection_id=c.id and status in ('open','needs_review')),'organization',c.wafeq_organization_id);
END $$;
CREATE FUNCTION public._wf_phase1_branch_save(_actor uuid,_org uuid,_connection uuid,_id uuid,_school uuid,_branch text,_approved boolean,_organization text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; old wf_school_links; v uuid;
BEGIN
 perform _wf_guard(_org,_actor,'manage');
 select * into c from wf_connections where id=_connection and org_id=_org for update;
 if c.id is null or c.status<>'connected' or c.last_test_ok is distinct from true or c.wafeq_organization_id is null or c.wafeq_organization_id is distinct from _organization then raise exception 'connection_organization_changed'; end if;
 if not exists(select 1 from schools where id=_school and org_id=_org and is_active) then raise exception 'school_out_of_scope'; end if;
 if not exists(select 1 from wf_reference where connection_id=c.id and resource='branches' and external_id=_branch and removed_at is null and coalesce(payload->>'is_active','true')<>'false') then raise exception 'branch_unavailable'; end if;
 if _id is not null then select * into old from wf_school_links where id=_id for update;
 if old.id is null or old.connection_id<>c.id or old.school_id<>_school or old.cancelled_at is not null then raise exception 'historical_link_mismatch'; end if; end if;
 if exists(select 1 from wf_school_links l join wf_connections lc on lc.id=l.connection_id where lc.org_id=_org and l.school_id=_school and l.cancelled_at is null and l.id is distinct from _id and daterange(l.effective_from,l.effective_to,'[]')&&daterange(coalesce(old.effective_from,current_date),old.effective_to,'[]')) then raise exception 'active_link_conflict'; end if;
 if _id is null then insert into wf_school_links(connection_id,school_id,branch_id,approved,created_by) values(c.id,_school,_branch,coalesce(_approved,false),_actor) returning id into v;
 else update wf_school_links set branch_id=_branch,approved=coalesce(_approved,false),updated_at=now() where id=_id returning id into v; end if;
 perform _wf_audit(_org,c.id,_actor,'school_link.save',to_jsonb(old),jsonb_build_object('school_id',_school,'branch_id',_branch,'approved',_approved),null);
 return v;
END $$;
REVOKE ALL ON FUNCTION public._wf_phase1_reference(uuid,uuid,uuid,text,text,integer),public._wf_phase1_summary(uuid,uuid,uuid),public._wf_phase1_branch_save(uuid,uuid,uuid,uuid,uuid,text,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_phase1_reference(uuid,uuid,uuid,text,text,integer),public._wf_phase1_summary(uuid,uuid,uuid),public._wf_phase1_branch_save(uuid,uuid,uuid,uuid,uuid,text,boolean,text) TO service_role;