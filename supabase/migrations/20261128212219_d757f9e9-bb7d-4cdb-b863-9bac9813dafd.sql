-- Approved test-only cleanup (rikaz2027), batch 3. Same procedure as batch 0.
do $mig$
declare
  _t uuid[] := array['cb8b9b47-1fb6-4474-9433-5183c9622091','91a1d980-638f-4abd-85f6-704c6049fc79','8ad0c41d-12e5-4391-ac15-7d6fcad78412','a2bcbaf3-859f-4c92-ba29-f5425643c3a2','df05814a-7368-4642-af4d-d6a65df0d1e5','17779004-7b8c-432c-8e51-a840f91af4ae','aa176d1a-0b73-479a-8e1d-2556871c0071','8d20d947-b4c2-49e4-9928-3f06403f43f2','8cd82f95-cf74-445c-8286-39585a41247f','03e3774a-dd1e-4de9-aacf-56323d20e337','2efbfe70-0d57-4b43-959c-4a994da8c258','7c8fe7be-9505-421d-a970-f1435a9e2491','267c51dc-c1b2-4d2f-88e7-5d566a2e06c5','4429717a-44ee-4fc3-832a-f1ed54de391f','fda3b683-cc3b-4226-a94a-623443500dc3','5ea7cc16-e472-4f1d-9010-9d33950cf8cf','98de49f2-652a-43aa-af65-2f812744332b','dc39c71a-ec28-492e-b76c-287c1ce73156','10647abf-edfb-4329-b654-fcfb5135aed6','c03e450e-3531-498a-a43a-48e95dce345a','e1da01be-28d9-4cc6-8b43-ae43c6b8e017','f8c7329f-29ad-4190-b2ad-fdb91169ed95','4ef0b1f9-0615-41cc-9f2e-700fa2c8822d','2f1b71b2-7082-4f2d-8300-f069295c15ff','2b2f50d8-32bc-4851-8d89-898ebbd334c8','d1e92f13-8b64-4970-8902-ce310dd924ee','b31bad21-2b2f-454e-ae9b-746d99a6391f','6a7f1ac9-3f00-4fd4-b102-d85c8f16831d','10870fab-deb5-4b0f-b0fe-27858d8dedc9','41d595af-7a45-4d5e-93de-a78418d84ea5','fc7890df-3be4-4709-85b3-9f52f7fe2af4','8330138c-8972-4442-9af5-7046ef3ffdcf','9a545301-238a-41fb-85ac-e8b55f0c74a1','271ef0a2-4821-400e-96b4-e92e99dd1538','3fa026d3-2236-4050-9eb3-aba641e47a7b']::uuid[];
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