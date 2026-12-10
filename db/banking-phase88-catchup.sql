-- Staged deployment migration; run only in isolated rehearsal in 8.8.
begin;
alter table public.bank_sync_schedules add column coverage_start date not null default ((now() at time zone 'Asia/Riyadh')::date-7);
update public.bank_sync_schedules set coverage_start=least(coverage_start,(next_run_at at time zone 'Asia/Riyadh')::date-7);
create or replace function public._bank_sync_tick(_environment text) returns integer language plpgsql security definer set search_path=public as $$
declare s record; a record; j uuid; n integer:=0; lo date; hi date; today date:=(now() at time zone 'Asia/Riyadh')::date; begin
 if _environment not in ('test','production') then raise exception 'bank_sync:environment_refused'; end if;
 -- No production scheduler is activated by this task. Production remains fail-closed.
 if _environment='production' or _bank_halted() then return 0; end if;
 for s in select sc.*,c.org_id,c.environment,c.config_revision from bank_sync_schedules sc join bank_connections c on c.id=sc.connection_id
 where sc.enabled and sc.next_run_at<=now() and c.environment=_environment order by sc.next_run_at limit 100 for update of sc skip locked loop
 for a in select ca.account_id from bank_connection_accounts ca where ca.connection_id=s.connection_id loop
 if _bank_sync_allowed(s.connection_id,a.account_id,_environment) then
 select greatest(s.coverage_start,coalesce(max(to_date)-1,s.coverage_start)) into lo from bank_sync_jobs where connection_id=s.connection_id and account_id=a.account_id and environment=_environment and origin='scheduled' and state='completed' and config_revision=s.config_revision;
 hi:=least(today,lo+93);
 j:=null; insert into bank_sync_jobs(connection_id,account_id,org_id,environment,origin,config_revision,from_date,to_date)
 values(s.connection_id,a.account_id,s.org_id,_environment,'scheduled',s.config_revision,lo,hi) on conflict do nothing returning id into j;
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

commit;
