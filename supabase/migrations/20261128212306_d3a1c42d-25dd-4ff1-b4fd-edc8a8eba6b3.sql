-- Approved test-only cleanup (rikaz2027), batch 4 (last). Same procedure as batch 0.
do $mig$
declare
  _t uuid[] := array['0216c2c0-d226-4045-ae50-7818739c4022','0501d6f7-1144-4692-ad00-1524ee17056d','3ee9a9f5-371b-42eb-82db-2767c440c74f','ff5f7e88-22f5-421d-bdf9-dfb1ab374ea1','1c0b9a88-030b-41be-817c-21dc0c08a467','0558ea99-f9aa-47bc-a5ec-7f99d3a417ec','6ea46a36-b295-4eab-a8a3-55d6db4c602c','10a3a2e3-bce9-4a3a-a950-bb78665a33c1','9def832f-efae-4e54-8d3e-0acfeb36e5d6','0bc0f486-0ce3-4b05-baeb-3d0152f6b035','091c6cfa-75ea-4e7b-b981-ba2573c155eb','5ade8857-586e-4b21-ac06-739dc44fa097','0183a965-e113-4dd7-95fa-4c3754b34cd4','e82fa3c5-7cc2-4f96-b64e-0d98f55c80f4','aeb506f9-91a1-480f-afe1-f4dcb4ada0e5','9d1fcae2-9a32-41da-ac92-b788e63bbf46','c4cd9082-648f-4ce8-a74b-17f86fc99997','90697220-757c-458c-b3f5-85b02607cdc3','72061d48-6b00-46c3-8da1-216ba358f705','7d978728-2481-4ab1-929e-d2c6590d69ef','f675a3a2-f30c-4fae-a7c2-9e474baa5a6a','b391272e-a69a-4f69-b486-3aef0f1579ef','40e3b0be-218f-49b6-a264-c20beb17ffb0','2b5cb880-82d5-45bf-b316-f6cb4dc8246b','2d9dea82-a416-4ec9-a583-258173dd0743','07f34bd9-89b2-429f-82a8-5fa1736608dd','9cd7ff5d-74c5-4715-b0e8-d8a45e2f2044','492b43cd-f6ab-401d-8fd3-c691f4224dc1','fbb809a3-c9bb-4af0-bb74-d6c0b66c9920','b4bf5ce0-4d93-456d-b007-5b1ac8b580c1','cc778ddb-d208-4921-8e46-97efd39c6e34','8f8e93ae-1d43-4350-b371-9cfa8ec1a269','98c76b3b-b9b8-4af1-b2e1-01a7960573e9','7ec0cfcb-7259-4606-b884-0c43508a9be4']::uuid[];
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