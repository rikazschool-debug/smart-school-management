alter table public.wf_reference add column if not exists removed_at timestamptz;

create table if not exists public.wf_sync_runs(
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null,
  org_id uuid not null,
  trigger text not null default 'manual',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  stats jsonb not null default '{}'::jsonb,
  error text
);
grant all on public.wf_sync_runs to service_role;
alter table public.wf_sync_runs enable row level security;
create index if not exists wf_sync_runs_conn on public.wf_sync_runs(connection_id, started_at desc);

-- Per-row upsert returning what happened, so counts come from the database itself.
create or replace function public._wf_reference_sync(_actor uuid, _connection uuid, _resource text, _rows jsonb, _checkpoint timestamptz)
returns integer language plpgsql security definer set search_path=public as $$
declare c wf_connections; r jsonb; n integer:=0; begin
 select * into c from wf_connections where id=_connection; perform _wf_connection_authorize(_actor,c.org_id,_connection,'sync');
 if _resource not in ('organizations','branches','accounts','bank_accounts','payment_accounts','cost_centers','tax_rates','customers','suppliers','items','financial_settings','invoices','payments','credit_notes','debit_notes','bills','expenses','purchase_orders','manual_journals') or jsonb_typeof(_rows)<>'array' then raise exception 'مورد غير صالح'; end if;
 for r in select value from jsonb_array_elements(_rows) loop
  if nullif(r->>'id','') is null then raise exception 'معرف مطلوب'; end if;
  insert into wf_reference(connection_id,resource,external_id,payload,source_modified_at) values(_connection,_resource,r->>'id',r,nullif(r->>'modified_ts','')::timestamptz)
  on conflict(connection_id,resource,external_id) do update set payload=excluded.payload,source_modified_at=excluded.source_modified_at,synced_at=now(),removed_at=null
   where wf_reference.removed_at is not null or wf_reference.source_modified_at is null or (excluded.source_modified_at is not null and excluded.source_modified_at>=wf_reference.source_modified_at);
  n:=n+1;
 end loop;
 insert into wf_checkpoints(connection_id,resource,high_water_mark,last_success_at,status) values(_connection,_resource,_checkpoint,now(),'succeeded')
 on conflict(connection_id,resource) do update set high_water_mark=greatest(wf_checkpoints.high_water_mark,excluded.high_water_mark),last_success_at=now(),status='succeeded',updated_at=now();
 update wf_connections set last_sync_at=now(),last_sync_ok=true where id=_connection; return n; end$$;

-- Snapshot of stored references (id + modified + removed) for counting new/updated/unchanged.
create or replace function public._wf_reference_snapshot(_connection uuid, _resource text)
returns jsonb language sql stable security definer set search_path=public as $$
 select coalesce(jsonb_object_agg(external_id, jsonb_build_object('m',source_modified_at,'h',md5(payload::text),'r',removed_at is not null)),'{}') from wf_reference where connection_id=_connection and resource=_resource $$;

-- After a complete (unwindowed) read, mark rows Wafeq no longer returns; restore returned ones. Never deletes.
create or replace function public._wf_reference_mark_removed(_connection uuid, _resource text, _ids text[])
returns integer language plpgsql security definer set search_path=public as $$
declare n integer; begin
 if _ids is null then raise exception 'ids_required'; end if;
 update wf_reference set removed_at=now() where connection_id=_connection and resource=_resource and removed_at is null and not (external_id = any(_ids));
 get diagnostics n = row_count; return n; end$$;

create or replace function public._wf_sync_run_start(_connection uuid, _trigger text)
returns uuid language plpgsql security definer set search_path=public as $$
declare i uuid; o uuid; begin select org_id into o from wf_connections where id=_connection; if o is null then raise exception 'connection_missing'; end if;
 insert into wf_sync_runs(connection_id,org_id,trigger) values(_connection,o,left(coalesce(_trigger,'manual'),20)) returning id into i; return i; end$$;

create or replace function public._wf_sync_run_finish(_run uuid, _ok boolean, _stats jsonb, _error text)
returns void language plpgsql security definer set search_path=public as $$
declare r wf_sync_runs; fails integer; owner uuid; begin
 update wf_sync_runs set finished_at=now(),ok=_ok,stats=coalesce(_stats,'{}'),error=left(_error,300) where id=_run returning * into r;
 if r.id is null then return; end if;
 update wf_connections set last_sync_at=now(),last_sync_ok=_ok,last_sync_error=case when _ok then null else left(_error,250) end where id=r.connection_id;
 if not _ok then
  select count(*) into fails from (select ok from wf_sync_runs where connection_id=r.connection_id and finished_at is not null order by started_at desc limit 3) x where ok is false;
  if fails>=3 then
   for owner in select m.user_id from memberships m where m.org_id=r.org_id and m.role='org_owner' and m.active loop
    perform _notify(owner,null,'wafeq','تعذّرت مزامنة وافق','فشلت المزامنة التلقائية ثلاث مرات متتالية؛ راجع لوحة المزامنة.','/app/finance?v=wafeq','wf-sync-fail-'||r.connection_id||'-'||to_char(now(),'YYYYMMDD'));
   end loop;
  end if;
 end if; end$$;

revoke all on function public._wf_reference_snapshot(uuid,text), public._wf_reference_mark_removed(uuid,text,text[]), public._wf_sync_run_start(uuid,text), public._wf_sync_run_finish(uuid,boolean,jsonb,text) from public, anon, authenticated;
grant execute on function public._wf_reference_snapshot(uuid,text), public._wf_reference_mark_removed(uuid,text,text[]), public._wf_sync_run_start(uuid,text), public._wf_sync_run_finish(uuid,boolean,jsonb,text) to service_role;

-- Monitor: owner-only read of the sync status of one connection.
create or replace function public.wf_sync_monitor(_org uuid, _connection uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare c wf_connections; q wf_sync_queue; begin
 perform _wf_guard(_org,auth.uid(),'manage');
 select * into c from wf_connections where id=_connection and org_id=_org; if c.id is null then raise exception 'الاتصال غير موجود'; end if;
 select * into q from wf_sync_queue where connection_id=_connection;
 return jsonb_build_object('sync_enabled',c.sync_enabled,'approval_expires_at',c.read_approval->>'expiresAt','last_success_at',(select max(finished_at) from wf_sync_runs where connection_id=c.id and ok),
  'next_attempt_at',case when not c.sync_enabled then null when q.connection_id is null then null else q.next_attempt_at end,'queue_error',q.last_error,'attempts',coalesce(q.attempts,0),
  'runs',coalesce((select jsonb_agg(to_jsonb(x)-'org_id') from (select * from wf_sync_runs where connection_id=c.id order by started_at desc limit 10) x),'[]'),
  'removed',(select count(*) from wf_reference where connection_id=c.id and removed_at is not null)); end$$;
revoke all on function public.wf_sync_monitor(uuid,uuid) from public, anon; grant execute on function public.wf_sync_monitor(uuid,uuid) to authenticated, service_role;

-- Owner switch for automatic sync (audited).
create or replace function public.wf_sync_set_enabled(_org uuid, _connection uuid, _enabled boolean)
returns void language plpgsql security definer set search_path=public as $$
declare c wf_connections; begin
 perform _wf_guard(_org,auth.uid(),'manage');
 if not _wf_owner(_org,auth.uid()) then raise exception 'مدير النظام فقط'; end if;
 select * into c from wf_connections where id=_connection and org_id=_org for update; if c.id is null then raise exception 'الاتصال غير موجود'; end if;
 if _enabled and (c.status<>'connected' or c.archived_at is not null) then raise exception 'الاتصال غير متصل'; end if;
 update wf_connections set sync_enabled=_enabled,updated_at=now() where id=c.id;
 if not _enabled then delete from wf_sync_queue where connection_id=c.id and (lease_until is null or lease_until<now()); end if;
 perform _wf_audit(_org,c.id,auth.uid(),case when _enabled then 'sync.enable' else 'sync.disable' end,jsonb_build_object('sync_enabled',c.sync_enabled),jsonb_build_object('sync_enabled',_enabled),null);
end$$;
revoke all on function public.wf_sync_set_enabled(uuid,uuid,boolean) from public, anon; grant execute on function public.wf_sync_set_enabled(uuid,uuid,boolean) to authenticated, service_role;

-- 10-minute cadence; warn owner a day before read approval ends.
create or replace function public._wf_sync_schedule() returns integer language plpgsql security definer set search_path=public as $$
declare c wf_connections; n integer:=0; owner uuid; begin
 for c in select * from wf_connections where sync_enabled and status='connected' and read_approval is not null and (read_approval->>'expiresAt')::timestamptz>now() loop
  if not exists(select 1 from wf_sync_queue q where q.connection_id=c.id and (q.last_success_at>now()-interval '10 minutes' or q.next_attempt_at>now() or q.lease_until>now())) then
   if _wf_sync_request(c.id,'periodic') then n:=n+1; end if;
  end if;
  if (c.read_approval->>'expiresAt')::timestamptz < now()+interval '24 hours' then
   for owner in select m.user_id from memberships m where m.org_id=c.org_id and m.role='org_owner' and m.active loop
    perform _notify(owner,null,'wafeq','تصريح قراءة وافق ينتهي قريبًا','جدّد تصريح القراءة حتى تستمر المزامنة التلقائية.','/app/finance?v=wafeq','wf-approval-exp-'||c.id||'-'||(c.read_approval->>'id'));
   end loop;
  end if;
 end loop; return n; end$$;

create or replace function public._wf_sync_finish(_connection uuid, _lease uuid, _ok boolean, _error text)
returns void language plpgsql security definer set search_path=public as $$
declare q wf_sync_queue; c wf_connections; begin
 select * into q from wf_sync_queue where connection_id=_connection for update; select * into c from wf_connections where id=_connection;
 if q.connection_id is null or q.lease is distinct from _lease then raise exception 'sync_fence_changed'; end if;
 if _ok and c.sync_enabled then update wf_sync_queue set lease=null,lease_until=null,last_success_at=now(),last_error=null,next_attempt_at=now()+interval '10 minutes',attempts=0 where connection_id=_connection;
 elsif _ok then delete from wf_sync_queue where connection_id=_connection;
 else update wf_sync_queue set lease=null,lease_until=null,last_error=left(coalesce(_error,'sync_failed'),250),next_attempt_at=case when attempts>=8 then 'infinity'::timestamptz else now()+make_interval(secs=>least(3600,60*attempts)) end where connection_id=_connection; end if;
 perform _wf_audit(c.org_id,c.id,q.actor,case when _ok then 'sync.completed' else 'sync.deferred' end,null,jsonb_build_object('reason',q.reason,'attempts',q.attempts,'error',case when not _ok then left(coalesce(_error,'sync_failed'),250) end),null);
end$$;

-- Read approval may last up to 30 days by owner policy (was 24 hours).
do $$ declare d text; begin
 d:=pg_get_functiondef('public._wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text)'::regprocedure);
 if position('interval ''24 hours''' in d)=0 then raise exception 'read_approve_body_changed'; end if;
 execute replace(d,'interval ''24 hours''','interval ''30 days''');
 d:=pg_get_functiondef('public.wf_details'::regproc);
 if position('from wf_reference where connection_id=c.id order by' in d)=0 then raise exception 'wf_details_body_changed'; end if;
 execute replace(d,'from wf_reference where connection_id=c.id order by','from wf_reference where connection_id=c.id and removed_at is null order by');
end $$;