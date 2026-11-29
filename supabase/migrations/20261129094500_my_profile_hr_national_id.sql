-- Additive: my_profile also returns the caller's own national_id from their HR employee record
-- (the same hr_employees.national_id that staff_hr_identity shows on the web staff table).
-- Only fills national_id when the profile does not already have one. Nothing else changes.
-- Based on supabase/migrations/20261103064446_f3618782-b12a-4f68-995f-aa653044edaa.sql (the latest my_profile).
create or replace function public.my_profile(_school uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); r jsonb := '{}'::jsonb; t record; s record; g record; hid text;
begin
  if me is null then raise exception 'يجب تسجيل الدخول'; end if;
  select jsonb_build_object('full_name', p.full_name, 'phone', coalesce(p.phone, u.phone), 'email', coalesce(p.email, u.email), 'avatar_path', p.avatar_path,
    'roles', (select coalesce(jsonb_agg(distinct m.role),'[]') from memberships m where m.user_id=me and m.is_active and (m.school_id=_school or m.school_id is null)))
    into r from auth.users u left join profiles p on p.id=u.id where u.id=me;
  select * into t from teachers where user_id=me and school_id=_school limit 1;
  if t.id is not null then
    r := r || jsonb_build_object('national_id', t.national_id, 'phone', coalesce(r->>'phone', t.phone), 'full_name', coalesce(r->>'full_name', t.full_name),
      'specialization', t.specialization, 'department', (select name from departments where id=t.department_id),
      'stages', (select coalesce(jsonb_agg(distinct st.name),'[]') from teacher_assignments a join courses c on c.id=a.course_id join sections se on se.id=c.section_id
                 join grades gr on gr.id=se.grade_id join stages st on st.id=gr.stage_id
                 where a.teacher_id=t.id and a.status='approved' and assignment_live(a.start_date, a.end_date)));
  end if;
  if exists(select 1 from memberships m where m.user_id=me and m.school_id=_school and m.role='vice_principal' and m.is_active) then
    r := r || jsonb_build_object('stages', coalesce(nullif(r->'stages','[]'::jsonb), (select coalesce(jsonb_agg(distinct st.name),'[]') from vice_scopes v
      join teacher_assignments a on a.teacher_id=v.teacher_id and a.status='approved' join courses c on c.id=a.course_id join sections se on se.id=c.section_id
      join grades gr on gr.id=se.grade_id join stages st on st.id=gr.stage_id where v.vice_user_id=me and v.school_id=_school)));
  end if;
  select * into s from students where user_id=me and school_id=_school limit 1;
  if s.id is not null then
    r := r || jsonb_build_object('national_id', s.national_id, 'full_name', coalesce(r->>'full_name', s.full_name),
      'section', (select st.name||' / '||gr.name||' / '||se.name from enrollments e join sections se on se.id=e.section_id join grades gr on gr.id=se.grade_id join stages st on st.id=gr.stage_id
                  where e.student_id=s.id and e.status='active' order by e.created_at desc limit 1));
  end if;
  select * into g from guardians where user_id=me and school_id=_school limit 1;
  if g.id is not null then
    r := r || jsonb_build_object('national_id', coalesce(r->>'national_id', g.national_id), 'phone', coalesce(r->>'phone', g.phone), 'full_name', coalesce(r->>'full_name', g.full_name),
      'children', (select coalesce(jsonb_agg(x.full_name order by x.full_name),'[]') from student_guardians sg join students x on x.id=sg.student_id where sg.guardian_id=g.id and sg.verified));
  end if;
  -- NEW: staff HR record of the caller (own row only), used only when no national_id was found above
  if coalesce(r->>'national_id','') = '' then
    select e.national_id into hid from hr_employees e
      where e.user_id=me and e.org_id=public.school_org(_school) and e.status='active' and e.national_id is not null limit 1;
    if hid is not null then r := r || jsonb_build_object('national_id', hid); end if;
  end if;
  return r;
end $$;
revoke all on function public.my_profile(uuid) from public, anon;
grant execute on function public.my_profile(uuid) to authenticated;
