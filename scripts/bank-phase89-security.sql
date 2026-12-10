begin;
do $$ declare n integer; begin
 select count(*) into n from pg_roles where rolname='rikaz_bank_worker' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolinherit;
 if n<>1 then raise exception 'worker_role_attributes_failed'; end if;
 select count(*) into n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.prosecdef and has_function_privilege('rikaz_bank_worker',p.oid,'EXECUTE');
 if n<>8 then raise exception 'worker_definer_allowlist_failed: %',n; end if;
 select count(*) into n from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind in('r','p','v','m') and (has_table_privilege('rikaz_bank_worker',c.oid,'SELECT') or has_table_privilege('rikaz_bank_worker',c.oid,'INSERT') or has_table_privilege('rikaz_bank_worker',c.oid,'UPDATE') or has_table_privilege('rikaz_bank_worker',c.oid,'DELETE') or has_table_privilege('rikaz_bank_worker',c.oid,'TRUNCATE'));
 if n<>0 then raise exception 'worker_has_table_privileges: %',n; end if;
 if exists(select 1 from pg_auth_members m join pg_roles r on r.oid=m.member where r.rolname='rikaz_bank_worker') then raise exception 'worker_inherits_privileged_role'; end if;
end $$;
set local role rikaz_bank_worker;
do $$ begin
 begin perform 1 from public.bank_transactions limit 1; raise exception 'direct_read_allowed'; exception when insufficient_privilege then null; end;
 begin execute 'truncate public.bank_sync_jobs'; raise exception 'truncate_allowed'; exception when insufficient_privilege then null; end;
 begin perform public._bank_secret('bank_enc_key_v1'); raise exception 'vault_helper_allowed'; exception when insufficient_privilege then null; end;
 begin perform public.bank_platform_halt(true); raise exception 'halt_allowed'; exception when insufficient_privilege then null; end;
 begin perform 1 from auth.users limit 1; raise exception 'auth_read_allowed'; exception when insufficient_privilege then null; end;
 begin perform 1 from vault.decrypted_secrets limit 1; raise exception 'vault_read_allowed'; exception when insufficient_privilege then null; end;
 begin perform public.sf_collect(null::uuid,null::uuid,'{}'::jsonb); raise exception 'payment_allowed'; exception when insufficient_privilege then null; end;
 if public._bank_sync_claim('production',null) is not null then raise exception 'production_claim_allowed'; end if;
 if public._bank_sync_tick('production')<>0 then raise exception 'production_schedule_allowed'; end if;
 if public._bank_notify_lookup('00000000-0000-0000-0000-000000000089') is not null then raise exception 'unknown_connection_found'; end if;
end $$;
reset role;
select 'ROLE_SECURITY_PASS' as result;
rollback;
