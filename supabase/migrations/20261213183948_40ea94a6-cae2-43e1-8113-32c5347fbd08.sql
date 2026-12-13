create or replace function public._wf_operation_dependencies(_actor uuid,_org uuid,_connection uuid,_id uuid,_dependencies uuid[],_event uuid default null) returns void language plpgsql security definer set search_path=public as $$declare o wf_operations; d uuid; e sf_events; c wf_connections; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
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
end$$;
revoke all on function public._wf_operation_dependencies(uuid,uuid,uuid,uuid,uuid[],uuid) from public,anon,authenticated;
grant execute on function public._wf_operation_dependencies(uuid,uuid,uuid,uuid,uuid[],uuid) to service_role;