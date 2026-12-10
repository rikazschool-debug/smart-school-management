-- Read-only catalog checks + denied operations inside one transaction that always rolls back.
begin;
do $$declare t text; f record;begin
 foreach t in array array['bank_sync_schedules','bank_sync_jobs','bank_sync_events','bank_sync_alerts','bank_sync_mock_fixtures'] loop
 if has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'inherited user table grant: %',t;end if;
 if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then raise exception 'RLS off: %',t;end if;
 end loop;
 for f in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname like '\_bank\_sync\_%' loop
 if has_function_privilege('authenticated',f.oid,'EXECUTE') or has_function_privilege('anon',f.oid,'EXECUTE') then raise exception 'internal RPC exposed: %',f.proname;end if;
 end loop;
end$$;
set local role authenticated;
do $$declare t text;begin
 foreach t in array array['bank_sync_schedules','bank_sync_jobs','bank_sync_events','bank_sync_alerts','bank_sync_mock_fixtures'] loop
 begin execute format('truncate public.%I',t);raise exception 'TRUNCATE succeeded: %',t;exception when insufficient_privilege then null;end;
 begin execute format('select 1 from public.%I limit 1',t);raise exception 'SELECT succeeded: %',t;exception when insufficient_privilege then null;end;
 end loop;
 begin perform public._bank_sync_claim('test');raise exception 'internal claim succeeded';exception when insufficient_privilege then null;end;
end$$;
reset role;
select '5 tables protected from direct reads/TRUNCATE; all internal sync RPCs service-only' as result;
rollback;
