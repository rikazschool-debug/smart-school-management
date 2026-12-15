CREATE OR REPLACE FUNCTION public.wf_phase1_reference(_org uuid,_connection uuid,_resource text,_q text DEFAULT '',_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; result jsonb; total integer;
BEGIN
 perform _wf_guard(_org,auth.uid(),'manage'); perform _wf_connection_authorize(auth.uid(),_org,_connection,'view');
 select * into c from wf_connections where id=_connection and org_id=_org;
 if _resource not in ('organizations','branches','customers','suppliers','items','payment_accounts','accounts','tax_rates','financial_settings') then raise exception 'resource_not_allowed'; end if;
 select count(*) into total from wf_reference r where r.connection_id=c.id and r.resource=_resource and r.removed_at is null and coalesce(r.payload->>'is_active','true')<>'false' and (coalesce(_q,'')='' or concat(r.payload->'name',r.payload->>'name_ar',r.payload->>'name_en',r.payload->>'sku',r.payload->>'account_code') ilike '%'||left(_q,120)||'%');
 select coalesce(jsonb_agg(x.item),'[]') into result from (select jsonb_build_object('external_id',r.external_id,'resource',r.resource,'name',r.payload->'name','name_ar',r.payload->>'name_ar','name_en',r.payload->>'name_en','sku',r.payload->>'sku','account_code',r.payload->>'account_code','synced_at',r.synced_at) item from wf_reference r where r.connection_id=c.id and r.resource=_resource and r.removed_at is null and coalesce(r.payload->>'is_active','true')<>'false' and (coalesce(_q,'')='' or concat(r.payload->'name',r.payload->>'name_ar',r.payload->>'name_en',r.payload->>'sku',r.payload->>'account_code') ilike '%'||left(_q,120)||'%') order by r.external_id limit 50 offset greatest(0,least(coalesce(_offset,0),1000000))) x;
 return jsonb_build_object('items',result,'total',total,'organization',c.wafeq_organization_id);
END $$;
REVOKE ALL ON FUNCTION public.wf_phase1_reference(uuid,uuid,text,text,integer) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.wf_phase1_reference(uuid,uuid,text,text,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.wf_phase1_summary(_org uuid,_connection uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; school record; kind text; source jsonb; counts jsonb:='{}'; missing jsonb:='[]'; total integer; linked integer; matched boolean;
BEGIN
 perform _wf_guard(_org,auth.uid(),'manage'); perform _wf_connection_authorize(auth.uid(),_org,_connection,'view'); select * into c from wf_connections where id=_connection and org_id=_org;
 foreach kind in array array['service','payment'] loop
 total:=0; linked:=0;
 for school in select id,name from schools where org_id=_org and is_active loop
 for source in select value from jsonb_array_elements(coalesce(_wf_setup_sources(auth.uid(),_org,c.id,kind,school.id,null)->'items','[]')) loop
 total:=total+1;
 select exists(select 1 from wf_mappings m join wf_reference r on r.connection_id=m.connection_id and r.external_id=case when kind='service' then m.value->>'item_id' else m.value->>'account_id' end and r.resource=case when kind='service' then 'items' else 'accounts' end where m.connection_id=c.id and m.school_id=school.id and m.key=source->>'key' and m.approved and m.cancelled_at is null and m.disabled_at is null and m.effective_from<=current_date and (m.effective_to is null or m.effective_to>=current_date) and r.removed_at is null and coalesce(r.payload->>'is_active','true')<>'false' and c.status='connected') into matched;
 if matched then linked:=linked+1; else missing:=missing||jsonb_build_array(jsonb_build_object('kind',kind,'label',source->>'label','school_name',school.name)); end if;
 end loop; end loop;
 counts:=counts||jsonb_build_object(kind,jsonb_build_object('total',total,'linked',linked));
 end loop;
 return jsonb_build_object('counts',counts,'missing',missing,'review', (select count(*) from wf_findings where connection_id=c.id and status in ('open','needs_review')),'organization',c.wafeq_organization_id);
END $$;
REVOKE ALL ON FUNCTION public.wf_phase1_summary(uuid,uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.wf_phase1_summary(uuid,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.wf_phase1_branch_save(_org uuid,_connection uuid,_id uuid,_school uuid,_branch text,_approved boolean,_organization text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; old wf_school_links;
BEGIN
 perform _wf_guard(_org,auth.uid(),'manage');
 select * into c from wf_connections where id=_connection and org_id=_org for update;
 if c.id is null or c.status<>'connected' or c.last_test_ok is distinct from true or c.wafeq_organization_id is null or c.wafeq_organization_id is distinct from _organization then raise exception 'connection_organization_changed'; end if;
 if not exists(select 1 from wf_reference where connection_id=c.id and resource='branches' and external_id=_branch and removed_at is null and coalesce(payload->>'is_active','true')<>'false') then raise exception 'branch_unavailable'; end if;
 if _id is not null then
 select * into old from wf_school_links where id=_id for update;
 if old.id is null or old.connection_id<>c.id or old.school_id<>_school or old.cancelled_at is not null then raise exception 'historical_link_mismatch'; end if;
 end if;
 return wf_school_link_save(_org,_id,jsonb_build_object('connection_id',c.id,'school_id',_school,'branch_id',_branch,'approved',coalesce(_approved,false),'cost_center_id',old.cost_center_id,'effective_from',coalesce(old.effective_from,current_date),'effective_to',old.effective_to));
END $$;
REVOKE ALL ON FUNCTION public.wf_phase1_branch_save(uuid,uuid,uuid,uuid,text,boolean,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.wf_phase1_branch_save(uuid,uuid,uuid,uuid,text,boolean,text) TO authenticated;