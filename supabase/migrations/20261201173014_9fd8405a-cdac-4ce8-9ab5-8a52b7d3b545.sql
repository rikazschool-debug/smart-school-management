create table public.pr_properties (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  school_id uuid references public.schools(id) on delete set null,
  code text not null,
  name text not null check (length(btrim(name)) between 2 and 160),
  category text not null check (category in ('residential','commercial')),
  ptype text not null check (ptype in ('apartment','villa','building','land','shop','office','warehouse','showroom','other')),
  city text, district text, address text,
  area_m2 numeric(12,2) check (area_m2 is null or area_m2 > 0),
  rooms int check (rooms is null or rooms between 0 and 500),
  status text not null default 'vacant' check (status in ('vacant','rented','owner_use','maintenance')),
  tenant_name text, tenant_phone text,
  rent_amount numeric(14,2) check (rent_amount is null or rent_amount >= 0),
  rent_period text check (rent_period is null or rent_period in ('monthly','quarterly','semiannual','yearly')),
  deed_no text, notes text,
  archived boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (org_id, code)
);
create index pr_properties_org_idx on public.pr_properties(org_id, archived);
create index pr_properties_school_idx on public.pr_properties(school_id);
create table public.pr_events (
  id bigint generated always as identity primary key,
  property_id uuid not null references public.pr_properties(id) on delete cascade,
  action text not null, actor uuid, at timestamptz not null default now(), data jsonb
);
create index pr_events_property_idx on public.pr_events(property_id, at desc);
grant all on public.pr_properties, public.pr_events to service_role;
alter table public.pr_properties enable row level security;
alter table public.pr_events enable row level security;

create or replace function public._pr_can_read(_org uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and (is_org_owner(_org) or exists(select 1 from schools s where s.org_id=_org and _mt_ok(auth.uid(), s.id, 'school', 'view')))
$$;
revoke all on function public._pr_can_read(uuid) from public, anon, authenticated;
grant execute on function public._pr_can_read(uuid) to service_role;

create or replace function public.pr_list(_org uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not _pr_can_read(_org) then raise exception 'not allowed' using errcode='42501'; end if;
  return jsonb_build_object('can_edit', is_org_owner(_org), 'rows', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('school_name', s.name) order by p.created_at desc) from pr_properties p left join schools s on s.id=p.school_id where p.org_id=_org), '[]'::jsonb));
end $$;

create or replace function public.pr_save(_org uuid, _id uuid, _d jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_id uuid; v_school uuid := nullif(_d->>'school_id','')::uuid; v_code text;
begin
  if not is_org_owner(_org) then raise exception 'not allowed' using errcode='42501'; end if;
  if v_school is not null and not exists(select 1 from schools where id=v_school and org_id=_org) then raise exception 'invalid school' using errcode='22023'; end if;
  if _id is null then
    perform pg_advisory_xact_lock(hashtext('pr_code'||_org::text));
    select 'PR-'||lpad((coalesce(max(substring(code from 4)::int),0)+1)::text,4,'0') into v_code from pr_properties where org_id=_org;
    insert into pr_properties(org_id, school_id, code, name, category, ptype, city, district, address, area_m2, rooms, status, tenant_name, tenant_phone, rent_amount, rent_period, deed_no, notes, created_by)
    values (_org, v_school, v_code, btrim(_d->>'name'), _d->>'category', _d->>'ptype', nullif(btrim(_d->>'city'),''), nullif(btrim(_d->>'district'),''), nullif(btrim(_d->>'address'),''),
      nullif(_d->>'area_m2','')::numeric, nullif(_d->>'rooms','')::int, coalesce(nullif(_d->>'status',''),'vacant'), nullif(btrim(_d->>'tenant_name'),''), nullif(btrim(_d->>'tenant_phone'),''),
      nullif(_d->>'rent_amount','')::numeric, nullif(_d->>'rent_period',''), nullif(btrim(_d->>'deed_no'),''), nullif(btrim(_d->>'notes'),''), auth.uid())
    returning id into v_id;
    insert into pr_events(property_id, action, actor, data) values (v_id, 'create', auth.uid(), _d);
  else
    update pr_properties set school_id=v_school, name=btrim(_d->>'name'), category=_d->>'category', ptype=_d->>'ptype', city=nullif(btrim(_d->>'city'),''), district=nullif(btrim(_d->>'district'),''), address=nullif(btrim(_d->>'address'),''),
      area_m2=nullif(_d->>'area_m2','')::numeric, rooms=nullif(_d->>'rooms','')::int, status=coalesce(nullif(_d->>'status',''),'vacant'), tenant_name=nullif(btrim(_d->>'tenant_name'),''), tenant_phone=nullif(btrim(_d->>'tenant_phone'),''),
      rent_amount=nullif(_d->>'rent_amount','')::numeric, rent_period=nullif(_d->>'rent_period',''), deed_no=nullif(btrim(_d->>'deed_no'),''), notes=nullif(btrim(_d->>'notes'),''), updated_at=now()
    where id=_id and org_id=_org returning id into v_id;
    if v_id is null then raise exception 'not found' using errcode='P0002'; end if;
    insert into pr_events(property_id, action, actor, data) values (v_id, 'update', auth.uid(), _d);
  end if;
  return v_id;
end $$;

create or replace function public.pr_archive(_id uuid, _archived boolean) returns void language plpgsql security definer set search_path to 'public' as $$
declare v_org uuid;
begin
  select org_id into v_org from pr_properties where id=_id;
  if v_org is null or not is_org_owner(v_org) then raise exception 'not allowed' using errcode='42501'; end if;
  update pr_properties set archived=_archived, updated_at=now() where id=_id;
  insert into pr_events(property_id, action, actor) values (_id, case when _archived then 'archive' else 'restore' end, auth.uid());
end $$;

create or replace function public.pr_history(_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_org uuid;
begin
  select org_id into v_org from pr_properties where id=_id;
  if v_org is null or not _pr_can_read(v_org) then raise exception 'not allowed' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('action', e.action, 'at', e.at, 'actor', coalesce(pr.full_name, '')) order by e.at desc) from pr_events e left join profiles pr on pr.id=e.actor where e.property_id=_id), '[]'::jsonb);
end $$;

revoke all on function public.pr_list(uuid), public.pr_save(uuid,uuid,jsonb), public.pr_archive(uuid,boolean), public.pr_history(uuid) from public, anon;
grant execute on function public.pr_list(uuid), public.pr_save(uuid,uuid,jsonb), public.pr_archive(uuid,boolean), public.pr_history(uuid) to authenticated, service_role;