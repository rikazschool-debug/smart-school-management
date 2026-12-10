-- Adopt the already-installed cloud sync schema without touching its rows or replacing newer functions.
-- Empty databases install the reviewed phase-8.7 authority; catch-up runs afterwards via prerequisites.
DO $foundation$
DECLARE present_count integer; expected jsonb := $expect$[{"identity":"public.bank_sync_alerts.code","type":"text","notnull":true},{"identity":"public.bank_sync_alerts.connection_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_alerts.created_at","type":"timestamp with time zone","notnull":true},{"identity":"public.bank_sync_alerts.dedupe_key","type":"text","notnull":true},{"identity":"public.bank_sync_alerts.id","type":"bigint","notnull":true},{"identity":"public.bank_sync_alerts.kind","type":"text","notnull":true},{"identity":"public.bank_sync_alerts.org_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_events.action","type":"text","notnull":true},{"identity":"public.bank_sync_events.code","type":"text","notnull":false},{"identity":"public.bank_sync_events.counts","type":"jsonb","notnull":true},{"identity":"public.bank_sync_events.id","type":"bigint","notnull":true},{"identity":"public.bank_sync_events.job_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_events.occurred_at","type":"timestamp with time zone","notnull":true},{"identity":"public.bank_sync_events.org_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_jobs.account_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_jobs.actor","type":"uuid","notnull":false},{"identity":"public.bank_sync_jobs.attempt","type":"integer","notnull":true},{"identity":"public.bank_sync_jobs.config_revision","type":"integer","notnull":true},{"identity":"public.bank_sync_jobs.connection_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_jobs.created_at","type":"timestamp with time zone","notnull":true},{"identity":"public.bank_sync_jobs.created_count","type":"integer","notnull":true},{"identity":"public.bank_sync_jobs.cursor","type":"text","notnull":false},{"identity":"public.bank_sync_jobs.duplicate_count","type":"integer","notnull":true},{"identity":"public.bank_sync_jobs.environment","type":"text","notnull":true},{"identity":"public.bank_sync_jobs.error_code","type":"text","notnull":false},{"identity":"public.bank_sync_jobs.from_date","type":"date","notnull":true},{"identity":"public.bank_sync_jobs.id","type":"uuid","notnull":true},{"identity":"public.bank_sync_jobs.lease_token","type":"uuid","notnull":false},{"identity":"public.bank_sync_jobs.lease_until","type":"timestamp with time zone","notnull":false},{"identity":"public.bank_sync_jobs.next_attempt_at","type":"timestamp with time zone","notnull":true},{"identity":"public.bank_sync_jobs.org_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_jobs.origin","type":"text","notnull":true},{"identity":"public.bank_sync_jobs.page_no","type":"integer","notnull":true},{"identity":"public.bank_sync_jobs.received","type":"integer","notnull":true},{"identity":"public.bank_sync_jobs.review_count","type":"integer","notnull":true},{"identity":"public.bank_sync_jobs.state","type":"text","notnull":true},{"identity":"public.bank_sync_jobs.to_date","type":"date","notnull":true},{"identity":"public.bank_sync_jobs.updated_at","type":"timestamp with time zone","notnull":true},{"identity":"public.bank_sync_mock_fixtures.account_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_mock_fixtures.connection_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_mock_fixtures.delay_ms","type":"integer","notnull":true},{"identity":"public.bank_sync_mock_fixtures.fail_attempts","type":"integer","notnull":true},{"identity":"public.bank_sync_mock_fixtures.failure_code","type":"text","notnull":false},{"identity":"public.bank_sync_mock_fixtures.page_size","type":"integer","notnull":true},{"identity":"public.bank_sync_mock_fixtures.transactions","type":"jsonb","notnull":true},{"identity":"public.bank_sync_schedules.certificate_warning_days","type":"integer","notnull":true},{"identity":"public.bank_sync_schedules.connection_id","type":"uuid","notnull":true},{"identity":"public.bank_sync_schedules.coverage_start","type":"date","notnull":true},{"identity":"public.bank_sync_schedules.enabled","type":"boolean","notnull":true},{"identity":"public.bank_sync_schedules.interval_minutes","type":"integer","notnull":true},{"identity":"public.bank_sync_schedules.next_run_at","type":"timestamp with time zone","notnull":true},{"identity":"public.bank_sync_schedules.updated_at","type":"timestamp with time zone","notnull":true},{"identity":"public.bank_sync_schedules.updated_by","type":"uuid","notnull":false}]$expect$::jsonb; actual jsonb;
BEGIN
 SELECT count(*) INTO present_count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relname=ANY(ARRAY['bank_sync_schedules','bank_sync_jobs','bank_sync_events','bank_sync_alerts','bank_sync_mock_fixtures']);
 IF present_count NOT IN(0,5) THEN RAISE EXCEPTION 'bank_sync:partial_foundation_requires_review'; END IF;
 IF present_count=5 THEN
  SELECT jsonb_agg(jsonb_build_object('identity','public.'||c.relname||'.'||a.attname,'type',format_type(a.atttypid,a.atttypmod),'notnull',a.attnotnull) ORDER BY c.relname,a.attname) INTO actual FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid WHERE n.nspname='public' AND c.relname=ANY(ARRAY['bank_sync_schedules','bank_sync_jobs','bank_sync_events','bank_sync_alerts','bank_sync_mock_fixtures']) AND a.attnum>0 AND NOT a.attisdropped AND NOT(c.relname='bank_sync_schedules' AND a.attname='coverage_start');
  IF (SELECT jsonb_agg(e ORDER BY e->>'identity') FROM jsonb_array_elements(actual)e) IS DISTINCT FROM (SELECT jsonb_agg(e ORDER BY e->>'identity')FROM jsonb_array_elements(expected)e WHERE e->>'identity'<>'public.bank_sync_schedules.coverage_start') THEN RAISE EXCEPTION 'bank_sync:foundation_column_drift'; END IF;
  IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY(ARRAY['bank_sync_schedules','bank_sync_jobs','bank_sync_events','bank_sync_alerts','bank_sync_mock_fixtures']) AND NOT c.relrowsecurity) OR to_regclass('public.bank_sync_one_live_account') IS NULL OR to_regprocedure('public._bank_sync_commit(uuid,uuid,integer,jsonb,text)') IS NULL THEN RAISE EXCEPTION 'bank_sync:foundation_security_drift'; END IF;
  RETURN;
 END IF;
 -- db/banking-phase87-sync.sql SHA-256 9261ae94e79671b7bad4726df4044765ff35343434449150d498ea838ef8fa82
 EXECUTE $part0$create table public.bank_sync_schedules (
 connection_id uuid primary key references public.bank_connections(id), enabled boolean not null default false,
 interval_minutes integer not null default 60 check(interval_minutes between 1 and 1440), next_run_at timestamptz not null default now(),
 certificate_warning_days integer not null default 30 check(certificate_warning_days between 1 and 365), updated_by uuid, updated_at timestamptz not null default now()
);
grant all on public.bank_sync_schedules to service_role;
revoke all on public.bank_sync_schedules from public,anon,authenticated;
alter table public.bank_sync_schedules enable row level security;
create table public.bank_sync_jobs (
 id uuid primary key default gen_random_uuid(), connection_id uuid not null references public.bank_connections(id), account_id uuid not null references public.bank_accounts(id),
 org_id uuid not null references public.organizations(id), environment text not null check(environment in ('test','production')),
 origin text not null check(origin in ('manual','scheduled')), actor uuid, config_revision integer not null,
 from_date date not null, to_date date not null, cursor text, page_no integer not null default 0,
 state text not null default 'queued' check(state in ('queued','running','retry','paused','completed','failed')),
 attempt integer not null default 0, next_attempt_at timestamptz not null default now(), lease_token uuid, lease_until timestamptz,
 received integer not null default 0, created_count integer not null default 0, duplicate_count integer not null default 0, review_count integer not null default 0,
 error_code text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check(to_date>=from_date)
);
grant all on public.bank_sync_jobs to service_role;
revoke all on public.bank_sync_jobs from public,anon,authenticated;
alter table public.bank_sync_jobs enable row level security;
-- This is global per account + environment, not just per connection: two connections cannot fetch one account concurrently.
create unique index bank_sync_one_live_account on public.bank_sync_jobs(account_id,environment) where state in ('queued','running','retry','paused');
create index bank_sync_due on public.bank_sync_jobs(environment,next_attempt_at) where state in ('queued','retry','running');
create table public.bank_sync_events (
 id bigint generated always as identity primary key, job_id uuid not null references public.bank_sync_jobs(id), org_id uuid not null,
 action text not null, code text, counts jsonb not null default '{}', occurred_at timestamptz not null default now()
);
grant all on public.bank_sync_events to service_role;
revoke all on public.bank_sync_events from public,anon,authenticated;
grant usage,select on sequence public.bank_sync_events_id_seq to service_role;
revoke all on sequence public.bank_sync_events_id_seq from public,anon,authenticated;
alter table public.bank_sync_events enable row level security;
create trigger bank_sync_events_immutable before update or delete on public.bank_sync_events for each row execute function public._bank_nodelete_trg();
create table public.bank_sync_alerts (
 id bigint generated always as identity primary key, connection_id uuid not null references public.bank_connections(id), org_id uuid not null,
 kind text not null, code text not null, dedupe_key text not null, created_at timestamptz not null default now(), unique(connection_id,dedupe_key)
);
grant all on public.bank_sync_alerts to service_role;
revoke all on public.bank_sync_alerts from public,anon,authenticated;
grant usage,select on sequence public.bank_sync_alerts_id_seq to service_role;
revoke all on sequence public.bank_sync_alerts_id_seq from public,anon,authenticated;
alter table public.bank_sync_alerts enable row level security;
create trigger bank_sync_alerts_immutable before update or delete on public.bank_sync_alerts for each row execute function public._bank_nodelete_trg();
-- Fixtures are installed explicitly by the test harness, never by an app page. No real account can use them.
create table public.bank_sync_mock_fixtures (
 connection_id uuid not null references public.bank_connections(id), account_id uuid not null references public.bank_accounts(id),
 transactions jsonb not null default '[]', page_size integer not null default 2 check(page_size between 1 and 500),
 failure_code text check(failure_code in ('unavailable','rate_limited','auth_failed','invalid_payload')), fail_attempts integer not null default 0, delay_ms integer not null default 0 check(delay_ms between 0 and 5000),
 primary key(connection_id,account_id)
);
grant all on public.bank_sync_mock_fixtures to service_role;
revoke all on public.bank_sync_mock_fixtures from public,anon,authenticated;
alter table public.bank_sync_mock_fixtures enable row level security;

create function public._bank_sync_allowed(_conn uuid,_account uuid,_environment text) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from bank_connections c join bank_connection_accounts ca on ca.connection_id=c.id join bank_accounts a on a.id=ca.account_id
 join organizations o on o.id=c.org_id join schools s on s.id=a.school_id join banks b on b.id=c.bank_id
 where c.id=_conn and a.id=_account and c.environment=_environment and c.org_id=a.org_id and c.bank_id=a.bank_id
 and c.enabled and c.suspended_at is null and c.status='active' and c.tested_revision=c.config_revision and c.last_test_ok
 and cardinality(_bank_conn_missing(c))=0 and a.is_active and o.is_active and s.is_active
 and (_environment<>'test' or (b.code='MOCK' and a.is_synthetic)) and not _bank_halted())
$$;
create function public.bank_sync_request(_conn uuid,_account uuid,_from date,_to date) returns uuid language plpgsql security definer set search_path=public as $$
declare c bank_connections; j uuid; begin
 perform _bank_owner_guard(_bank_conn_org(_conn)); select * into c from bank_connections where id=_conn for share;
 if _from is null or _to is null or _to<_from or _to-_from>93 then raise exception 'bank_sync:invalid_window' using errcode='22023'; end if;
 if not _bank_sync_allowed(_conn,_account,c.environment) then raise exception 'bank_sync:connection_refused' using errcode='42501'; end if;
 insert into bank_sync_jobs(connection_id,account_id,org_id,environment,origin,actor,config_revision,from_date,to_date)
 values(_conn,_account,c.org_id,c.environment,'manual',auth.uid(),c.config_revision,_from,_to) on conflict do nothing returning id into j;
 if j is null then raise exception 'bank_sync:already_running' using errcode='55000'; end if;
 insert into bank_sync_events(job_id,org_id,action) values(j,c.org_id,'requested'); return j;
end $$;
create function public.bank_sync_schedule_save(_conn uuid,_enabled boolean,_minutes integer default 60,_warning_days integer default 30) returns void language plpgsql security definer set search_path=public as $$
begin perform _bank_owner_guard(_bank_conn_org(_conn));
 if _enabled and (_bank_halted() or exists(select 1 from bank_connections where id=_conn and (not enabled or suspended_at is not null))) then raise exception 'bank_sync:connection_refused' using errcode='42501'; end if;
 insert into bank_sync_schedules(connection_id,enabled,interval_minutes,certificate_warning_days,updated_by) values(_conn,_enabled,_minutes,_warning_days,auth.uid())
 on conflict(connection_id) do update set enabled=excluded.enabled,interval_minutes=excluded.interval_minutes,certificate_warning_days=excluded.certificate_warning_days,updated_by=excluded.updated_by,updated_at=now();
 insert into bank_events(org_id,entity,entity_id,action,actor,after_data) values(_bank_conn_org(_conn),'bank_sync_schedules',_conn,'sync_schedule_save',auth.uid(),jsonb_build_object('enabled',_enabled,'minutes',_minutes,'warning_days',_warning_days));
end $$;
create function public.bank_sync_resume(_job uuid) returns void language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; begin select * into j from bank_sync_jobs where id=_job for update; perform _bank_owner_guard(j.org_id);
 if j.state not in ('paused','failed') or not _bank_sync_allowed(j.connection_id,j.account_id,j.environment) then raise exception 'bank_sync:resume_refused' using errcode='42501'; end if;
 if exists(select 1 from bank_connections where id=j.connection_id and config_revision<>j.config_revision) then raise exception 'bank_sync:settings_changed' using errcode='42501'; end if;
 update bank_sync_jobs set state='queued',attempt=0,error_code=null,next_attempt_at=now(),lease_token=null,lease_until=null,updated_at=now() where id=j.id;
 insert into bank_sync_events(job_id,org_id,action) values(j.id,j.org_id,'owner_resume');
 insert into bank_events(org_id,entity,entity_id,action,actor) values(j.org_id,'bank_sync_jobs',j.id,'sync_resume',auth.uid());
end $$;
create function public._bank_sync_tick(_environment text) returns integer language plpgsql security definer set search_path=public as $$
declare s record; a record; j uuid; n integer:=0; begin
 if _environment not in ('test','production') then raise exception 'bank_sync:environment_refused'; end if;
 -- No production scheduler is activated by this task. Production remains fail-closed.
 if _environment='production' or _bank_halted() then return 0; end if;
 for s in select sc.*,c.org_id,c.environment,c.config_revision from bank_sync_schedules sc join bank_connections c on c.id=sc.connection_id
 where sc.enabled and sc.next_run_at<=now() and c.environment=_environment order by sc.next_run_at limit 100 for update of sc skip locked loop
 for a in select ca.account_id from bank_connection_accounts ca where ca.connection_id=s.connection_id loop
 if _bank_sync_allowed(s.connection_id,a.account_id,_environment) then
 j:=null; insert into bank_sync_jobs(connection_id,account_id,org_id,environment,origin,config_revision,from_date,to_date)
 values(s.connection_id,a.account_id,s.org_id,_environment,'scheduled',s.config_revision,current_date-7,current_date) on conflict do nothing returning id into j;
 if j is not null then n:=n+1; insert into bank_sync_events(job_id,org_id,action) values(j,s.org_id,'scheduled'); end if;
 end if; end loop;
 update bank_sync_schedules set next_run_at=now()+make_interval(mins=>s.interval_minutes) where connection_id=s.connection_id;
 end loop;
 insert into bank_sync_alerts(connection_id,org_id,kind,code,dedupe_key)
 select c.id,c.org_id,'certificate','certificate_expiring','cert:'||c.cert_fingerprint||':'||c.cert_expires_at from bank_connections c
 join organizations org on org.id=c.org_id and org.is_active
 left join bank_sync_schedules warn on warn.connection_id=c.id
 where c.environment=_environment and c.cert_expires_at is not null and c.cert_expires_at<=current_date+coalesce(warn.certificate_warning_days,30) and c.cert_fingerprint is not null
 on conflict do nothing; return n;
end $$;
create function public._bank_sync_claim(_environment text,_job uuid default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; token uuid:=gen_random_uuid(); begin
 if _environment<>'test' then return null; end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('bank-sync-global-stop',0));
 if _bank_halted() then return null; end if;
 select * into j from bank_sync_jobs where environment=_environment and (_job is null or id=_job)
 and ((state in ('queued','retry') and next_attempt_at<=now()) or (state='running' and lease_until<=now()))
 order by created_at limit 1 for update skip locked;
 if j.id is null then return null; end if;
 if not _bank_sync_allowed(j.connection_id,j.account_id,j.environment) or exists(select 1 from bank_connections where id=j.connection_id and config_revision<>j.config_revision) then
 update bank_sync_jobs set state='paused',error_code='connection_paused',lease_token=null,lease_until=null where id=j.id;
 insert into bank_sync_events(job_id,org_id,action,code) values(j.id,j.org_id,'paused','connection_paused'); return null; end if;
 if j.attempt>=5 then
 update bank_sync_jobs set state='failed',error_code='attempts_exhausted',lease_token=null,lease_until=null where id=j.id;
 insert into bank_sync_events(job_id,org_id,action,code) values(j.id,j.org_id,'failed','attempts_exhausted');
 insert into bank_sync_alerts(connection_id,org_id,kind,code,dedupe_key) values(j.connection_id,j.org_id,'failure','attempts_exhausted',j.id||':exhausted') on conflict do nothing; return null; end if;
 update bank_sync_jobs set state='running',lease_token=token,lease_until=now()+interval '30 seconds',attempt=attempt+1,updated_at=now() where id=j.id returning * into j;
 insert into bank_sync_events(job_id,org_id,action,counts) values(j.id,j.org_id,'claimed',jsonb_build_object('attempt',j.attempt,'page',j.page_no));
 return to_jsonb(j);
end $$;
create function public._bank_sync_runtime(_job uuid,_lease uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; c bank_connections; a bank_accounts; code text; begin
 select * into j from bank_sync_jobs where id=_job and lease_token=_lease and state='running' and lease_until>now();
 if j.id is null then raise exception 'bank_sync:lease_lost' using errcode='55000'; end if;
 select * into c from bank_connections where id=j.connection_id; select * into a from bank_accounts where id=j.account_id;
 if not _bank_sync_allowed(c.id,a.id,j.environment) or c.config_revision<>j.config_revision then raise exception 'bank_sync:paused' using errcode='55000'; end if;
 select b.code into code from banks b where b.id=c.bank_id;
 return jsonb_build_object('job',to_jsonb(j),'iban',a.iban,'bank_code',code,'currency',a.currency,
 'runtime',jsonb_build_object('connectionId',c.id,'bankCode',code,'kind',c.kind,'environment',c.environment,'authMethod',c.auth_method,'mtlsRequired',c.mtls_required,
 'apiUrl',c.api_url,'tokenUrl',c.token_url,'sftpHost',c.sftp_host,'sftpPort',c.sftp_port,'scopes',c.scopes,'certExpiresAt',c.cert_expires_at,'missing',to_jsonb(_bank_conn_missing(c)),
 'secrets',(select coalesce(jsonb_object_agg(s.kind,d.decrypted_secret),'{}') from bank_connection_secrets s join vault.decrypted_secrets d on d.id=s.vault_id where s.connection_id=c.id)),
 'fixture',case when code='MOCK' and j.environment='test' and a.is_synthetic then (select to_jsonb(f)-'connection_id'-'account_id' from bank_sync_mock_fixtures f where f.connection_id=c.id and f.account_id=a.id) end);
end $$;
create function public._bank_sync_commit(_job uuid,_lease uuid,_page integer,_txns jsonb,_next text) returns jsonb language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; c bank_connections; a bank_accounts; t jsonb; p jsonb; res jsonb; rev uuid; nn integer:=0; nd integer:=0; nr integer:=0; begin
 perform pg_advisory_xact_lock_shared(hashtextextended('bank-sync-global-stop',0));
 select * into j from bank_sync_jobs where id=_job;
 select * into c from bank_connections where id=j.connection_id for update;
 select * into j from bank_sync_jobs where id=_job for update;
 if j.state<>'running' or j.lease_token is distinct from _lease or j.lease_until<=now() or j.page_no<>_page then raise exception 'bank_sync:lease_lost' using errcode='55000'; end if;
 select * into a from bank_accounts where id=j.account_id for share;
 if not _bank_sync_allowed(c.id,a.id,j.environment) or c.config_revision<>j.config_revision then raise exception 'bank_sync:paused' using errcode='55000'; end if;
 if jsonb_typeof(_txns)<>'array' or jsonb_array_length(_txns)>500 or length(coalesce(_next,''))>4096 or (_next is not null and _next is not distinct from j.cursor) then raise exception 'bank_sync:invalid_payload' using errcode='22023'; end if;
 for t in select value from jsonb_array_elements(_txns) loop
 if jsonb_typeof(t)<>'object' or t#>>'{account,iban}' is distinct from a.iban or t->>'currency' is distinct from a.currency
 or coalesce(t->>'direction','') not in ('in','out','reversal','return') or coalesce(t->>'amount','')!~'^[0-9]{1,12}(\.[0-9]{1,2})?$' or (t->>'amount')::numeric<=0 then raise exception 'bank_sync:invalid_payload' using errcode='22023'; end if;
 rev:=null; if t->>'direction' in ('reversal','return') then select id into rev from bank_transactions where account_id=a.id and bank_txn_id=t->>'reversal_of_bank_txn_id' and direction in ('in','out');
 if rev is null then raise exception 'bank_sync:reversal_unknown' using errcode='22023'; end if; end if;
 p:=(t-'account'-'raw'-'source'-'source_key'-'reversal_of_bank_txn_id')||jsonb_build_object('source',case when j.environment='test' then 'mock' else 'api' end,
 'source_key','sync:'||j.id||':'||j.page_no||':'||(nn+nd),'reversal_of',rev,'raw',jsonb_build_object('channel','sync','connection',c.id,'job',j.id,'page',j.page_no));
 res:=_bank_txn_ingest(a.id,p); if coalesce((res->>'duplicate')::boolean,false) then nd:=nd+1; else nn:=nn+1; end if;
 if coalesce((res->>'review')::boolean,false) or exists(select 1 from bank_transactions x where x.id=(res->>'id')::uuid and x.needs_review) then nr:=nr+1; end if;
 end loop;
 update bank_sync_jobs set cursor=_next,page_no=page_no+1,state=case when _next is null then 'completed' else 'queued' end,attempt=0,error_code=null,
 received=received+jsonb_array_length(_txns),created_count=created_count+nn,duplicate_count=duplicate_count+nd,review_count=review_count+nr,
 lease_token=null,lease_until=null,next_attempt_at=now(),updated_at=now() where id=j.id;
 insert into bank_sync_events(job_id,org_id,action,counts) values(j.id,j.org_id,case when _next is null then 'completed' else 'page_saved' end,jsonb_build_object('received',jsonb_array_length(_txns),'created',nn,'duplicates',nd,'review',nr,'page',j.page_no));
 perform set_config('rikaz.bank_action','sync_commit',true);
 update bank_connections set last_attempt_at=now(),last_success_at=case when _next is null then now() else last_success_at end,last_error_code=null where id=c.id;
 return jsonb_build_object('job',j.id,'state',case when _next is null then 'completed' else 'queued' end,'received',jsonb_array_length(_txns),'created',nn,'duplicates',nd,'review',nr);
end $$;
create function public._bank_sync_fail(_job uuid,_lease uuid,_code text,_retryable boolean) returns text language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; st text; code text; wait_s integer; begin
 select * into j from bank_sync_jobs where id=_job;
 perform 1 from bank_connections where id=j.connection_id for update;
 select * into j from bank_sync_jobs where id=_job for update;
 if j.state<>'running' or j.lease_token is distinct from _lease or j.lease_until<=now() then return 'lease_lost'; end if;
 code:=case when _code in ('unavailable','rate_limited','auth_failed','invalid_payload','certificate_rejected','paused','not_configured','settings_changed') then _code else 'worker_error' end;
 st:=case when code='paused' then 'paused' when _retryable and code in ('unavailable','rate_limited') and j.attempt<5 then 'retry' else 'failed' end;
 wait_s:=least(900,30*power(2,greatest(0,j.attempt-1))::integer)+floor(random()*10)::integer;
 update bank_sync_jobs set state=st,error_code=code,lease_token=null,lease_until=null,next_attempt_at=now()+make_interval(secs=>wait_s),updated_at=now() where id=j.id;
 insert into bank_sync_events(job_id,org_id,action,code,counts) values(j.id,j.org_id,st,code,jsonb_build_object('attempt',j.attempt,'retry_after_seconds',case when st='retry' then wait_s end));
 if st in ('retry','failed') then insert into bank_sync_alerts(connection_id,org_id,kind,code,dedupe_key) values(j.connection_id,j.org_id,'failure',code,j.id||':'||j.attempt) on conflict do nothing; end if;
 perform set_config('rikaz.bank_action','sync_fail',true); update bank_connections set last_attempt_at=now(),last_error_code=code where id=j.connection_id;
 return st;
end $$;
create function public.bank_sync_monitor(_conn uuid,_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin perform _bank_owner_guard(_bank_conn_org(_conn)); if _offset<0 or _offset>100000 then raise exception 'bank_sync:invalid_page'; end if;
 return jsonb_build_object('schedule',(select to_jsonb(s)-'updated_by' from bank_sync_schedules s where connection_id=_conn),
 'jobs',coalesce((select jsonb_agg(to_jsonb(j)-'lease_token'-'cursor'-'actor') from (select * from bank_sync_jobs where connection_id=_conn order by created_at desc,id limit 50 offset _offset) j),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(e)) from (select e.* from bank_sync_events e join bank_sync_jobs j on j.id=e.job_id where j.connection_id=_conn order by e.id desc limit 50 offset _offset) e),'[]'),
 'alerts',coalesce((select jsonb_agg(to_jsonb(a)) from (select id,kind,code,created_at from bank_sync_alerts where connection_id=_conn order by id desc limit 50 offset _offset) a),'[]'),
 'accepted',coalesce((select jsonb_agg(to_jsonb(d)) from (select id,received_at,txn_count,result-'transactions' as result from bank_notification_deliveries where connection_id=_conn order by id desc limit 50 offset _offset) d),'[]'),
 'rejected',coalesce((select jsonb_agg(to_jsonb(r)) from (select id,reason,body_bytes,received_at from bank_notification_rejections where connection_id=_conn order by id desc limit 50 offset _offset) r),'[]'));
end $$;
-- Fence in-flight pages on stop; retain checkpoint and queued work. Resume is explicit and owner-audited.
create function public._bank_sync_stop_trg() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if (old.enabled and not new.enabled) or (old.suspended_at is null and new.suspended_at is not null) or old.config_revision<>new.config_revision then
 with stopped as (update bank_sync_jobs set state='paused',error_code='paused',lease_token=null,lease_until=null,updated_at=now() where connection_id=new.id and state in ('queued','retry','running') returning id,org_id)
 insert into bank_sync_events(job_id,org_id,action,code) select id,org_id,'paused','paused' from stopped;
 end if; return new;
end $$;
create trigger bank_sync_stop after update on public.bank_connections for each row execute function public._bank_sync_stop_trg();
-- Serialize central stop against a committing page, then retain all unfinished jobs in paused state.
CREATE OR REPLACE FUNCTION public.bank_platform_halt(_on boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin perform pg_advisory_xact_lock(hashtextextended('bank-sync-global-stop',0)); if not public.is_platform_admin() then raise exception 'not allowed' using errcode='42501'; end if;
  insert into bank_runtime(key,value,updated_by) values ('connections_halted', to_jsonb(_on), auth.uid())
    on conflict (key) do update set value=excluded.value, updated_at=now(), updated_by=excluded.updated_by;
  if _on then perform set_config('rikaz.bank_action','platform_halt',true); update bank_connections set enabled=false where enabled; end if;
  insert into bank_events(entity,action,after_data) values ('bank_runtime', case when _on then 'platform_halt' else 'platform_resume' end, jsonb_build_object('halted',_on)); end $function$

;
do $$ declare f record; begin
 for f in select oid::regprocedure as sig,proname from pg_proc where pronamespace='public'::regnamespace and (proname like '_bank_sync_%' or proname in ('bank_sync_request','bank_sync_schedule_save','bank_sync_resume','bank_sync_monitor')) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.sig);
 execute format('grant execute on function %s to service_role',f.sig);
 if f.proname not like '\_bank\_sync\_%' then execute format('grant execute on function %s to authenticated',f.sig); end if;
 end loop;
end $$;$part0$;
-- db/banking-phase87-sync-acl.sql SHA-256 6882244c7fbc29cc57ab5f959ae594f854a354dc26ba294e0bad9717e790e486
 EXECUTE $part1$-- This test backend has default authenticated privileges. RLS alone does not block TRUNCATE/REFERENCES/TRIGGER.
revoke all on table public.bank_sync_schedules,public.bank_sync_jobs,public.bank_sync_events,public.bank_sync_alerts,public.bank_sync_mock_fixtures from public,anon,authenticated;
revoke all on sequence public.bank_sync_events_id_seq,public.bank_sync_alerts_id_seq from public,anon,authenticated;$part1$;
-- db/banking-phase87-sync-followup.sql SHA-256 2ca941020dd54ab1e1a285e012d1d0e6f94d2d5e8807466abae7552397968a90
 EXECUTE $part2$create or replace function public._bank_sync_tick(_environment text) returns integer language plpgsql security definer set search_path=public as $$
declare s record; a record; j uuid; n integer:=0; begin
 if _environment not in ('test','production') then raise exception 'bank_sync:environment_refused'; end if;
 -- No production scheduler is activated by this task. Production remains fail-closed.
 if _environment='production' or _bank_halted() then return 0; end if;
 for s in select sc.*,c.org_id,c.environment,c.config_revision from bank_sync_schedules sc join bank_connections c on c.id=sc.connection_id
 where sc.enabled and sc.next_run_at<=now() and c.environment=_environment order by sc.next_run_at limit 100 for update of sc skip locked loop
 for a in select ca.account_id from bank_connection_accounts ca where ca.connection_id=s.connection_id loop
 if _bank_sync_allowed(s.connection_id,a.account_id,_environment) then
 j:=null; insert into bank_sync_jobs(connection_id,account_id,org_id,environment,origin,config_revision,from_date,to_date)
 values(s.connection_id,a.account_id,s.org_id,_environment,'scheduled',s.config_revision,current_date-7,current_date) on conflict do nothing returning id into j;
 if j is not null then n:=n+1; insert into bank_sync_events(job_id,org_id,action) values(j,s.org_id,'scheduled'); end if;
 end if; end loop;
 update bank_sync_schedules set next_run_at=now()+make_interval(mins=>s.interval_minutes) where connection_id=s.connection_id;
 end loop;
 insert into bank_sync_alerts(connection_id,org_id,kind,code,dedupe_key)
 select c.id,c.org_id,'certificate','certificate_expiring','cert:'||c.cert_fingerprint||':'||c.cert_expires_at from bank_connections c
 join organizations org on org.id=c.org_id and org.is_active
 left join bank_sync_schedules warn on warn.connection_id=c.id
 where c.environment=_environment and c.cert_expires_at is not null and c.cert_expires_at<=current_date+coalesce(warn.certificate_warning_days,30) and c.cert_fingerprint is not null
 on conflict do nothing; return n;
end $$;
CREATE OR REPLACE FUNCTION public.bank_sync_log(_org uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ declare result jsonb; begin perform public._bank_owner_guard(_org); with x as (select i.id,i.org_id,i.imported_at at,b.name_ar bank,public._bank_mask(a.iban) account,'import' kind,i.source,i.rows_total received,i.rows_new new,i.rows_duplicate duplicate,i.rows_rejected errors,i.status,i.error_summary error,i.file_name,s.name school from bank_import_batches i join bank_accounts a on a.id=i.account_id join banks b on b.id=a.bank_id join schools s on s.id=i.school_id where i.org_id=_org union all select r.id,r.org_id,r.created_at,b.name_ar,public._bank_mask(a.iban),'simulator','mock',(r.result->'summary'->>'total')::int,(r.result->'summary'->>'new')::int,(r.result->'summary'->>'duplicate')::int,(r.result->'summary'->>'invalid')::int,'dry_run','[]','محاكاة اصطناعية — لا حركات محفوظة',s.name from bank_simulator_runs r join bank_accounts a on a.id=r.account_id join banks b on b.id=a.bank_id join schools s on s.id=r.school_id where r.org_id=_org union all select j.id,j.org_id,j.updated_at,b.name_ar,public._bank_mask(a.iban),'sync',j.origin,j.received,j.created_count,j.duplicate_count,j.review_count+case when j.state='failed' then 1 else 0 end,j.state,jsonb_build_array(j.error_code),null,s.name from bank_sync_jobs j join bank_accounts a on a.id=j.account_id join banks b on b.id=a.bank_id join schools s on s.id=a.school_id where j.org_id=_org) select coalesce((select jsonb_agg(jsonb_build_object('id',id,'bank',bank,'account',account,'kind',kind,'source',source,'at',at,'received',received,'new',new,'duplicate',duplicate,'errors',errors,'status',status,'error',error,'file_name',file_name,'school',school) order by at desc) from x where exists(select 1 from organizations o where o.id=x.org_id and o.is_active)),'[]') into result; return result; end $function$

;
create function public.bank_sync_job(_conn uuid,_job uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin perform _bank_owner_guard(_bank_conn_org(_conn));
 return (select jsonb_build_object('id',id,'state',state) from bank_sync_jobs where connection_id=_conn and id=_job);
end $$;
revoke all on function public.bank_sync_job(uuid,uuid) from public,anon;
grant execute on function public.bank_sync_job(uuid,uuid) to authenticated,service_role;$part2$;
-- db/banking-phase87-sync-lock-order.sql SHA-256 2f142f01a6176f0da801ffbc0570f2fca0f8227234bd53c572b3c9f117464d95
 EXECUTE $part3$-- Connection before job matches commit/stop order and prevents a failure recorder deadlocking with suspension.
create or replace function public._bank_sync_fail(_job uuid,_lease uuid,_code text,_retryable boolean) returns text language plpgsql security definer set search_path=public as $$
declare j bank_sync_jobs; st text; code text; wait_s integer; begin
 select * into j from bank_sync_jobs where id=_job;
 perform 1 from bank_connections where id=j.connection_id for update;
 select * into j from bank_sync_jobs where id=_job for update;
 if j.state<>'running' or j.lease_token is distinct from _lease or j.lease_until<=now() then return 'lease_lost'; end if;
 code:=case when _code in ('unavailable','rate_limited','auth_failed','invalid_payload','certificate_rejected','paused','not_configured','settings_changed') then _code else 'worker_error' end;
 st:=case when code='paused' then 'paused' when _retryable and code in ('unavailable','rate_limited') and j.attempt<5 then 'retry' else 'failed' end;
 wait_s:=least(900,30*power(2,greatest(0,j.attempt-1))::integer)+floor(random()*10)::integer;
 update bank_sync_jobs set state=st,error_code=code,lease_token=null,lease_until=null,next_attempt_at=now()+make_interval(secs=>wait_s),updated_at=now() where id=j.id;
 insert into bank_sync_events(job_id,org_id,action,code,counts) values(j.id,j.org_id,st,code,jsonb_build_object('attempt',j.attempt,'retry_after_seconds',case when st='retry' then wait_s end));
 if st in ('retry','failed') then insert into bank_sync_alerts(connection_id,org_id,kind,code,dedupe_key) values(j.connection_id,j.org_id,'failure',code,j.id||':'||j.attempt) on conflict do nothing; end if;
 perform set_config('rikaz.bank_action','sync_fail',true); update bank_connections set last_attempt_at=now(),last_error_code=code where id=j.connection_id;
 return st;
end $$;$part3$;
END $foundation$;
