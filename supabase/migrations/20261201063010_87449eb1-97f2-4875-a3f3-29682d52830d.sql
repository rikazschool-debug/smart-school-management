ALTER TABLE public.year_access ADD COLUMN IF NOT EXISTS can_edit boolean NOT NULL DEFAULT false;

DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT * FROM public.year_access WHERE role IS NOT NULL LOOP
    PERFORM public._access_audit(school_org(r.school_id), r.school_id, 'year_access_role_retired', null, null, null, jsonb_build_object('year', r.year_id, 'role', r.role, 'allow', r.allow), null, 'role-based year grants retired');
  END LOOP;
  DELETE FROM public.year_access WHERE role IS NOT NULL;
END $$;

CREATE OR REPLACE FUNCTION public.year_allowed(_year uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  with y as (select id, school_id, status from academic_years where id=_year)
  select case when not exists(select 1 from y) then false
    when is_org_owner(school_org((select school_id from y))) then true
    when (select status from y) <> 'closed' then true
    else coalesce((select a.allow from year_access a, y where a.year_id=y.id and a.user_id=auth.uid() limit 1), false) end $function$;

CREATE OR REPLACE FUNCTION public.year_writable(_year uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  with y as (select id, school_id, status from academic_years where id=_year)
  select case when _year is null or not exists(select 1 from y) then true
    when auth.uid() is null then true
    when is_org_owner(school_org((select school_id from y))) then true
    when (select status from y) <> 'closed' then true
    else coalesce((select a.allow and a.can_edit from year_access a, y where a.year_id=y.id and a.user_id=auth.uid() limit 1), false) end $function$;
REVOKE EXECUTE ON FUNCTION public.year_writable(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.year_writable(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.year_access_level(_school uuid, _years uuid[], _user uuid, _level text)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare o uuid := school_org(_school); yid uuid; n int := 0; prev text;
begin
  if o is null or not is_org_owner(o) then raise exception 'هذا الإجراء لمدير النظام فقط' using errcode='42501'; end if;
  if _user is null then raise exception 'اخ��ر المستخدم بالاسم'; end if;
  if _level not in ('closed','view','edit') then raise exception 'مستوى غير صالح'; end if;
  if not exists(select 1 from memberships where user_id=_user and org_id=o) then raise exception 'المستخدم ليس من هذه المجموعة'; end if;
  foreach yid in array coalesce(_years,'{}') loop
    if not exists(select 1 from academic_years where id=yid and school_id=_school) then raise exception 'العام لا يتبع هذه المدرسة'; end if;
    select case when not allow then 'closed' when can_edit then 'edit' else 'view' end into prev from year_access where year_id=yid and user_id=_user;
    if _level = 'closed' then
      delete from year_access where year_id=yid and user_id=_user;
    else
      insert into year_access(school_id,year_id,user_id,allow,can_edit,set_by) values (_school,yid,_user,true,_level='edit',auth.uid())
        on conflict (year_id, user_id) where user_id is not null do update set allow=true, can_edit=excluded.can_edit, set_by=excluded.set_by, updated_at=now();
    end if;
    perform _access_audit(o, _school, 'year_access_level', _user, null, null, jsonb_build_object('year', yid, 'level', coalesce(prev,'closed')), jsonb_build_object('year', yid, 'level', _level), null);
    n := n + 1;
  end loop;
  return n;
end $function$;
REVOKE EXECUTE ON FUNCTION public.year_access_level(uuid, uuid[], uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.year_access_level(uuid, uuid[], uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.year_access_set(_school uuid, _years uuid[], _user uuid, _role app_role, _allow boolean)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if _role is not null then raise exception 'المنح بالدور أُلغي؛ امنح الوصول لمستخدم بعينه' using errcode='42501'; end if;
  return year_access_level(_school, _years, _user, case when _allow is null then 'closed' when _allow then 'view' else 'closed' end);
end $function$;

CREATE OR REPLACE FUNCTION public._year_write_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare y uuid;
begin
  y := case when tg_op = 'DELETE' then (to_jsonb(old)->>'year_id')::uuid else (to_jsonb(new)->>'year_id')::uuid end;
  if not year_writable(y) then raise exception 'العام الدراسي مغلق: لديك صلاحية العرض فقط' using errcode='42501'; end if;
  if tg_op = 'UPDATE' and (to_jsonb(old)->>'year_id') is distinct from (to_jsonb(new)->>'year_id') and not year_writable((to_jsonb(old)->>'year_id')::uuid) then
    raise exception 'العام الدراسي مغلق: لديك صلاحية العرض فقط' using errcode='42501'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $function$;
REVOKE EXECUTE ON FUNCTION public._year_write_guard() FROM public, anon, authenticated;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['courses','enrollments','grade_periods','grade_plans','homework','sections','sf_prices','timetables','terms'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS _year_write_guard ON public.%I', t);
    EXECUTE format('CREATE TRIGGER _year_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public._year_write_guard()', t);
  END LOOP;
END $$;