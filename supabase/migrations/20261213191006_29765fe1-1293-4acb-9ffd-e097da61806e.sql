create or replace function public._wf_resolve_dependency_json(_value jsonb,_ids jsonb) returns jsonb language plpgsql immutable set search_path=public as $$declare k text; v jsonb; out jsonb; begin
 if _value is null then return null; end if;
 if jsonb_typeof(_value)='object' and _value ? '$wf_dependency' then
  k:=_value->>'$wf_dependency'; if _ids->>k is null then raise exception 'dependency_official_id_missing'; end if;
  return to_jsonb(_ids->>k);
 elsif jsonb_typeof(_value)='object' then
  out:='{}'::jsonb; for k,v in select * from jsonb_each(_value) loop out:=out||jsonb_build_object(k,_wf_resolve_dependency_json(v,_ids)); end loop; return out;
 elsif jsonb_typeof(_value)='array' then
  out:='[]'::jsonb; for v in select value from jsonb_array_elements(_value) loop out:=out||_wf_resolve_dependency_json(v,_ids); end loop; return out;
 end if; return _value;
end$$;
create or replace function public._wf_operation_bind(_actor uuid,_org uuid,_connection uuid,_id uuid,_bindings jsonb) returns void language plpgsql security definer set search_path=public as $$declare o wf_operations; b jsonb; p text; dep uuid; root text; key text; idx text; paths text[]; deps uuid[]; payload jsonb; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage'); select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.state<>'blocked' or o.simulation_state<>'ready' or o.fence<>0 or jsonb_typeof(_bindings)<>'array' or jsonb_array_length(_bindings)>100 then raise exception 'operation_plan_locked'; end if;
 payload:=o.request_payload;
 for b in select value from jsonb_array_elements(_bindings) loop
  p:=b->>'path'; begin dep:=(b->>'dependency')::uuid; exception when others then raise exception 'invalid_dependency_binding'; end;
  if p is null or dep is null or not (p~'^(contact|invoice|bill|credit_note|debit_note|purchase_order|prepayment_invoice)$' or p~'^(invoice_payments|bill_payments|credit_note_payments|debit_note_payments|prepayments)\[(0|[1-9][0-9]{0,2})\]\.(invoice|bill|credit_note|debit_note|prepayment_invoice)$') then raise exception 'dependency_path_not_allowed'; end if;
  if not exists(select 1 from wf_operations x where x.id=dep and x.connection_id=_connection) then raise exception 'dependency_scope_changed'; end if;
  if p~'\[' then root:=split_part(p,'[',1); idx:=substring(p from '\[([0-9]+)\]'); key:=substring(p from '\.([A-Za-z_]+)$'); paths:=array[root,idx,key];
  else paths:=array[p]; end if;
  payload:=jsonb_set(payload,paths,jsonb_build_object('$wf_dependency',dep),true);
 end loop;
 select coalesce(array_agg(distinct (value->>'dependency')::uuid),'{}') into deps from jsonb_array_elements(_bindings);
 if exists(with recursive chain as (select id,dependency_ids from wf_operations where id=any(deps) union select x.id,x.dependency_ids from wf_operations x join chain p on x.id=any(p.dependency_ids)) select 1 from chain where id=_id) then raise exception 'dependency_cycle'; end if;
 update wf_operations set request_payload=jsonb_set(payload,'{_dependency_bindings}',_bindings,true),dependency_ids=deps,request_hash=encode(extensions.digest(jsonb_set(payload,'{_dependency_bindings}',_bindings,true)::text,'sha256'),'hex'),updated_at=now() where id=o.id;
 perform _wf_audit(_org,_connection,_actor,'operation.bound',null,jsonb_build_object('operation',_id,'bindings',_bindings),null);
end$$;
create or replace function public._wf_fin_resolve(_actor uuid,_org uuid,_connection uuid,_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; o wf_operations; ids jsonb; resolved jsonb; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.state not in ('blocked','pending','failed') or o.wafeq_id is not null then raise exception 'operation_not_resolvable'; end if;
 if jsonb_array_length(coalesce(o.request_payload->'_simulation_blockers','["unverified"]'::jsonb))<>0 then raise exception 'policy_or_dependency_missing'; end if;
 select coalesce(jsonb_object_agg(x.id::text,x.wafeq_id),'{}') into ids from wf_operations x where x.id=any(o.dependency_ids) and x.connection_id=_connection and x.state='succeeded' and x.wafeq_id is not null;
 if (select count(*) from wf_operations x where x.id=any(o.dependency_ids) and x.connection_id=_connection and x.state='succeeded' and x.wafeq_id is not null)<>coalesce(array_length(o.dependency_ids,1),0) then raise exception 'dependencies_incomplete'; end if;
 resolved:=_wf_resolve_dependency_json(o.request_payload,ids);
 if resolved::text~'\$wf_dependency' then raise exception 'dependency_official_id_missing'; end if;
 update wf_operations set request_payload=resolved,request_hash=encode(extensions.digest(resolved::text,'sha256'),'hex'),state='pending',updated_at=now() where id=o.id returning request_payload into resolved;
 perform _wf_audit(_org,_connection,_actor,'operation.resolved',null,jsonb_build_object('operation',o.id,'dependency_count',coalesce(array_length(o.dependency_ids,1),0)),null);
 return jsonb_build_object('id',o.id,'state','pending','request',resolved);
end$$;
create or replace function public._wf_webhook_reconcile_claim(_actor uuid,_connection uuid,_revision integer) returns uuid language plpgsql security definer set search_path=public as $$declare c wf_connections; l uuid; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_read_check(_actor,_connection,_revision,c.wafeq_organization_id,'webhooks','manage');
 if c.status<>'connected' or c.webhook_config->>'status'<>'setting_up' then raise exception 'webhook_reconcile_unavailable'; end if;
 begin l:=(c.webhook_config->>'lease')::uuid; exception when others then raise exception 'webhook_reconcile_unavailable'; end;
 if l is null then raise exception 'webhook_reconcile_unavailable'; end if; return l;
end$$;
revoke all on function public._wf_resolve_dependency_json(jsonb,jsonb),public._wf_operation_bind(uuid,uuid,uuid,uuid,jsonb),public._wf_fin_resolve(uuid,uuid,uuid,uuid),public._wf_webhook_reconcile_claim(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public._wf_operation_bind(uuid,uuid,uuid,uuid,jsonb),public._wf_fin_resolve(uuid,uuid,uuid,uuid),public._wf_webhook_reconcile_claim(uuid,uuid,integer) to service_role;