-- Client roles need DML under RLS, never administrative table operations.
-- Limit this change to postgres-owned application tables and its public defaults.
-- Do not change service, storage, extension, role membership, DML or policy grants.
do $guard$
declare t record;
begin
  for t in
    select c.relname from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p')
      and c.relowner = 'postgres'::regrole
      and not exists (select 1 from pg_catalog.pg_depend d
                      where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
      and exists (select 1 from pg_catalog.aclexplode(c.relacl) a
                  where a.grantee = 'authenticated'::regrole
                    and a.privilege_type in ('TRUNCATE','TRIGGER','REFERENCES'))
    order by c.oid
  loop
    execute format('revoke truncate, trigger, references on table public.%I from authenticated restrict', t.relname);
  end loop;
end $guard$;
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references on tables from authenticated;
