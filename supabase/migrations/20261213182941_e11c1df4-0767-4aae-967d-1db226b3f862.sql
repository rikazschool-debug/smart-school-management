create or replace function public._wf_fin_claim(_actor uuid,_org uuid,_connection uuid,_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; o wf_operations; src jsonb; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 if c.financial_posting_enabled is not true or c.environment<>'demo' or c.status<>'connected' then raise exception 'financial_posting_disabled'; end if;
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.state not in ('pending','failed') or o.wafeq_id is not null or (o.next_retry_at is not null and o.next_retry_at>now()) then raise exception 'operation_not_claimable'; end if;
 src:=_wf_source(_org,o.source_type,o.source_id::uuid);
 if o.source_hash is distinct from encode(extensions.digest(src::text,'sha256'),'hex') or o.mapping_snapshot is distinct from _wf_snapshot(_connection,src) then raise exception 'source_or_mapping_changed'; end if;
 if jsonb_array_length(coalesce(o.request_payload->'_simulation_blockers','["unverified"]'::jsonb))<>0 then raise exception 'policy_or_dependency_missing'; end if;
 if exists(select 1 from unnest(o.dependency_ids) d where not exists(select 1 from wf_operations x where x.id=d and x.connection_id=_connection and x.state='succeeded' and x.wafeq_id is not null)) then raise exception 'dependencies_incomplete'; end if;
 update wf_operations set state='processing',fence=fence+1,attempts=attempts+1,lease_owner=_actor::text,lease_until=now()+interval '30 seconds',updated_at=now() where id=o.id returning * into o;
 perform _wf_audit(_org,c.id,_actor,'worker.claim',null,jsonb_build_object('operation_id',o.id,'fence',o.fence,'revision',c.revision),null);
 return jsonb_build_object('id',o.id,'fence',o.fence,'revision',c.revision,'request',o.request_payload,'operation',o.operation,'idempotency_key',o.idempotency_key,'organization',c.wafeq_organization_id,'attempts',o.attempts);
end$$;
create or replace function public._wf_fin_finish(_actor uuid,_org uuid,_connection uuid,_id uuid,_revision integer,_fence bigint,_outcome text,_document text,_retry_seconds integer) returns void language plpgsql security definer set search_path=public as $$declare c wf_connections; o wf_operations; begin
 select * into c from wf_connections where id=_connection for update; perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 select * into o from wf_operations where id=_id and connection_id=_connection for update;
 if o.id is null or o.fence is distinct from _fence or o.state<>'processing' or o.lease_owner is distinct from _actor::text or o.lease_until<clock_timestamp() then raise exception 'worker_fence_changed'; end if;
 if c.revision is distinct from _revision or c.status<>'connected' or c.financial_posting_enabled is not true then _outcome:='unknown'; end if;
 if _outcome not in ('succeeded','retry','unknown','needs_review','dead_letter') or (_outcome='succeeded' and nullif(_document,'') is null) then raise exception 'invalid_worker_outcome'; end if;
 update wf_operations set state=case when _outcome in ('retry','dead_letter') then 'failed' else _outcome end,wafeq_id=case when _outcome='succeeded' then _document else wafeq_id end,next_retry_at=case when _outcome='retry' and attempts<5 then now()+make_interval(secs=>greatest(1,_retry_seconds)) end,last_error=case when _outcome<>'succeeded' then _outcome end,lease_owner=null,lease_until=null,updated_at=now() where id=o.id;
 perform _wf_audit(_org,c.id,_actor,'worker.'||_outcome,null,jsonb_build_object('operation_id',o.id,'fence',_fence,'document',case when _outcome='succeeded' then _document end),null);
end$$;
create or replace function public._wf_fin_recover_expired(_actor uuid,_org uuid,_connection uuid) returns integer language plpgsql security definer set search_path=public as $$declare n int; begin
 perform _wf_connection_authorize(_actor,_org,_connection,'manage');
 update wf_operations set state='unknown',lease_owner=null,lease_until=null,last_error='expired_lease_after_possible_send',updated_at=now() where connection_id=_connection and state='processing' and lease_until<now(); get diagnostics n=row_count;
 if n>0 then perform _wf_audit(_org,_connection,_actor,'worker.expired',null,jsonb_build_object('count',n),null); end if; return n;
end$$;
revoke all on function public._wf_fin_claim(uuid,uuid,uuid,uuid),public._wf_fin_finish(uuid,uuid,uuid,uuid,integer,bigint,text,text,integer),public._wf_fin_recover_expired(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public._wf_fin_claim(uuid,uuid,uuid,uuid),public._wf_fin_finish(uuid,uuid,uuid,uuid,integer,bigint,text,text,integer),public._wf_fin_recover_expired(uuid,uuid,uuid) to service_role;