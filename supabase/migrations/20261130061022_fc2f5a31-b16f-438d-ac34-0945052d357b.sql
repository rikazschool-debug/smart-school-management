CREATE TABLE public.school_year_grades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  grade_id uuid NOT NULL REFERENCES public.grades(id) ON DELETE CASCADE,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (year_id, grade_id)
);
GRANT SELECT ON public.school_year_grades TO authenticated;
GRANT ALL ON public.school_year_grades TO service_role;
ALTER TABLE public.school_year_grades ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read offered grades" ON public.school_year_grades FOR SELECT TO authenticated USING (public.can_manage_students(school_id) OR public.staff_view(school_id));

CREATE OR REPLACE FUNCTION public._grade_offered(_year uuid, _grade uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select not exists(select 1 from school_year_grades where year_id=_year) or exists(select 1 from school_year_grades where year_id=_year and grade_id=_grade) $$;
REVOKE EXECUTE ON FUNCTION public._grade_offered(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public._grade_offered(uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.school_year_grades_set(_school uuid, _year uuid, _grades uuid[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
declare _org uuid; _before jsonb; n int;
begin
  select org_id into _org from schools where id=_school;
  if _org is null or not is_org_owner(_org) then raise exception 'هذا الإجراء لمدير النظام فقط' using errcode='42501'; end if;
  if not exists(select 1 from academic_years where id=_year and school_id=_school) then raise exception 'العام لا يتبع هذه المدرسة'; end if;
  if exists(select 1 from unnest(coalesce(_grades,'{}')) g where not exists(select 1 from grades where id=g and school_id=_school)) then raise exception 'صف لا يتبع هذه المدرسة'; end if;
  if exists(select 1 from sections s where s.year_id=_year and s.school_id=_school and coalesce(array_length(_grades,1),0)>0 and not (s.grade_id = any(_grades))) then raise exception 'يوجد شعب في هذا العام لصف غير مختار؛ احذفها أو أبقِ الصف'; end if;
  select coalesce(jsonb_agg(grade_id),'[]') into _before from school_year_grades where year_id=_year;
  delete from school_year_grades where year_id=_year;
  insert into school_year_grades(school_id,year_id,grade_id,created_by) select _school,_year,g,auth.uid() from unnest(coalesce(_grades,'{}')) g;
  get diagnostics n = row_count;
  perform _access_audit(_org,_school,'school_year_grades',null,null,null,jsonb_build_object('year',_year,'grades',_before),jsonb_build_object('year',_year,'grades',to_jsonb(coalesce(_grades,'{}'))),null);
  return n;
end $$;
REVOKE EXECUTE ON FUNCTION public.school_year_grades_set(uuid,uuid,uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.school_year_grades_set(uuid,uuid,uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._section_grade_offered_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
begin
  if not _grade_offered(NEW.year_id, NEW.grade_id) then raise exception 'هذا الصف غير متاح في هذا العام الدراسي'; end if;
  return NEW;
end $$;
REVOKE EXECUTE ON FUNCTION public._section_grade_offered_trg() FROM public, anon, authenticated;
CREATE TRIGGER section_grade_offered BEFORE INSERT OR UPDATE OF grade_id, year_id ON public.sections FOR EACH ROW EXECUTE FUNCTION public._section_grade_offered_trg();

CREATE OR REPLACE FUNCTION public.promo_preview(_school uuid, _from_year uuid, _to_year uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not can_place_students(_school) then raise exception 'ليست لديك صلاحية ا��تس��ين' using errcode='42501'; end if;
  if not exists(select 1 from academic_years where id=_from_year and school_id=_school) or not exists(select 1 from academic_years where id=_to_year and school_id=_school and status<>'closed') or _from_year=_to_year then raise exception 'اختر عامًا مصدرًا وعامًا جديدًا صحيحين'; end if;
  return coalesce((select jsonb_agg(r order by r->>'grade_order', r->>'name') from (
    select jsonb_build_object('student', s.id, 'name', s.full_name, 'national_id', s.national_id, 'enrollment', e.id,
      'grade_id', sec.grade_id, 'grade', gr.name, 'section', sec.name, 'grade_order', lpad(coalesce(gr.sort_order,0)::text,4,'0'),
      'next_grade_id', ng.id, 'next_grade', ng.name, 'repeat_offered', _grade_offered(_to_year, sec.grade_id),
      'done', pi.action, 'done_section', ps.name) r
    from enrollments e join students s on s.id=e.student_id join sections sec on sec.id=e.section_id join grades gr on gr.id=sec.grade_id
    left join lateral (select g.id, g.name from grades g where g.id=_promo_next_grade(_school, sec.grade_id) and _grade_offered(_to_year, g.id)) ng on true
    left join promo_items pi on pi.student_id=s.id and pi.to_year_id=_to_year
    left join sections ps on ps.id=pi.to_section_id
    where e.school_id=_school and e.year_id=_from_year
      and e.id = (select e2.id from enrollments e2 where e2.student_id=s.id and e2.year_id=_from_year order by (e2.status='active') desc, e2.start_date desc, e2.created_at desc limit 1)
      and not exists(select 1 from student_withdrawals w where w.enrollment_id=e.id)
      and s.status not in ('withdrawn','graduated','transferred')) q), '[]'::jsonb);
end $function$;