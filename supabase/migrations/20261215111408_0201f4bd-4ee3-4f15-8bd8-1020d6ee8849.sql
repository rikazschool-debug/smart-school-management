CREATE OR REPLACE FUNCTION public._wf_phase1_summary(_actor uuid,_org uuid,_connection uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; school record; kind text; source jsonb; counts jsonb:='{}'; missing jsonb:='[]'; total integer; linked integer; matched boolean;
BEGIN
 perform _wf_guard(_org,_actor,'manage'); perform _wf_connection_authorize(_actor,_org,_connection,'view'); select * into c from wf_connections where id=_connection and org_id=_org;
 foreach kind in array array['service','payment'] loop total:=0; linked:=0;
 for school in select id,name from schools where org_id=_org and is_active loop
 for source in select value from jsonb_array_elements(coalesce(_wf_setup_sources(_actor,_org,c.id,kind,school.id,null)->'items','[]')) loop
 total:=total+1;
 select exists(select 1 from wf_mappings m join wf_reference r on r.connection_id=m.connection_id and r.external_id=case when kind='service' then m.value->>'item_id' else m.value->>'account_id' end and (r.resource=case when kind='service' then 'items' else 'accounts' end or (kind='payment' and r.resource='payment_accounts')) where m.connection_id=c.id and (m.school_id=school.id or m.school_id is null) and (m.key=source->>'key' or (kind='service' and m.key=replace(source->>'key','service.','revenue.'))) and m.approved and m.cancelled_at is null and m.disabled_at is null and m.effective_from<=current_date and (m.effective_to is null or m.effective_to>=current_date) and r.removed_at is null and coalesce(r.payload->>'is_active','true')<>'false' and c.status='connected') into matched;
 if matched then linked:=linked+1; else missing:=missing||jsonb_build_array(jsonb_build_object('kind',kind,'label',source->>'label','school_name',school.name)); end if;
 end loop; end loop; counts:=counts||jsonb_build_object(kind,jsonb_build_object('total',total,'linked',linked)); end loop;
 return jsonb_build_object('counts',counts,'missing',missing,'review',(select count(*) from wf_findings where connection_id=c.id and status in ('open','needs_review')),'organization',c.wafeq_organization_id);
END $$;
REVOKE ALL ON FUNCTION public._wf_phase1_summary(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_phase1_summary(uuid,uuid,uuid) TO service_role;