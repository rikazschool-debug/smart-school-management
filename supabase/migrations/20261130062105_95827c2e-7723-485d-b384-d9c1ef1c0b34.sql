CREATE OR REPLACE FUNCTION public.promo_preview(_school uuid, _from_year uuid, _to_year uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not can_place_students(_school) then raise exception 'ليست لديك صلاحية التسكين' using errcode='42501'; end if;
  if not exists(select 1 from academic_years where id=_from_year and school_id=_school) or not exists(select 1 from academic_years where id=_to_year and school_id=_school and status<>'closed') or _from_year=_to_year then raise exception 'اختر ��ام��ا مصدرًا وعامًا جديدًا صحيحين'; end if;
  return coalesce((select jsonb_agg(r order by r->>'grade_order', r->>'name') from (
    select jsonb_build_object('student', s.id, 'name', s.full_name, 'national_id', s.national_id, 'enrollment', e.id,
      'grade_id', sec.grade_id, 'grade', gr.name, 'section', sec.name, 'grade_order', lpad(coalesce(gr.sort_order,0)::text,4,'0'),
      'next_grade_id', ng.id, 'next_grade', ng.name, 'repeat_offered', _grade_offered(_to_year, sec.grade_id),
      'done', pi.action, 'done_section', ps.name, 'done_item', pi.id, 'done_grade_id', pi.to_grade_id) r
    from enrollments e join students s on s.id=e.student_id join sections sec on sec.id=e.section_id join grades gr on gr.id=sec.grade_id
    left join lateral (select g.id, g.name from grades g where g.id=_promo_next_grade(_school, sec.grade_id) and _grade_offered(_to_year, g.id)) ng on true
    left join promo_items pi on pi.student_id=s.id and pi.to_year_id=_to_year
    left join sections ps on ps.id=pi.to_section_id
    where e.school_id=_school and e.year_id=_from_year
      and e.id = (select e2.id from enrollments e2 where e2.student_id=s.id and e2.year_id=_from_year order by (e2.status='active') desc, e2.start_date desc, e2.created_at desc limit 1)
      and not exists(select 1 from student_withdrawals w where w.enrollment_id=e.id)
      and (s.status not in ('withdrawn','graduated','transferred') or pi.id is not null)) q), '[]'::jsonb);
end $function$;