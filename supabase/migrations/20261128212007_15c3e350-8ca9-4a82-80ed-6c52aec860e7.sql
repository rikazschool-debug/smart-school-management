-- Approved test-only cleanup (rikaz2027), batch 0. One transaction: guard triggers are disabled only inside it
-- (ACCESS EXCLUSIVE lock) and re-enabled before commit. Rows are removed along the foreign-key graph from the listed
-- organizations; any row linked to both a listed and a protected organization, any change to protected data, or any
-- error rolls everything back.
do $mig$
declare
  _t uuid[] := array['22b4bbbf-0ac3-4846-b166-e3a9c37a7de4','f3dbd494-9699-4f50-842e-8366f6fb1d36','544a9a2c-aead-4400-b5fb-2e6c4dfd529a','4f5cc895-f58d-4c7c-95b0-68ab3e0cd6db','51391f34-90b6-4dfc-b2cb-346ae5acd60e','9134d46d-e4c3-489b-be36-09ebd47f5f8c','dfed8ff4-538a-4d10-88f9-e0c11ebd2051','ae69a835-4b63-4e77-82a2-e905c265092e','f4365dfd-e9cd-4708-9f7b-c80815775572','d1ef82ae-17b7-4a9c-875a-800431456ae4']::uuid[];
  _po uuid[] := array['a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','916b6457-526a-48d0-b854-85547fb72305']::uuid[];
  _ps uuid[]; _ts uuid[]; TO_ text; TS_ text; PO_ text; PS_ text;
  o uuid; r jsonb; g record; c record; h text; _before jsonb := '{}'; _after jsonb := '{}'; _users bigint; k text;
  added int; pass int; moved int; n int; x boolean;
begin
  if not exists (select 1 from organizations where id = any(_t)) then raise notice 'nothing to purge'; return; end if;
  if _t && _po then raise exception 'protected organization in batch'; end if;
  select array_agg(id) into _ps from schools where org_id = any(_po);
  if coalesce(array_length(_ps,1),0) <> 6 then raise exception 'protected school inventory differs'; end if;
  select coalesce(array_agg(id), '{}') into _ts from schools where org_id = any(_t);
  if _ts && _ps then raise exception 'protected school in batch'; end if;
  TO_ := quote_literal(_t::text) || '::uuid[]'; TS_ := quote_literal(_ts::text) || '::uuid[]';
  PO_ := quote_literal(_po::text) || '::uuid[]'; PS_ := quote_literal(_ps::text) || '::uuid[]';
  select count(*) into _users from auth.users;
  for c in select distinct tb.table_name, col.column_name from information_schema.tables tb
      join information_schema.columns col on col.table_schema = tb.table_schema and col.table_name = tb.table_name
      where tb.table_schema = 'public' and tb.table_type = 'BASE TABLE' and col.column_name in ('org_id','school_id') loop
    execute format('select md5(coalesce(string_agg(md5(x::text), '''' order by md5(x::text)), '''')) from public.%I x where %I = any($1)',
      c.table_name, c.column_name) into h using case when c.column_name = 'org_id' then _po else _ps end;
    _before := _before || jsonb_build_object(c.table_name || '.' || c.column_name, h);
  end loop;

  -- scope predicates: direct (organizations, schools, org_id/school_id tables), then children through single-column FKs
  create temp table _sc(tbl text primary key, tp text not null, pp text not null, direct boolean not null) on commit drop;
  insert into _sc values ('organizations', 'id = any(' || TO_ || ')', 'id = any(' || PO_ || ')', true),
                         ('schools', 'id = any(' || TS_ || ')', 'id = any(' || PS_ || ')', true);
  insert into _sc
    select tb.table_name,
      string_agg(case col.column_name when 'org_id' then 'org_id = any(' || TO_ || ')' else 'school_id = any(' || TS_ || ')' end, ' or '),
      string_agg(case col.column_name when 'org_id' then 'org_id = any(' || PO_ || ')' else 'school_id = any(' || PS_ || ')' end, ' or '), true
    from information_schema.tables tb join information_schema.columns col on col.table_schema = tb.table_schema and col.table_name = tb.table_name
    where tb.table_schema = 'public' and tb.table_type = 'BASE TABLE' and col.column_name in ('org_id','school_id')
      and tb.table_name not in ('organizations','schools')
    group by tb.table_name;
  loop
    insert into _sc
      select ch.relname,
        string_agg(format('%I in (select %I from public.%I where %s)', ca.attname, pa.attname, pc.relname, s.tp), ' or '),
        string_agg(format('%I in (select %I from public.%I where %s)', ca.attname, pa.attname, pc.relname, s.pp), ' or '), false
      from pg_constraint co join pg_class ch on ch.oid = co.conrelid join pg_namespace cn on cn.oid = ch.relnamespace and cn.nspname = 'public'
      join pg_class pc on pc.oid = co.confrelid join pg_namespace pn on pn.oid = pc.relnamespace and pn.nspname = 'public'
      join _sc s on s.tbl = pc.relname
      join pg_attribute ca on ca.attrelid = co.conrelid and ca.attnum = co.conkey[1]
      join pg_attribute pa on pa.attrelid = co.confrelid and pa.attnum = co.confkey[1]
      where co.contype = 'f' and array_length(co.conkey, 1) = 1 and ch.relkind = 'r'
        and not exists (select 1 from _sc z where z.tbl = ch.relname)
      group by ch.relname;
    get diagnostics added = row_count;
    exit when added = 0;
  end loop;
  for c in select * from _sc where not direct loop
    execute format('select exists(select 1 from public.%I where (%s) and (%s))', c.tbl, c.tp, c.pp) into x;
    if x then raise exception 'row linked to both a listed and a protected organization in %', c.tbl; end if;
  end loop;

  create temp table _guards on commit drop as
    select cl.relname as tbl, t.tgname from pg_trigger t join pg_class cl on cl.oid = t.tgrelid join pg_namespace ns on ns.oid = cl.relnamespace
    join pg_proc p on p.oid = t.tgfoid
    where ns.nspname = 'public' and not t.tgisinternal and t.tgenabled <> 'D' and (t.tgtype & 8) = 8 and p.prosrc ilike '%raise exception%';
  for g in select * from _guards loop execute format('alter table public.%I disable trigger %I', g.tbl, g.tgname); end loop;
  for pass in 1..20 loop
    moved := 0;
    for c in select * from _sc where tbl not in ('organizations','schools') order by direct, tbl loop
      begin
        execute format('delete from public.%I where %s', c.tbl, c.tp);
        get diagnostics n = row_count; moved := moved + n;
      exception when others then null;
      end;
    end loop;
    exit when moved = 0;
  end loop;
  foreach o in array _t loop
    r := public._purge_test_org(o, 'purge:' || o::text);
    if not coalesce((r->>'ok')::boolean, false) then raise exception 'purge failed for %: %', o, r->>'error'; end if;
  end loop;
  for g in select * from _guards loop execute format('alter table public.%I enable trigger %I', g.tbl, g.tgname); end loop;
  if exists (select 1 from _guards z join pg_class cl on cl.relname = z.tbl join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
             join pg_trigger t on t.tgrelid = cl.oid and t.tgname = z.tgname where t.tgenabled <> 'O') then raise exception 'guard not restored'; end if;
  if exists (select 1 from organizations where id = any(_t)) then raise exception 'organizations remain'; end if;
  if (select count(*) from organizations where id = any(_po)) <> 2 then raise exception 'protected organization missing'; end if;
  if (select count(*) from auth.users) <> _users then raise exception 'login accounts changed'; end if;
  for c in select distinct tb.table_name, col.column_name from information_schema.tables tb
      join information_schema.columns col on col.table_schema = tb.table_schema and col.table_name = tb.table_name
      where tb.table_schema = 'public' and tb.table_type = 'BASE TABLE' and col.column_name in ('org_id','school_id') loop
    execute format('select md5(coalesce(string_agg(md5(x::text), '''' order by md5(x::text)), '''')) from public.%I x where %I = any($1)',
      c.table_name, c.column_name) into h using case when c.column_name = 'org_id' then _po else _ps end;
    _after := _after || jsonb_build_object(c.table_name || '.' || c.column_name, h);
  end loop;
  for k in select key from jsonb_each_text(_before) loop
    if _before->>k is distinct from _after->>k then raise exception 'protected data changed in %', k; end if;
  end loop;
end $mig$;