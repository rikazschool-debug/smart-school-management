alter table public.sv_recommendations add column if not exists remedial_id uuid references public.edu_records(id);

create or replace function private.sv3_recommendation_link(_id uuid, _rev integer, _remedial uuid, _note text)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare r sv_recommendations; v sv_scheduled_visits; e edu_records; begin
 select * into r from sv_recommendations where id=_id for update; select * into v from sv_scheduled_visits where id=r.visit_id;
 if v.id is null or not private._sv3_visit_work(v) or r.responsible_id=auth.uid() then raise exception 'الربط للمشرف المخوّل غير المسؤول عن التوصية'; end if;
 if r.rev is distinct from _rev then raise exception 'تغيّرت النسخة؛ لم يُحفظ شيء'; end if;
 if r.state='completed' or r.state='referred' then raise exception 'التوصية مغلقة أو مرتبطة بخطة'; end if;
 if length(trim(coalesce(_note,'')))<3 then raise exception 'اكتب سبب الربط'; end if;
 select * into e from edu_records where id=_remedial;
 if e.id is null or e.school_id<>v.school_id or e.kind not in ('teacher_plan','student_plan') or not public._edu_read(e) then raise exception 'الخطة العلاجية غير متاحة في هذه المدرسة'; end if;
 update sv_recommendations set state='referred',remedial_id=e.id,verification_note=_note,verified_by=auth.uid(),verified_at=now(),rev=rev+1,updated_at=now() where id=_id;
 perform private._sv_ev(v.org_id,v.school_id,'scheduled_visit',v.id,'recommendation_state',jsonb_build_object('id',r.id,'before',r.state,'state','referred','remedial',e.id,'text',_note));
end $f$;
create or replace function public.sv3_recommendation_link(_id uuid, _rev integer, _remedial uuid, _note text) returns void language sql set search_path to 'public' as $f$select private.sv3_recommendation_link(_id,_rev,_remedial,_note)$f$;
revoke all on function private.sv3_recommendation_link(uuid,integer,uuid,text) from public, anon;
revoke all on function public.sv3_recommendation_link(uuid,integer,uuid,text) from public, anon;
grant execute on function public.sv3_recommendation_link(uuid,integer,uuid,text) to authenticated;
grant execute on function private.sv3_recommendation_link(uuid,integer,uuid,text) to authenticated;

create or replace function private.sv3_visit_get(_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
 declare v sv_scheduled_visits; begin select * into v from sv_scheduled_visits where id=_id;
 if not private._sv3_visit_read(v) then raise exception 'الزيارة غير موجودة أو لا تملك عرضها'; end if;
 return private._sv3_visit_json(v)||jsonb_build_object('recommendations',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('can_update',r.responsible_id=auth.uid(),'can_verify',private._sv3_visit_work(v) and r.responsible_id<>auth.uid(),'overdue',r.due<school_today() and r.state not in ('completed','referred'),'remedial_title',(select e.title from edu_records e where e.id=r.remedial_id and public._edu_read(e))) order by r.no) from sv_recommendations r where r.visit_id=_id and (private._sv3_visit_work(v) or r.responsible_id=auth.uid() or private._sv_is_teacher(v.teacher_id))),'[]'),
 'remedial_options',case when private._sv3_visit_work(v) then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'title',e.title) order by e.created_at desc) from edu_records e where e.school_id=v.school_id and e.kind in ('teacher_plan','student_plan') and public._edu_read(e)),'[]') else '[]'::jsonb end,
 'reflections',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('teacher',(select full_name from teachers where id=r.teacher_id))) from sv_visit_reflections r where r.visit_id=_id and (private._sv3_visit_work(v) or private._sv_is_teacher(r.teacher_id))),'[]'),
 'events',case when private._sv3_visit_work(v) then coalesce((select jsonb_agg(jsonb_build_object('action',action,'actor',private._sv_name(actor),'at',at,'details',details) order by at desc) from sv_events where entity='scheduled_visit' and entity_id=_id),'[]') else '[]'::jsonb end); end $function$;

create or replace function private.sv3_weekly_report(_org uuid, _from date)
returns jsonb language sql stable security definer set search_path to 'public' as $f$
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'school',(select name from schools where id=v.school_id),'teacher',(select coalesce(display_name,full_name) from teachers where id=v.teacher_id),'author',private._sv_name(v.author_id),'at',coalesce(v.actual_at,v.starts_at),'state',v.state,'kind',v.kind,
  'recommendations',coalesce((select jsonb_agg(jsonb_build_object('no',r.no,'action',r.action,'due',r.due,'state',r.state,'reply',r.update_note,'verification',r.verification_note,'remedial_title',(select e.title from edu_records e where e.id=r.remedial_id and public._edu_read(e))) order by r.no) from sv_recommendations r where r.visit_id=v.id),'[]')) order by coalesce(v.actual_at,v.starts_at)),'[]')
 from sv_scheduled_visits v where v.org_id=_org and private._sv3_visit_work(v)
  and (coalesce(v.actual_at,v.starts_at) at time zone 'Asia/Riyadh')::date >= _from and (coalesce(v.actual_at,v.starts_at) at time zone 'Asia/Riyadh')::date < _from+7 $f$;
create or replace function public.sv3_weekly_report(_org uuid, _from date) returns jsonb language sql stable set search_path to 'public' as $f$select private.sv3_weekly_report(_org,_from)$f$;
revoke all on function private.sv3_weekly_report(uuid,date) from public, anon;
revoke all on function public.sv3_weekly_report(uuid,date) from public, anon;
grant execute on function public.sv3_weekly_report(uuid,date) to authenticated;
grant execute on function private.sv3_weekly_report(uuid,date) to authenticated;