create function private._sv3_remedial_json(r public.sv_recommendations) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare e edu_records; m edu_measures; readable boolean:=false;
begin
 if r.remedial_id is null then return '{}'::jsonb; end if;
 select * into e from edu_records where id=r.remedial_id;
 if e.id is null then return jsonb_build_object('remedial_linked_at',r.verified_at); end if;
 readable:=public._edu_read(e);
 if readable then select * into m from edu_measures where record_id=e.id order by measured_on desc,created_at desc limit 1; end if;
 return jsonb_build_object(
  'remedial_linked_at',r.verified_at,
  'remedial_title',case when readable then e.title else null end,
  'remedial_status',case when readable then e.status else null end,
  'remedial_measure',case when readable and m.id is not null then jsonb_build_object('phase',m.phase,'scale',m.scale,'score',m.score,'total',m.total,'level',m.level,'scale_label',m.scale_label,'tool',m.tool,'measured_on',m.measured_on,'goal_index',m.goal_index) else null end);
end $$;
revoke all on function private._sv3_remedial_json(public.sv_recommendations) from public,anon,authenticated;
grant execute on function private._sv3_remedial_json(public.sv_recommendations) to service_role;

create or replace function private.sv3_visit_get(_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v sv_scheduled_visits;
begin
 select * into v from sv_scheduled_visits where id=_id;
 if not private._sv3_visit_read(v) then raise exception 'الزيارة غير موجودة أو لا تملك عرضها'; end if;
 return private._sv3_visit_json(v)||jsonb_build_object(
  'recommendations',coalesce((select jsonb_agg(to_jsonb(r)||private._sv3_remedial_json(r)||jsonb_build_object('can_update',r.responsible_id=auth.uid(),'can_verify',private._sv3_visit_work(v) and r.responsible_id<>auth.uid(),'overdue',r.due<school_today() and r.state not in ('completed','referred')) order by r.no) from sv_recommendations r where r.visit_id=_id and (private._sv3_visit_work(v) or r.responsible_id=auth.uid() or private._sv_is_teacher(v.teacher_id))),'[]'),
  'remedial_options',case when private._sv3_visit_work(v) then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'title',e.title) order by e.created_at desc) from edu_records e where e.school_id=v.school_id and e.kind in ('teacher_plan','student_plan') and public._edu_read(e)),'[]') else '[]'::jsonb end,
  'reflections',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('teacher',(select full_name from teachers where id=r.teacher_id))) from sv_visit_reflections r where r.visit_id=_id and (private._sv3_visit_work(v) or private._sv_is_teacher(r.teacher_id))),'[]'),
  'events',case when private._sv3_visit_work(v) then coalesce((select jsonb_agg(jsonb_build_object('action',action,'actor',private._sv_name(actor),'at',at,'details',details) order by at desc) from sv_events where entity='scheduled_visit' and entity_id=_id),'[]') else '[]'::jsonb end);
end $$;
revoke all on function private.sv3_visit_get(uuid) from public,anon;
grant execute on function private.sv3_visit_get(uuid) to authenticated;