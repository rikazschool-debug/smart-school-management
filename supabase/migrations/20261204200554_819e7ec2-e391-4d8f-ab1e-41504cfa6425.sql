create or replace function private.sv3_visit_act(_id uuid,_rev integer,_action text,_text text default null) returns uuid language plpgsql security definer set search_path=public as $$
declare v sv_scheduled_visits; rid uuid; k text; d jsonb;
begin
 select * into v from sv_scheduled_visits where id=_id for update;
 if not private._sv3_visit_work(v) then raise exception 'غير مصرح'; end if;
 if v.rev is distinct from _rev then raise exception 'تغيّرت النسخة؛ أعد تحميلها'; end if;
 if _action='cancel' then
  if v.state<>'scheduled' or length(trim(coalesce(_text,'')))<3 then raise exception 'إلغاء الزيارة المجدولة يحتاج سببًا'; end if;
  update sv_scheduled_visits set state='cancelled',reason=_text,rev=rev+1,updated_at=now() where id=_id;
 elsif _action='execute' then
  if v.state<>'scheduled' then raise exception 'تُنفّذ الزيارة المجدولة فقط'; end if;
  k:=case when v.kind='peer' then 'peer_visit_form' when (private._sv_form_for(v.org_id,v.school_id,'teacher_followup_card')).id is not null then 'teacher_followup_card' else 'support_visit' end;
  d:=jsonb_build_object('scheduled_at',v.starts_at,'actual_at',now(),'lesson',v.purpose,'lesson_title',v.purpose,'visit_kind','مجدولة','visit_date',(v.starts_at at time zone 'Asia/Riyadh')::date,
   'visit_day',(array['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'])[extract(dow from (v.starts_at at time zone 'Asia/Riyadh'))::int+1],
   'teacher_visited',(select coalesce(display_name,full_name) from teachers where id=v.teacher_id),
   'teacher_visitor',case when v.kind='peer' and cardinality(v.participant_ids)=1 then (select coalesce(display_name,full_name) from teachers where id=v.participant_ids[1]) end,
   'class_name',(select se.name from courses c join sections se on se.id=c.section_id where c.id=v.course_id),
   'subject',(select s.name from courses c join subjects s on s.id=c.subject_id where c.id=v.course_id));
  rid:=private._sv3_new_record(v.school_id,k,v.teacher_id,d);
  update sv_scheduled_visits set state='executed',actual_at=now(),record_id=rid,rev=rev+1,updated_at=now() where id=_id;
 else raise exception 'إجراء غير صالح'; end if;
 perform private._sv_ev(v.org_id,v.school_id,'scheduled_visit',v.id,_action,jsonb_build_object('reason',_text,'record_id',rid));
 return rid;
end $$;