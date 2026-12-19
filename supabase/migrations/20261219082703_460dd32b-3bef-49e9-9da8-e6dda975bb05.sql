CREATE OR REPLACE FUNCTION public._wf_stage_journey(_actor uuid,_org uuid,_connection uuid,_nodes jsonb,_event uuid DEFAULT NULL::uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE n jsonb; ids jsonb:='{}'; v uuid; o wf_operations; deps uuid[]; binds jsonb; b jsonb; plan_hash text; src jsonb; reused jsonb:='{}'; supplier_count integer;
BEGIN
 perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 perform 1 from wf_connections where id=_connection and org_id=_org for share;
 if jsonb_typeof(_nodes)<>'array' or jsonb_array_length(_nodes)<1 or jsonb_array_length(_nodes)>100 then raise exception 'invalid_journey_nodes'; end if;
 for n in select value from jsonb_array_elements(_nodes) loop
  if coalesce(n->>'key','')='' or ids ? (n->>'key') then raise exception 'duplicate_journey_key'; end if;
  if n->>'source_type'='pc_expenses' and n->>'operation'='contact.create' then
   src:=_wf_source(_org,'pc_expenses',(n->>'source_id')::uuid);
   if encode(extensions.digest(src::text,'sha256'),'hex') is distinct from n->>'source_hash' or n->'mapping' is distinct from _wf_snapshot(_connection,src) or not _wf_school_allowed(_org,_actor,(src->>'school_id')::uuid,'view') then raise exception 'supplier_source_changed'; end if;
   if nullif(src->>'supplier_id','') is not null then
    select count(*) into supplier_count from wf_operations x where x.connection_id=_connection and x.school_id=(src->>'school_id')::uuid and x.operation='contact.create' and x.source_type='pc_expenses' and x.source_snapshot->>'supplier_id'=src->>'supplier_id';
    if supplier_count>1 then raise exception 'supplier_contact_ambiguous'; end if;
    select * into o from wf_operations x where x.connection_id=_connection and x.school_id=(src->>'school_id')::uuid and x.operation='contact.create' and x.source_type='pc_expenses' and x.source_snapshot->>'supplier_id'=src->>'supplier_id';
    if o.id is null then
     perform pg_advisory_xact_lock(hashtextextended('wf-supplier:'||_connection||':'||coalesce(src->>'school_id','')||':'||src->>'supplier_id',0));
     select count(*) into supplier_count from wf_operations x where x.connection_id=_connection and x.school_id=(src->>'school_id')::uuid and x.operation='contact.create' and x.source_type='pc_expenses' and x.source_snapshot->>'supplier_id'=src->>'supplier_id';
     if supplier_count>1 then raise exception 'supplier_contact_ambiguous'; end if;
     select * into o from wf_operations x where x.connection_id=_connection and x.school_id=(src->>'school_id')::uuid and x.operation='contact.create' and x.source_type='pc_expenses' and x.source_snapshot->>'supplier_id'=src->>'supplier_id';
    end if;
    if o.id is not null then
     if o.request_payload->>'name' is distinct from n->'request'->>'name' then raise exception 'supplier_contact_metadata_changed'; end if;
     ids:=ids||jsonb_build_object(n->>'key',o.id);reused:=reused||jsonb_build_object(n->>'key',true);continue;
    end if;
   end if;
  end if;
  plan_hash:=encode(extensions.digest(n::text,'sha256'),'hex');
  v:=_wf_stage_preview(_actor,_org,_connection,n->>'source_type',(n->>'source_id')::uuid,n->>'source_hash',n->>'operation',(n->'request')||jsonb_build_object('_journey_plan_hash',plan_hash),n->'mapping');
  select * into o from wf_operations where id=v for update;
  if o.request_payload ? '_journey_plan_hash' and o.request_payload->>'_journey_plan_hash' is distinct from plan_hash then raise exception 'journey_plan_changed'; end if;
  ids:=ids||jsonb_build_object(n->>'key',v);
 end loop;
 for n in select value from jsonb_array_elements(_nodes) loop
  if reused ? (n->>'key') then continue; end if;
  v:=(ids->>(n->>'key'))::uuid; select * into o from wf_operations where id=v for update;
  select coalesce(array_agg(distinct (ids->>value)::uuid),'{}') into deps from jsonb_array_elements_text(coalesce(n->'dependencies','[]'));
  if array_position(deps,null) is not null then raise exception 'missing_journey_dependency'; end if;
  binds:='[]'; for b in select value from jsonb_array_elements(coalesce(n->'bindings','[]')) loop
   if not ids ? (b->>'dependency') then raise exception 'missing_journey_binding'; end if;
   binds:=binds||jsonb_build_array(jsonb_build_object('path',b->>'path','dependency',ids->>(b->>'dependency')));
  end loop;
  if o.fence>0 or o.simulation_state<>'ready' then
   if o.dependency_ids @> deps and deps @> o.dependency_ids then continue; end if;
   raise exception 'claimed_journey_changed';
  end if;
  if jsonb_array_length(binds)>0 then perform _wf_operation_bind(_actor,_org,_connection,v,binds); end if;
  perform _wf_operation_dependencies(_actor,_org,_connection,v,deps,case when n=(_nodes->(jsonb_array_length(_nodes)-1)) then _event else null end);
 end loop;
 return ids;
END
$function$;

CREATE OR REPLACE FUNCTION public._wf_operation_dependencies(_actor uuid,_org uuid,_connection uuid,_id uuid,_dependencies uuid[],_event uuid DEFAULT NULL::uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE o wf_operations; d uuid; e sf_events;
BEGIN
 perform 1 from wf_connections where id=_connection and org_id=_org for share;
 perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.state<>'blocked' or o.simulation_state<>'ready' or o.fence<>0 then raise exception 'operation_plan_locked'; end if;
 if cardinality(_dependencies)>100 or _dependencies is null or _id=any(_dependencies) or array_position(_dependencies,null) is not null then raise exception 'invalid_dependencies'; end if;
 foreach d in array _dependencies loop
  if not exists(select 1 from wf_operations x where x.id=d and x.connection_id=_connection and x.school_id is not distinct from o.school_id) then raise exception 'dependency_scope_changed'; end if;
  if exists(with recursive chain as (select id,dependency_ids from wf_operations where id=d union select x.id,x.dependency_ids from wf_operations x join chain p on x.id=any(p.dependency_ids)) select 1 from chain where id=_id) then raise exception 'dependency_cycle'; end if;
 end loop;
 if _event is not null then
  select * into e from sf_events where id=_event and org_id=_org;
  if e.id is null or not exists(select 1 from sf_outbox where event_id=e.id) or (e.action='collection_record' and (o.source_type<>'sf_collections' or o.source_id<>e.subject_id::text)) or (e.action='obligation_create' and (o.source_type<>'sf_obligations' or o.source_id<>e.subject_id::text)) or e.action not in ('collection_record','obligation_create','transfer_approved') then raise exception 'outbox_fact_mismatch'; end if;
  if e.action='transfer_approved' and not exists(select 1 from sf_pending_transfers t where t.id=e.subject_id and t.collection_id::text=o.source_id and t.status='approved' and o.source_type='sf_collections') then raise exception 'outbox_transfer_mismatch'; end if;
  if o.outbox_event_id is not null and o.outbox_event_id is distinct from _event then
   perform _wf_audit(_org,_connection,_actor,'outbox.deduplicated',null,jsonb_build_object('event',_event,'operation',_id),null);
  else update wf_operations set outbox_event_id=_event where id=_id; end if;
 end if;
 update wf_operations set dependency_ids=_dependencies,updated_at=now() where id=_id;
 perform _wf_audit(_org,_connection,_actor,'operation.dependencies',null,jsonb_build_object('operation',_id,'dependencies',to_jsonb(_dependencies),'event',_event),null);
END
$function$;

DO $migration$
DECLARE body text;
BEGIN
 SELECT pg_get_functiondef('public._wf_stage_preview(uuid,uuid,uuid,text,uuid,text,text,jsonb,jsonb)'::regprocedure) INTO body;
 IF position('begin perform _wf_connection_authorize(_actor,_org,_connection,''manage''); src:=' in body)=0 THEN RAISE EXCEPTION 'stage_preview_guard_not_found'; END IF;
 body:=replace(body,'begin perform _wf_connection_authorize(_actor,_org,_connection,''manage''); src:=','begin perform _wf_connection_authorize(_actor,_org,_connection,''manage''); perform 1 from wf_connections where id=_connection and org_id=_org for share; src:=');
 EXECUTE body;
END
$migration$;

REVOKE ALL ON FUNCTION public._wf_stage_journey(uuid,uuid,uuid,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_stage_journey(uuid,uuid,uuid,jsonb,uuid) TO service_role;
REVOKE ALL ON FUNCTION public._wf_operation_dependencies(uuid,uuid,uuid,uuid,uuid[],uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_operation_dependencies(uuid,uuid,uuid,uuid,uuid[],uuid) TO service_role;
REVOKE ALL ON FUNCTION public._wf_stage_preview(uuid,uuid,uuid,text,uuid,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_stage_preview(uuid,uuid,uuid,text,uuid,text,text,jsonb,jsonb) TO service_role;