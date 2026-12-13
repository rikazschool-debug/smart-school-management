create or replace function public._wf_stage_journey(_actor uuid,_org uuid,_connection uuid,_nodes jsonb,_event uuid default null) returns jsonb language plpgsql security definer set search_path=public as $$declare n jsonb; ids jsonb:='{}'; v uuid; o wf_operations; deps uuid[]; binds jsonb; b jsonb; plan_hash text; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 perform 1 from wf_connections where id=_connection and org_id=_org for update;
 if jsonb_typeof(_nodes)<>'array' or jsonb_array_length(_nodes)<1 or jsonb_array_length(_nodes)>100 then raise exception 'invalid_journey_nodes'; end if;
 for n in select value from jsonb_array_elements(_nodes) loop
  if coalesce(n->>'key','')='' or ids ? (n->>'key') then raise exception 'duplicate_journey_key'; end if;
  plan_hash:=encode(extensions.digest(n::text,'sha256'),'hex');
  v:=_wf_stage_preview(_actor,_org,_connection,n->>'source_type',(n->>'source_id')::uuid,n->>'source_hash',n->>'operation',(n->'request')||jsonb_build_object('_journey_plan_hash',plan_hash),n->'mapping');
  select * into o from wf_operations where id=v for update;
  if o.request_payload ? '_journey_plan_hash' and o.request_payload->>'_journey_plan_hash' is distinct from plan_hash then raise exception 'journey_plan_changed'; end if;
  ids:=ids||jsonb_build_object(n->>'key',v);
 end loop;
 for n in select value from jsonb_array_elements(_nodes) loop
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
end$$;
revoke all on function public._wf_stage_journey(uuid,uuid,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public._wf_stage_journey(uuid,uuid,uuid,jsonb,uuid) to service_role;