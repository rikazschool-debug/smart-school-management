begin;
-- Connection before job matches commit/stop order and prevents a failure recorder deadlocking with suspension.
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
end $$;
commit;
