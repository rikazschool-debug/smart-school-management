begin read only;
do $$ begin
 if to_regclass('public.bank_sync_jobs') is null or to_regclass('public.bank_notification_deliveries') is null then raise exception 'bank_schema_incomplete'; end if;
 if to_regprocedure('public._bank_sync_claim(text,uuid)') is null or to_regprocedure('public._bank_sync_commit(uuid,uuid,integer,jsonb,text)') is null then raise exception 'bank_worker_contract_incomplete'; end if;
 if exists(select 1 from public.bank_runtime where key='production_connections' and value='true'::jsonb) then raise exception 'production_gate_must_be_closed'; end if;
end $$;
select key,value from public.bank_runtime where key in ('production_connections','connections_halted');
select environment,state,count(*) from public.bank_sync_jobs group by environment,state;
select count(*) as invalid_account_links from public.bank_connection_accounts ca join public.bank_connections c on c.id=ca.connection_id join public.bank_accounts a on a.id=ca.account_id where a.org_id<>c.org_id or a.bank_id<>c.bank_id;
rollback;
