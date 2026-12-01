-- Before the Dec 1 workspace-year read gates; function EXECUTE rights remain unchanged.
CREATE OR REPLACE FUNCTION public.att_day_rows(_school uuid, _from date, _to date, _status text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, date date, status text, late_minutes integer, first_in_at timestamp with time zone, source text, note text, student_id uuid, student_name text, section text, escalated_at timestamp with time zone, escalation_note text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select a.id, a.date, a.status, a.late_minutes, a.first_in_at, a.source, a.note, a.student_id, s.full_name, public._att_section(s.id), a.escalated_at, a.escalation_note
  from attendance_days a join students s on s.id=a.student_id
  where a.school_id=_school and a.date between _from and _to and (_status is null or a.status=_status)
    and _to - _from <= 366
    and (public.att_gate(_school) or public.att_approver(_school) or public.att_counselor(_school) or public.perm_allows(_school,'attendance','view'))
  order by a.date desc, s.full_name limit 5000 $function$;

CREATE OR REPLACE FUNCTION public.attendance_board(_school uuid, _date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when not (public.att_gate(_school) or public.att_approver(_school) or public.att_counselor(_school) or public.perm_allows(_school,'attendance','view')) then null else jsonb_build_object(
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
  return jsonb_build_object('today', d,
    'today_row', (select jsonb_build_object('status', status, 'note', note, 'recorded_at', created_at, 'updated_at', updated_at, 'source', source) from attendance_days where student_id=_student and date=d),
    'history', coalesce((select jsonb_agg(jsonb_build_object('date', date, 'status', status, 'note', note, 'recorded_at', created_at, 'updated_at', updated_at) order by date desc)
       from attendance_days where student_id=_student and date < d and date >= d - 30), '[]'));
end $function$;
REVOKE ALL ON FUNCTION public.att_day_rows(uuid,date,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.att_day_rows(uuid,date,date,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.attendance_board(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.attendance_board(uuid,date) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.family_attendance(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.family_attendance(uuid) TO authenticated,service_role;
DROP POLICY IF EXISTS "Workspace closed year reads" ON public.attendance_days;
DROP POLICY IF EXISTS "Workspace closed year reads" ON public.gradebooks;
DROP POLICY IF EXISTS "Workspace closed year reads" ON public.grade_periods;
DROP POLICY IF EXISTS "Workspace closed year reads" ON public.grade_plans;
