-- security-selected: organization activation and immediate teacher revocation
CREATE OR REPLACE FUNCTION public._org_activation_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
begin
  if new.is_active is distinct from old.is_active
     and current_user not in ('postgres','service_role')
     and not public.is_platform_admin() then
    raise exception 'تغيير حالة تنشيط المنشأة يتطلب مدير المنصة' using errcode='42501';
  end if;
  return new;
end
$function$;
REVOKE ALL ON FUNCTION public._org_activation_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._org_activation_guard() TO service_role;
DROP TRIGGER IF EXISTS org_activation_guard ON public.organizations;
CREATE TRIGGER org_activation_guard
BEFORE UPDATE OF is_active ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public._org_activation_guard();

CREATE OR REPLACE FUNCTION public.is_teacher_of_student(_student uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select exists(select 1 from enrollments e join courses c on c.section_id=e.section_id and c.year_id=e.year_id
    join teacher_assignments a on a.course_id=c.id and a.status='approved' and public.assignment_live(a.start_date, a.end_date)
    join teachers t on t.id=a.teacher_id
    where e.student_id=_student and e.status='active' and t.user_id=auth.uid()
      and exists(select 1 from memberships m where m.user_id=auth.uid() and m.school_id=t.school_id
        and m.role='teacher' and m.is_active and not m.branch_suspended))
    or exists(select 1 from students s where s.id=_student and public._owner_of_school(s.school_id))
$function$;

CREATE OR REPLACE FUNCTION public._student_read_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select e.student_id from enrollments e join courses c on c.section_id=e.section_id and c.year_id=e.year_id
    join teacher_assignments a on a.course_id=c.id and a.status='approved' and public.assignment_live(a.start_date, a.end_date)
    join teachers t on t.id=a.teacher_id
    where e.status='active' and t.user_id=auth.uid()
      and exists(select 1 from memberships m where m.user_id=auth.uid() and m.school_id=t.school_id
        and m.role='teacher' and m.is_active and not m.branch_suspended)
  union
  select sg.student_id from student_guardians sg join guardians g on g.id=sg.guardian_id
    where g.user_id=auth.uid() and sg.can_follow and sg.verified
  union
  select st.id from students st where st.user_id=auth.uid()
  union
  select e.student_id from enrollments e join courses c on c.section_id=e.section_id and c.year_id=e.year_id
    where e.status='active' and public.is_supervised_course(c.id)
$function$;