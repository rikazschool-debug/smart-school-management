CREATE OR REPLACE FUNCTION public.workspace_day_allowed(_school uuid,_date date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND NOT EXISTS (SELECT 1 FROM academic_years y WHERE y.school_id=_school AND _date BETWEEN y.start_date AND y.end_date AND NOT public.year_allowed(y.id));
$$;
REVOKE ALL ON FUNCTION public.workspace_day_allowed(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.workspace_day_allowed(uuid,date) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.att_day_rows(_school uuid, _from date, _to date, _status text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, date date, status text, late_minutes integer, first_in_at timestamp with time zone, source text, note text, student_id uuid, student_name text, section text, escalated_at timestamp with time zone, escalation_note text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select a.id, a.date, a.status, a.late_minutes, a.first_in_at, a.source, a.note, a.student_id, s.full_name, public._att_section(s.id), a.escalated_at, a.escalation_note
  from attendance_days a join students s on s.id=a.student_id
  where public.workspace_day_allowed(a.school_id,a.date) and a.school_id=_school and a.date between _from and _to and (_status is null or a.status=_status)
    and _to - _from <= 366
    and (public.att_gate(_school) or public.att_approver(_school) or public.att_counselor(_school) or public.perm_allows(_school,'attendance','view'))
  order by a.date desc, s.full_name limit 5000 $function$;
CREATE OR REPLACE FUNCTION public.attendance_board(_school uuid, _date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when not public.workspace_day_allowed(_school,_date) or not (public.att_gate(_school) or public.att_approver(_school) or public.att_counselor(_school) or public.perm_allows(_school,'attendance','view')) then null else jsonb_build_object(
    'expected', (select count(*) from public._att_expected(_school, _date)),
    'not_yet', (select count(*) from public._att_expected(_school, _date) x where not exists(select 1 from attendance_days a where a.student_id=x and a.date=_date)),
    'present', (select count(*) from attendance_days where school_id=_school and date=_date and status='present'),
    'late', (select count(*) from attendance_days where school_id=_school and date=_date and status='late'),
    'pending_review', (select count(*) from attendance_days where school_id=_school and date=_date and status='pending_review'),
    'escalated', (select count(*) from attendance_days where school_id=_school and date=_date and status='pending_review' and escalated_at is not null),
    'absent', (select count(*) from attendance_days where school_id=_school and date=_date and status='absent'),
    'excused', (select count(*) from attendance_days where school_id=_school and date=_date and status='excused'),
    'in_school_absent', (select count(*) from attendance_days where school_id=_school and date=_date and status='in_school_absent'),
    'recorded', (select count(*) from attendance_days where school_id=_school and date=_date),
    'inside', (select count(*) from (select distinct on (student_id) kind from gate_movements where school_id=_school and date=_date order by student_id, at desc) z where kind <> 'out'),
    'early_out', (select count(distinct student_id) from gate_movements where school_id=_school and date=_date and kind='out'),
    'open_requests', (select count(*) from pickup_requests where school_id=_school and req_date=_date and status in ('submitted','under_review','approved','arrived','preparing','ready')),
    'pending_corrections', (select count(*) from attendance_corrections where school_id=_school and status='pending'),
    'school_day', (select public.att_is_school_day(p, _date) from (select public.attendance_policy(_school, _date) p) z),
    'policy', (select to_jsonb(public.attendance_policy(_school, _date)))) end $function$;
CREATE OR REPLACE FUNCTION public.family_attendance(_student uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d date := school_today();
begin
  if not (public.is_guardian_of(_student) or public.is_student_self(_student)) then raise exception 'not_allowed' using errcode='42501'; end if;
  if not exists(select 1 from enrollments e where e.student_id=_student and e.status='active' and e.start_date<=d and (e.end_date is null or e.end_date>=d)) then raise exception 'not_allowed' using errcode='42501'; end if;
  return jsonb_build_object('today', d,
    'today_row', (select jsonb_build_object('status', status, 'note', note, 'recorded_at', created_at, 'updated_at', updated_at, 'source', source) from attendance_days where student_id=_student and public.workspace_day_allowed(school_id,date) and date=d),
    'history', coalesce((select jsonb_agg(jsonb_build_object('date', date, 'status', status, 'note', note, 'recorded_at', created_at, 'updated_at', updated_at) order by date desc)
       from attendance_days where student_id=_student and public.workspace_day_allowed(school_id,date) and date < d and date >= d - 30), '[]'));
end $function$;
CREATE OR REPLACE FUNCTION public.homework_list_year(_year uuid, _school uuid, _course uuid, _status text, _q text, _limit integer, _offset integer, _kind text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, title text, course_id uuid, subject text, section text, status text, published_at timestamp with time zone, available_from timestamp with time zone, due_at timestamp with time zone, max_score numeric, targets integer, submitted integer, not_submitted integer, late integer, to_grade integer, unpublished integer, published_results integer, avg_pct numeric, is_teacher boolean, total bigint, kind text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with base as (
    select h.* from homework h
    where h.year_id=_year and public.year_allowed(_year) and h.school_id=_school and (_course is null or h.course_id=_course) and (_status is null or h.status=_status) and (_kind is null or h.kind=_kind)
      and (_q is null or h.title ilike '%' || _q || '%') and hw_staff(h.id)
  )
  select b.id, b.title, b.course_id, sj.name, _section_title(b.section_id), b.status, b.published_at, b.available_from, b.due_at, b.max_score,
    (select count(*) from homework_targets t where t.homework_id=b.id and t.removed_at is null)::int,
    (select count(*) from homework_submissions s where s.homework_id=b.id and s.attempt_count>0)::int,
    (select count(*) from homework_targets t where t.homework_id=b.id and t.removed_at is null and not exists(select 1 from homework_submissions s where s.homework_id=b.id and s.student_id=t.student_id and s.attempt_count>0))::int,
    (select count(distinct a.submission_id) from homework_attempts a where a.homework_id=b.id and a.is_late)::int,
    (select count(*) from homework_submissions s where s.homework_id=b.id and s.status in ('submitted','resubmitted','paper')
       and not exists(select 1 from homework_grades g where g.submission_id=s.id and g.status in ('graded','published') and not g.needs_review))::int,
    (select count(*) from homework_grades g where g.homework_id=b.id and g.status='graded' and g.published_at is null)::int,
    (select count(*) from homework_grades g where g.homework_id=b.id and g.published_at is not null)::int,
    (select round(avg(g.score / b.max_score * 100), 1) from homework_grades g where g.homework_id=b.id and g.published_at is not null and g.score is not null and b.max_score is not null),
    is_course_teacher(b.course_id),
    count(*) over (), b.kind
  from base b join courses c on c.id=b.course_id join subjects sj on sj.id=c.subject_id
  order by b.due_at desc
  limit least(coalesce(_limit,25),100) offset coalesce(_offset,0) $function$;
REVOKE ALL ON FUNCTION public.homework_list_year(uuid,uuid,uuid,text,text,integer,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.homework_list_year(uuid,uuid,uuid,text,text,integer,integer,text) TO authenticated,service_role;
CREATE POLICY "Workspace closed year reads" ON public.attendance_days AS RESTRICTIVE FOR SELECT TO authenticated USING (public.workspace_day_allowed(school_id,date));
CREATE POLICY "Workspace closed year reads" ON public.gradebooks AS RESTRICTIVE FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.grade_periods p WHERE p.id=period_id AND public.year_allowed(p.year_id)));
CREATE POLICY "Workspace closed year reads" ON public.grade_periods AS RESTRICTIVE FOR SELECT TO authenticated USING (public.year_allowed(year_id));
CREATE POLICY "Workspace closed year reads" ON public.grade_plans AS RESTRICTIVE FOR SELECT TO authenticated USING (public.year_allowed(year_id));