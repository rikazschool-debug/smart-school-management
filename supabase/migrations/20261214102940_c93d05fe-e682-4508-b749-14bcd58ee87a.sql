drop function public.wf_sync_monitor(uuid,uuid);
drop function public.wf_sync_set_enabled(uuid,uuid,boolean);

create or replace function public._wf_sync_monitor(_actor uuid, _org uuid, _connection uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare c wf_connections; q wf_sync_queue; begin
 perform _wf_guard(_org,_actor,'manage');
 select * into c from wf_connections where id=_connection and org_id=_org; if c.id is null then raise exception 'الاتصال غير موجود'; end if;
 select * into q from wf_sync_queue where connection_id=_connection;
 return jsonb_build_object('sync_enabled',c.sync_enabled,'approval_expires_at',c.read_approval->>'expiresAt','last_success_at',(select max(finished_at) from wf_sync_runs where connection_id=c.id and ok),
  'next_attempt_at',case when not c.sync_enabled or q.connection_id is null then null else q.next_attempt_at end,'queue_error',q.last_error,'attempts',coalesce(q.attempts,0),
  'runs',coalesce((select jsonb_agg(to_jsonb(x)-'org_id') from (select * from wf_sync_runs where connection_id=c.id order by started_at desc limit 10) x),'[]'),
  'removed',(select count(*) from wf_reference where connection_id=c.id and removed_at is not null)); end$$;

create or replace function public._wf_sync_set_enabled(_actor uuid, _org uuid, _connection uuid, _enabled boolean)
returns void language plpgsql security definer set search_path=public as $$
declare c wf_connections; begin
 perform _wf_guard(_org,_actor,'manage');
 if not _wf_owner(_org,_actor) then raise exception 'مدير النظام فقط'; end if;
 select * into c from wf_connections where id=_connection and org_id=_org for update; if c.id is null then raise exception 'الاتصال غير موجود'; end if;
 if _enabled and (c.status<>'connected' or c.archived_at is not null) then raise exception 'الاتصال غير متصل'; end if;
 update wf_connections set sync_enabled=_enabled,updated_at=now() where id=c.id;
 if not _enabled then delete from wf_sync_queue where connection_id=c.id and (lease_until is null or lease_until<now()); end if;
 perform _wf_audit(_org,c.id,_actor,case when _enabled then 'sync.enable' else 'sync.disable' end,jsonb_build_object('sync_enabled',c.sync_enabled),jsonb_build_object('sync_enabled',_enabled),null);
end$$;
revoke all on function public._wf_sync_monitor(uuid,uuid,uuid), public._wf_sync_set_enabled(uuid,uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public._wf_sync_monitor(uuid,uuid,uuid), public._wf_sync_set_enabled(uuid,uuid,uuid,boolean) to service_role;