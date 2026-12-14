CREATE OR REPLACE FUNCTION public._synthetic_visible(_school uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 select public.is_platform_admin() or exists(select 1 from schools s where s.id=_school and public.is_org_owner(s.org_id)) $$;
REVOKE ALL ON FUNCTION public._synthetic_visible(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public._synthetic_visible(uuid) TO authenticated, service_role;
CREATE POLICY synthetic_isolation ON public.students AS RESTRICTIVE FOR SELECT TO authenticated USING (NOT is_synthetic OR public._synthetic_visible(school_id));
CREATE POLICY synthetic_isolation ON public.guardians AS RESTRICTIVE FOR SELECT TO authenticated USING (NOT is_synthetic OR public._synthetic_visible(school_id));