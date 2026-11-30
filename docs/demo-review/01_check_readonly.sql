-- READ-ONLY. Run in the SQL editor against production. Changes nothing. Review the output before anything else.
-- Goal: confirm the guardian with national ID 1100000000 in the school named «مدرسة الاختبار», and that this school is isolated.

-- A) The demo school, its org, and every other school in the same org (isolation check: the demo org should hold only demo schools).
select s.id as school_id, s.name as school, s.org_id, o.name as org
from public.schools s join public.organizations o on o.id = s.org_id
where s.name = 'مدرسة الاختبار' or s.org_id in (select org_id from public.schools where name = 'مدرسة الاختبار')
order by o.name, s.name;

-- B) Every record that carries this national ID, in all three tables the OTP lookup merges (_idl_resolve).
--    Expect exactly ONE row in total, a guardian in the demo school. Any other row (teacher, employee, guardian elsewhere) must be resolved first.
select 'guardian' as kind, g.id, g.school_id, (select name from public.schools where id = g.school_id) as school, g.user_id, g.phone, public._idl_phone(g.phone) as phone_normalized, g.full_name
from public.guardians g where public._idl_nid(g.national_id) = public._idl_nid('1100000000')
union all
select 'teacher', t.id, t.school_id, (select name from public.schools where id = t.school_id), t.user_id, t.phone, public._idl_phone(t.phone), t.full_name
from public.teachers t where public._idl_nid(t.national_id) = public._idl_nid('1100000000')
union all
select 'hr_employee', e.id, e.school_id, (select name from public.schools where id = e.school_id), e.user_id, e.phone, public._idl_phone(e.phone), e.full_name
from public.hr_employees e where public._idl_nid(e.national_id) = public._idl_nid('1100000000');

-- C) The auth user behind that guardian: needs an email (magic-link sign-in) and a phone equal to the guardian phone.
select g.id as guardian_id, u.id as auth_user_id, u.email, u.phone as auth_phone, public._idl_phone(u.phone) as auth_phone_normalized,
       public._idl_phone(g.phone) as guardian_phone_normalized, (public._idl_phone(u.phone) is not distinct from public._idl_phone(g.phone)) as phones_match, u.phone_confirmed_at, u.banned_until
from public.guardians g left join auth.users u on u.id = g.user_id
where public._idl_nid(g.national_id) = public._idl_nid('1100000000');

-- D) Account setup state (activation) for that guardian.
select a.* from public.account_setup a
where a.user_id in (select user_id from public.guardians where public._idl_nid(national_id) = public._idl_nid('1100000000'));

-- E) Linked students (only verified links show up in the app) and their school. All must be in the demo school.
select sg.id as link_id, sg.verified, sg.school_id as link_school, st.id as student_id, st.full_name, st.school_id as student_school,
       (st.school_id = g.school_id) as same_school
from public.guardians g
join public.student_guardians sg on sg.guardian_id = g.id
join public.students st on st.id = sg.student_id
where public._idl_nid(g.national_id) = public._idl_nid('1100000000');

-- F) Memberships of that auth user (should be none, or guardian-only in the demo school).
select m.* from public.memberships m
where m.user_id in (select user_id from public.guardians where public._idl_nid(national_id) = public._idl_nid('1100000000'));

-- G) Is the stored phone a real person's number? Compare it with other records (a duplicate phone makes the OTP lookup return conflict_phone).
select 'guardian' as kind, g.id, g.school_id from public.guardians g
where public._idl_phone(g.phone) in (select public._idl_phone(phone) from public.guardians where public._idl_nid(national_id) = public._idl_nid('1100000000'))
  and public._idl_nid(g.national_id) <> public._idl_nid('1100000000');
