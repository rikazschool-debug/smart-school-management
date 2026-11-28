-- Approved test-only cleanup (rikaz2027), batch 1. Same procedure as batch 0.
do $mig$
declare
  _t uuid[] := array['608c1f51-ab00-4f83-a04b-bc2b3c94676a','45e0eb84-d090-430c-8085-e3d46d8d89c0','bae959e5-4bfc-4321-94b1-f16d6c15945a','4646262a-a3bb-4f6e-92cd-77feca40198f','b8e49861-3ddb-40ce-9867-19bf850b280a','8723d888-027c-47b7-a36f-79c0cb2a522d','ee7df937-a1b4-4912-b620-15c46acc3e7b','100ffa3a-2a0b-47c2-8f24-88dfda7c56c2','07353192-1784-4b1d-af3d-1de14531621a','2a34af48-2e97-4779-9c7c-75c2e3026a8d','8f35e916-3001-49af-ba98-94c65ecd8dda','b5316d91-ae5e-42e2-a6e8-1bb936de26f7','5e9e0afd-30b0-459f-a696-ea75f52b4661','6b6d7133-3449-4435-acb2-31f473204a3c','8ea08ee5-c5c9-4d5e-b782-008d012cda98','a559e4d4-ed53-473e-b68f-b9e0cbac8295','130493b7-09a4-48fc-85f6-14b8a831f84f','ce17b396-913c-454b-be6e-db4236244a59','5d4b3f9e-e3c4-4324-bcf0-707e072b828b','f2e5dddd-7d87-4eb9-9d4e-369674d5f039','e3ff3e40-45be-4106-ab7f-a743eb794d97','4238a32b-f66d-41e2-9d7c-934efebf2055','1acd06ba-ca05-42f9-a07f-6094d6892b55','2d19f941-3f37-4ba4-8fc6-45fc1d34b00d','4ea313b1-27ae-4a60-a48b-e4f7b1527a34','5027d52c-6df6-4a32-8ebb-3b7cd243535f','669d71e2-62f4-4502-bfe1-c9101bacbeac','a68ec07b-372f-401a-a0e7-56d9a347d396','feafdf4e-6df5-4ac6-8cca-2ad7ec3b3392','e8c55ae8-ba43-4902-8089-3bcb8e9e094a','d6327205-6df8-414b-b815-41d78e386300','d492ef3e-e02b-4722-8779-410666ac4678','dcf2b6c6-f9b6-4877-9658-06e0bcc66452','52a1654d-b085-4ad7-a954-4aeaee5dbe8f','1e7bfaeb-a52a-455b-a7f1-9e62228e33c8']::uuid[];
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