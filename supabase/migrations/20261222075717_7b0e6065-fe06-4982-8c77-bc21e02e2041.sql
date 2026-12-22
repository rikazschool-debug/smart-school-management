create function private._sanad_service_display(_kind text,_p jsonb,_school uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare r edu_records; sl timetable_slots; a teacher_absences; x substitutions; sid uuid; out jsonb:='[]';
begin
 if _kind in ('substitute_assign','substitute_cancel') then
   if _kind='substitute_cancel' then select * into x from substitutions where id=(_p->>'substitutionId')::uuid and school_id=_school; select * into sl from timetable_slots where id=x.slot_id; select * into a from teacher_absences where id=x.absence_id; sid:=x.substitute_teacher_id;
   else select * into sl from timetable_slots where id=(_p->>'slotId')::uuid and school_id=_school; select * into a from teacher_absences where id=(_p->>'absenceId')::uuid and school_id=_school; sid:=(_p->>'teacherId')::uuid; end if;
   out:=jsonb_build_array(jsonb_build_object('label','المعلم الغائب','value',(select full_name from teachers where id=a.teacher_id)),jsonb_build_object('label','المعلم البديل','value',(select full_name from teachers where id=sid)),jsonb_build_object('label','التاريخ','value',a.date::text),jsonb_build_object('label','الحصة','value',(select name||' · '||start_time::text||' — '||end_time::text from periods where id=sl.period_id)),jsonb_build_object('label','الشعبة','value',(select name from sections where id=sl.section_id)),jsonb_build_object('label','المادة','value',(select sj.name from courses c join subjects sj on sj.id=c.subject_id where c.id=sl.course_id)));
 elsif _kind in ('guidance_referral_save','guidance_session_save','guidance_session_record','guidance_follow') then
   if _kind='guidance_session_record' then select * into r from edu_records where id=(select record_id from edu_sessions where id=(_p->>'sessionId')::uuid) and school_id=_school;
   elsif _kind='guidance_referral_save' then select * into r from edu_records where id=nullif(_p->>'referralId','')::uuid and school_id=_school; sid:=(_p->>'studentId')::uuid;
   else select * into r from edu_records where id=(_p->>'caseId')::uuid and school_id=_school; end if;
   sid:=coalesce(sid,r.student_id);
   out:=jsonb_build_array(jsonb_build_object('label','الطالب','value',(select full_name from students where id=sid and school_id=_school)),jsonb_build_object('label','رقم الطالب','value',(select coalesce(csmart_no,student_no) from students where id=sid and school_id=_school)));
   if r.id is not null then out:=out||jsonb_build_array(jsonb_build_object('label','الحالة أو الإحالة','value',r.ref_no||' · '||r.title)); end if;
   if _kind='guidance_session_record' then out:=out||jsonb_build_array(jsonb_build_object('label','الجلسة','value',(select session_date::text||' · '||activity from edu_sessions where id=(_p->>'sessionId')::uuid))); end if;
 end if;
 return coalesce((select jsonb_agg(v) from jsonb_array_elements(out) v where v->>'value' is not null),'[]');
end $$;
revoke all on function private._sanad_service_display(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function private._sanad_service_display(text,jsonb,uuid) to service_role;
do $$ declare d text; anchor text; begin
 d:=pg_get_functiondef('private._sanad_academic_prepare(text,jsonb,uuid,uuid)'::regprocedure);
 anchor:='''[]''::jsonb));';
 if position(anchor in d)=0 then raise exception 'preview display anchor missing'; end if;
 d:=replace(d,anchor,'''[]''::jsonb)||private._sanad_service_display(_kind,_p,_school));'); execute d;
end $$;