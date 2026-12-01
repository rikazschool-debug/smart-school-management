alter table public.schools add column if not exists kind text not null default 'school', add column if not exists activity text;
alter table public.academic_years add column if not exists status text not null default 'preparing', add column if not exists approved_at timestamptz, add column if not exists approved_by uuid;

create or replace function public._school_kind_check() returns trigger language plpgsql set search_path=public as $$
begin
  if new.kind not in ('school','branch') then raise exception 'نوع غير صالح'; end if;
  if new.kind = 'school' then new.activity := null; else new.activity := nullif(trim(coalesce(new.activity,'')), ''); end if;
  return new;
end $$;
drop trigger if exists school_kind_check on public.schools;
create trigger school_kind_check before insert or update of kind, activity on public.schools for each row execute function public._school_kind_check();

create or replace function public._year_status_sync() returns trigger language plpgsql set search_path=public as $$
begin
  if new.status not in ('preparing','current','closed') then raise exception 'حالة العام غير صالحة'; end if;
  if new.is_current then new.status := 'current';
  elsif new.status = 'current' then new.status := 'closed'; end if;
  return new;
end $$;
drop trigger if exists year_status_sync on public.academic_years;
create trigger year_status_sync before insert or update of is_current, status on public.academic_years for each row execute function public._year_status_sync();

alter table public.academic_years disable trigger academic_year_owner;
update public.academic_years y set status = case when is_current then 'current'
  when exists(select 1 from public.academic_years c where c.school_id=y.school_id and c.is_current and c.start_date > y.start_date) or y.end_date < current_date then 'closed'
  else 'preparing' end;
alter table public.academic_years enable trigger academic_year_owner;

create or replace function public.school_year_approve(_school uuid, _year uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare o uuid := school_org(_school); y academic_years; prev uuid;
begin
  if o is null or not is_org_owner(o) then raise exception 'ا��تم��د العام من صلاحية مدير النظام فقط'; end if;
  select * into y from academic_years where id=_year and school_id=_school for update;
  if y.id is null then raise exception 'العام غير موجود في هذه المدرسة'; end if;
  if y.is_current then return jsonb_build_object('ok',true,'already',true); end if;
  if y.status = 'closed' then raise exception 'لا يمكن اعتماد عام مغلق'; end if;
  select id into prev from academic_years where school_id=_school and is_current for update;
  if prev is not null then update academic_years set is_current=false, status='closed' where id=prev; end if;
  update academic_years set is_current=true, status='current', approved_at=now(), approved_by=auth.uid() where id=_year;
  perform _access_audit(o, _school, 'school_year_approve', null, null, null, jsonb_build_object('year', prev), jsonb_build_object('year', _year, 'name', y.name), null);
  return jsonb_build_object('ok',true,'previous',prev);
end $$;
revoke all on function public.school_year_approve(uuid,uuid) from public, anon;
grant execute on function public.school_year_approve(uuid,uuid) to authenticated, service_role;

create or replace function public.org_school_set_kind(_id uuid, _kind text, _activity text) returns void
language plpgsql security definer set search_path=public as $$
declare o uuid := school_org(_id); b jsonb;
begin
  if o is null or not is_org_owner(o) then raise exception 'من صلاحية مدير النظام فقط'; end if;
  select jsonb_build_object('kind',kind,'activity',activity) into b from schools where id=_id;
  update schools set kind=_kind, activity=_activity where id=_id;
  perform _access_audit(o, _id, 'school_kind', null, null, null, b, jsonb_build_object('kind',_kind,'activity',_activity), null);
end $$;
revoke all on function public.org_school_set_kind(uuid,text,text) from public, anon;
grant execute on function public.org_school_set_kind(uuid,text,text) to authenticated, service_role;
revoke all on function public._school_kind_check() from public, anon, authenticated;
revoke all on function public._year_status_sync() from public, anon, authenticated;