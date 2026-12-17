create or replace function public._student_tax_identity_auto() returns trigger
language plpgsql security definer set search_path=public as $$
declare who uuid; nid text;
begin
  if tg_op='UPDATE' and new.nationality is not distinct from old.nationality and new.national_id is not distinct from old.national_id then return new; end if;
  if tg_op='UPDATE' and new.nationality is null and old.nationality is null then return new; end if;
  nid := regexp_replace(coalesce(new.national_id,''),'\D','','g');
  who := coalesce(auth.uid(), (select m.user_id from public.memberships m join public.schools s on s.org_id=m.org_id
    where s.id=new.school_id and m.role='org_owner' and m.is_active order by m.created_at limit 1));
  if new.nationality is null or nid='' or who is null
     or (new.nationality='SA' and nid !~ '^1[0-9]{9}$')
     or (new.nationality<>'SA' and nid ~ '^1[0-9]{9}$') then
    new.education_tax_citizenship:=null; new.education_tax_verified_at:=null; new.education_tax_verified_by:=null;
    return new;
  end if;
  new.education_tax_citizenship := case when new.nationality='SA' then 'saudi' else 'non_saudi' end;
  new.education_tax_verified_at := now();
  new.education_tax_verified_by := who;
  return new;
end$$;
revoke all on function public._student_tax_identity_auto() from public, anon, authenticated;
grant execute on function public._student_tax_identity_auto() to service_role;
drop trigger if exists students_tax_identity_zauto on public.students;
create trigger students_tax_identity_zauto before insert or update of nationality, national_id on public.students
for each row execute function public._student_tax_identity_auto();