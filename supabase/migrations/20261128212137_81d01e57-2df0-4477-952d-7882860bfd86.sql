-- Approved test-only cleanup (rikaz2027), batch 2. Same procedure as batch 0.
do $mig$
declare
  _t uuid[] := array['8fd2cec6-da2f-4299-89f5-42f81725da58','835c0db8-1103-4888-89bd-8dd8eb3b55c1','5645b580-38ab-4a98-bf40-57e9b7399756','72204bff-0aa2-48db-b22b-22602ab46a2c','d31b494e-0d35-4a20-825d-182ce0eb644c','b560bea7-f124-4656-9f6c-f758231477f9','f9fe94c2-ed78-4081-9b73-4c842a57b806','f4b36a6c-31dc-4c47-ad12-06a0eb546acb','d3b081f2-e3da-42be-987e-68cba46116e9','be43e275-6ecd-4043-bcfe-5d86a64f5149','2a9e4284-6b3f-465f-bf88-862071b67213','ea80a058-e879-453c-9dd0-9ff357f8d231','4ddb41a5-8f38-425d-847e-0af0988b8e93','429f24c4-1780-4227-b89e-a9cd03e8d7df','82b7ea22-7628-497c-a178-8096c163b1d8','a3ec13c9-7ecf-4122-8278-2ad8753191c7','063fe979-d365-4068-8186-fe7fecd53c2c','f0ab70d6-1ed1-416b-9412-6f202c082b32','49b81ff8-ca1c-4b9a-a180-55b97232e6f4','e01cd14f-fcb3-439a-830b-39ff7a13c7b6','d16aa217-3788-4308-b621-fbe642e433a4','2e34a627-d46b-4348-b1d7-8151a5f18154','5018fa4b-2b63-48d7-90db-2ef0d971d324','33e34342-b238-4b01-9d05-7a409b549b20','a180a907-8c18-4ef3-975d-f4e897dbbbf8','053998d4-23dc-4de3-818a-1b51da46806b','9c24a3b9-cbfc-446b-baa6-6b26ed2c6bb4','35dfd371-dfe3-4247-98b8-fbc8e85c4c90','e5ab7b85-03ef-416a-af10-e9f8fea45e1c','9ae10301-143f-4afa-9526-428d196dd739','7349ebec-14e3-4f4e-abef-cfc81595ed61','eaae5fbc-6c3a-41bf-b0aa-7ae7c5074dbc','d1abb386-b97b-4263-9b4e-6d9e5e6b396d','80449650-9980-47df-a90c-a184c6ffa2f2','8eafa81f-9ed6-472d-88b7-95b1e95d2621']::uuid[];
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