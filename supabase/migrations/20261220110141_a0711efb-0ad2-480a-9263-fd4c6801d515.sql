CREATE OR REPLACE FUNCTION public._la_read(_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $function$
  SELECT EXISTS(SELECT 1 FROM public.lesson_attendance a WHERE a.id=_id AND (
    public.staff_view(a.school_id)
    OR EXISTS(SELECT 1 FROM public.teachers t WHERE t.id=a.teacher_id AND t.user_id=auth.uid())
    OR (a.kind='daily' AND public._la_mine(a.slot_id,a.date))
    OR public.is_supervised_course(a.course_id) OR public.is_dept_course(a.course_id)));
$function$;