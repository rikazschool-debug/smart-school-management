create or replace function private.sv3_weekly_report(_org uuid, _from date)
returns jsonb language sql stable security definer set search_path to 'public' as $f$
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'school',(select name from schools where id=v.school_id),'school_id',v.school_id,'teacher',(select coalesce(display_name,full_name) from teachers where id=v.teacher_id),'author',private._sv_name(v.author_id),'at',coalesce(v.actual_at,v.starts_at),'state',v.state,'kind',v.kind,
  'recommendations',coalesce((select jsonb_agg(jsonb_build_object('no',r.no,'action',r.action,'due',r.due,'state',r.state,'reply',r.update_note,'verification',r.verification_note,'remedial_title',(select e.title from edu_records e where e.id=r.remedial_id and public._edu_read(e))) order by r.no) from sv_recommendations r where r.visit_id=v.id),'[]')) order by coalesce(v.actual_at,v.starts_at)),'[]')
 from sv_scheduled_visits v where v.org_id=_org and private._sv3_visit_work(v)
  and (coalesce(v.actual_at,v.starts_at) at time zone 'Asia/Riyadh')::date >= _from and (coalesce(v.actual_at,v.starts_at) at time zone 'Asia/Riyadh')::date < _from+7 $f$;
revoke all on function private.sv3_weekly_report(uuid,date) from public, anon;
grant execute on function private.sv3_weekly_report(uuid,date) to authenticated;