create table public.wf_sync_queue(
 connection_id uuid primary key references public.wf_connections(id) on delete cascade,
 org_id uuid not null references public.organizations(id) on delete cascade,
 actor uuid not null, reason text not null default 'manual', requested_at timestamptz not null default now(),
 next_attempt_at timestamptz not null default now(), attempts integer not null default 0,
 lease uuid, lease_until timestamptz, last_error text, last_run_at timestamptz, last_success_at timestamptz
);
grant all on public.wf_sync_queue to service_role; alter table public.wf_sync_queue enable row level security;
create index wf_sync_queue_due on public.wf_sync_queue(next_attempt_at,requested_at) where lease is null;
alter table public.wf_webhook_events drop constraint wf_webhook_events_state_check;
alter table public.wf_webhook_events add constraint wf_webhook_events_state_check check(state in ('received','reading','processed','ignored','needs_review','failed'));
create or replace function public._wf_denied(_actor uuid,_org uuid,_connection uuid,_action text,_code text) returns void language plpgsql security definer set search_path=public as $$begin
 if _actor is null or _action is null or _action!~'^[a-z.]+$' then return; end if;
 insert into wf_audit(org_id,connection_id,actor,action,after_data) select _org,_connection,_actor,'request.denied',jsonb_build_object('call',left(_action,80),'code',left(coalesce(_code,'denied'),80)) where exists(select 1 from wf_connections where id=_connection and org_id=_org);
end$$;
create or replace function public._wf_sync_request(_connection uuid,_reason text) returns boolean language plpgsql security definer set search_path=public as $$declare c wf_connections; a jsonb; actor uuid; begin
 select * into c from wf_connections where id=_connection for update; if c.id is null or c.status<>'connected' or c.read_approval is null then return false; end if;
 a:=_wf_read_check((c.read_approval->>'approvedBy')::uuid,_connection,c.revision,c.wafeq_organization_id,'organization','manage'); actor:=(a->>'approvedBy')::uuid;
 insert into wf_sync_queue(connection_id,org_id,actor,reason) values(c.id,c.org_id,actor,left(coalesce(_reason,'event'),40))
 on conflict(connection_id) do update set next_attempt_at=least(wf_sync_queue.next_attempt_at,now()),reason=left(coalesce(_reason,'event'),40),last_error=null;
 return true;
end$$;
create or replace function public._wf_sync_schedule() returns integer language plpgsql security definer set search_path=public as $$declare c wf_connections; n integer:=0; begin
 for c in select * from wf_connections where sync_enabled and status='connected' and read_approval is not null and (read_approval->>'expiresAt')::timestamptz>now() loop
  if not exists(select 1 from wf_sync_queue q where q.connection_id=c.id and (q.last_success_at>now()-interval '1 hour' or q.next_attempt_at>now() or q.lease_until>now())) then
   if _wf_sync_request(c.id,'periodic') then n:=n+1; end if;
  end if;
 end loop; return n;
end$$;
create or replace function public._wf_sync_claim() returns jsonb language plpgsql security definer set search_path=public as $$declare q wf_sync_queue; c wf_connections; a jsonb; l uuid; resources text[]; begin
 select q0.* into q from wf_sync_queue q0 join wf_connections c0 on c0.id=q0.connection_id where q0.next_attempt_at<=now() and q0.attempts<8 and (q0.lease_until is null or q0.lease_until<now()) and c0.status='connected' order by q0.requested_at for update of q0 skip locked limit 1;
 if q.connection_id is null then return null; end if; select * into c from wf_connections where id=q.connection_id for update;
 a:=_wf_read_check((c.read_approval->>'approvedBy')::uuid,c.id,c.revision,c.wafeq_organization_id,'organization','manage');
 select coalesce(array_agg(x), '{}') into resources from jsonb_array_elements_text(a->'resources') x where x in ('organization','branches','accounts','bankAccounts','paymentAccounts','costCenters','taxRates','customers','suppliers','items','financial_settings','invoices','payments','creditNotes','debitNotes','bills','expenses','purchaseOrders','journals');
 l:=gen_random_uuid(); update wf_sync_queue set lease=l,lease_until=now()+interval '2 minutes',attempts=attempts+1,last_run_at=now(),actor=(a->>'approvedBy')::uuid where connection_id=q.connection_id;
 return jsonb_build_object('connection',c.id,'org',c.org_id,'actor',(a->>'approvedBy')::uuid,'revision',c.revision,'approval',a->>'id','resources',to_jsonb(resources),'lease',l,'attempts',q.attempts+1);
end$$;
create or replace function public._wf_sync_finish(_connection uuid,_lease uuid,_ok boolean,_error text) returns void language plpgsql security definer set search_path=public as $$declare q wf_sync_queue; c wf_connections; begin
 select * into q from wf_sync_queue where connection_id=_connection for update; select * into c from wf_connections where id=_connection;
 if q.connection_id is null or q.lease is distinct from _lease then raise exception 'sync_fence_changed'; end if;
 if _ok and c.sync_enabled then update wf_sync_queue set lease=null,lease_until=null,last_success_at=now(),last_error=null,next_attempt_at=now()+interval '1 hour',attempts=0 where connection_id=_connection;
 elsif _ok then delete from wf_sync_queue where connection_id=_connection;
 else update wf_sync_queue set lease=null,lease_until=null,last_error=left(coalesce(_error,'sync_failed'),250),next_attempt_at=case when attempts>=8 then null else now()+make_interval(secs=>least(3600,60*attempts)) end where connection_id=_connection; end if;
 perform _wf_audit(c.org_id,c.id,q.actor,case when _ok then 'sync.completed' else 'sync.deferred' end,null,jsonb_build_object('reason',q.reason,'attempts',q.attempts,'error',case when not _ok then left(coalesce(_error,'sync_failed'),250) end),null);
end$$;
create or replace function public._wf_event_claim(_actor uuid,_org uuid,_connection uuid,_revision integer,_approval_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare c wf_connections; e wf_webhook_events; a jsonb; begin
 select * into c from wf_connections where id=_connection for update; a:=_wf_read_check(_actor,_connection,_revision,c.wafeq_organization_id,'organization','manage');
 if a->>'id' is distinct from _approval_id::text or _approval_id is null then raise exception 'event_read_approval_changed'; end if;
 select * into e from wf_webhook_events where connection_id=_connection and ((state in('received','needs_review')) or (state='reading' and processed_at<now()-interval '10 minutes')) and attempts<8 order by received_at for update skip locked limit 1;
 if e.id is null then return null; end if; update wf_webhook_events set state='reading',processed_at=now(),attempts=attempts+1 where id=e.id;
 return jsonb_build_object('event_id',e.event_id,'event_type',e.event_type,'organization_id',e.organization_id,'payload',e.payload);
end$$;
create or replace function public._au_worker_kick() returns void language plpgsql security definer set search_path=public as $$declare u text; s text; begin
 perform _wf_sync_schedule();
 if not exists(select 1 from au_files x where x.status='pending' or (x.status='rendering' and x.claimed_at<now()-interval '10 minutes')) and not exists(select 1 from wf_sync_queue where next_attempt_at<=now() and attempts<8 and (lease_until is null or lease_until<now())) then return; end if;
 select decrypted_secret into u from vault.decrypted_secrets where name='rikaz_au_worker_url'; select decrypted_secret into s from vault.decrypted_secrets where name='rikaz_au_worker_secret';
 if u is null or s is null or u!~'^https://[a-zA-Z0-9.-]+/api/internal/automation/worker$' then return; end if;
 perform net.http_post(url:=u,headers:=jsonb_build_object('Authorization','Bearer '||s,'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=120000);
exception when others then null; end$$;
revoke all on function public._wf_denied(uuid,uuid,uuid,text,text),public._wf_sync_request(uuid,text),public._wf_sync_schedule(),public._wf_sync_claim(),public._wf_sync_finish(uuid,uuid,boolean,text),public._wf_event_claim(uuid,uuid,uuid,integer,uuid) from public,anon,authenticated;
grant execute on function public._wf_denied(uuid,uuid,uuid,text,text),public._wf_sync_request(uuid,text),public._wf_sync_schedule(),public._wf_sync_claim(),public._wf_sync_finish(uuid,uuid,boolean,text),public._wf_event_claim(uuid,uuid,uuid,integer,uuid) to service_role;