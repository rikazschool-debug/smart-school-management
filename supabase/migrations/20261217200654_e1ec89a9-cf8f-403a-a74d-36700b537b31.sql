CREATE OR REPLACE FUNCTION public._gb_read(_course uuid, _school uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Teacher access comes only from _gb_teacher, which requires a live approved assignment (assignment_live).
  select public._gb_admin(_school) or public.is_org_owner(public.school_org(_school)) or public._gb_teacher(_course)
    or public._gb_dept(_course) or (public.has_school_role(_school, array['supervisor']::public.app_role[]) and public.is_supervised_course(_course))
$function$;