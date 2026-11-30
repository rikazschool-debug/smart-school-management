-- DO NOT RUN until 01_check_readonly.sql output was reviewed and approved. Not applied anywhere.
-- Only touches the single guardian row (and its auth user phone) for national ID 1100000000 in «مدرسة الاختبار».
-- Sets a FAKE phone (no real person) so the fixed-code login never needs WhatsApp. The phone value below is a placeholder:
-- choose an unused fake number that normalizes to a valid _idl_phone value, and confirm query G in 01 returns no rows for it.
begin;
do $$
declare
  v_school uuid; g public.guardians; fake_phone constant text := '0500000000'; -- PLACEHOLDER: replace with the approved fake number
  old_auth_phone text;
begin
  select id into v_school from public.schools where name = 'مدرسة الاختبار';
  if v_school is null then raise exception 'demo school not found'; end if;
  select * into g from public.guardians
   where school_id = v_school and public._idl_nid(national_id) = public._idl_nid('1100000000');
  if g.id is null then raise exception 'demo guardian not found in the demo school'; end if;
  if (select count(*) from public.guardians where public._idl_nid(national_id) = public._idl_nid('1100000000')) <> 1
     or exists (select 1 from public.teachers where public._idl_nid(national_id) = public._idl_nid('1100000000'))
     or exists (select 1 from public.hr_employees where public._idl_nid(national_id) = public._idl_nid('1100000000')) then
    raise exception 'national ID is not unique across guardians/teachers/employees; stop and review';
  end if;
  if exists (select 1 from public.guardians x where x.id <> g.id and public._idl_phone(x.phone) = public._idl_phone(fake_phone)) then
    raise exception 'fake phone already used by another guardian';
  end if;
  if exists (select 1 from public.student_guardians sg join public.students s on s.id = sg.student_id where sg.guardian_id = g.id and s.school_id <> v_school) then
    raise exception 'guardian is linked to a student outside the demo school';
  end if;
  select phone into old_auth_phone from auth.users where id = g.user_id;
  raise notice 'ROLLBACK VALUES: guardian % old_phone=% old_auth_phone=%', g.id, g.phone, old_auth_phone;
  update public.guardians set phone = fake_phone where id = g.id and phone is distinct from fake_phone;
  if g.user_id is not null then
    update auth.users set phone = public._idl_phone(fake_phone), phone_confirmed_at = coalesce(phone_confirmed_at, now()) where id = g.user_id;
  end if;
end $$;
-- Review the NOTICE line, then COMMIT (or ROLLBACK).
commit;
