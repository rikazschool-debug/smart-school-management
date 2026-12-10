begin;
create or replace function public._bank_sync_tick(_environment text) returns integer language plpgsql security definer set search_path=public as $$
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
grant execute on function public.bank_sync_job(uuid,uuid) to authenticated,service_role;
commit;
