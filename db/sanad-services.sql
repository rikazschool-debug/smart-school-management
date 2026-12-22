-- Test-only extension of the existing Sanad confirmation engine; native procedures remain unchanged.
alter table public.sanad_academic_actions drop constraint sanad_academic_actions_kind_check;
alter table public.sanad_academic_actions add constraint sanad_academic_actions_kind_check check(kind in ('homework_save','exam_save','homework_publish','grade_save','exam_review','exam_approve','exam_publish','attendance_open','attendance_save','attendance_approve','promotion','transfer_create','transfer_accept','substitute_assign','substitute_cancel','guidance_referral_save','guidance_session_save','guidance_session_record','guidance_follow'));

create function private._sanad_service_state(_kind text,_p jsonb,_school uuid,_year uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare org uuid; y academic_years; a teacher_absences; sl timetable_slots; tt timetables; x substitutions; r edu_records; sess edu_sessions; st students; target uuid; v jsonb; dest uuid;
begin
 if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
 org:=school_org(_school);
 select * into y from academic_years where id=_year and school_id=_school and available;
 if y.id is null or not year_allowed(_year) or not year_writable(_year) or not exists(select 1 from schools where id=_school and is_active and kind='school') then raise exception 'النطاق الدراسي غير متاح'; end if;
 if not _test_org_is_synthetic(org) or not exists(select 1 from test_sandbox_orgs where org_id=org and retired_at is null) or exists(select 1 from wf_connections where org_id=org) then raise exception 'sanad_test_scope_required'; end if;
 if _kind in ('substitute_assign','substitute_cancel') then
   if not can_manage_school(_school) then raise exception 'لا تملك صلاحية تكليف البدلاء أو إلغائهم' using errcode='42501'; end if;
   if _kind='substitute_cancel' then
     select * into x from substitutions where id=(_p->>'substitutionId')::uuid and school_id=_school for update;
     if x.id is null then raise exception 'التكليف خارج النطاق'; end if;
     select * into a from teacher_absences where id=x.absence_id and school_id=_school for update;
     select * into sl from timetable_slots where id=x.slot_id and school_id=_school for update;
     dest:=x.substitute_teacher_id; target:=x.id;
   else
     select * into a from teacher_absences where id=(_p->>'absenceId')::uuid and school_id=_school for update;
     select * into sl from timetable_slots where id=(_p->>'slotId')::uuid and school_id=_school for update;
     dest:=(_p->>'teacherId')::uuid; target:=sl.id;
   end if;
   select * into tt from timetables where id=sl.timetable_id and school_id=_school and year_id=_year and status='published' and is_active for update;
   if a.id is null or sl.id is null or tt.id is null or a.teacher_id is distinct from sl.teacher_id or a.date not between y.start_date and y.end_date or sl.day<>extract(dow from a.date)::int or current_timetable(_school,a.date) is distinct from tt.id then raise exception 'الحصة ليست من الجدول المنشور الساري في المدرسة والعام والتاريخ المحددين'; end if;
   if not exists(select 1 from teachers where id=dest and school_id=_school) then raise exception 'المعلم البديل خارج المدرسة'; end if;
   if exists(select 1 from enrollments e join students s on s.id=e.student_id where e.section_id=sl.section_id and e.year_id=_year and e.status='active' and not s.is_synthetic) then raise exception 'sanad_synthetic_roster_required'; end if;
   v:=jsonb_build_object('absence',to_jsonb(a),'slot',to_jsonb(sl),'timetable',to_jsonb(tt),'substitution',to_jsonb(x),'teacher',(select to_jsonb(t) from teachers t where t.id=dest),'available',(select coalesce(jsonb_agg(to_jsonb(t) order by t.teacher_id),'[]') from available_substitutes(sl.id,a.date) t),'dayAbsences',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]') from teacher_absences t where t.school_id=_school and t.date=a.date),'daySubstitutions',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]') from substitutions t where t.school_id=_school and t.date=a.date));
 elsif _kind in ('guidance_referral_save','guidance_session_save','guidance_session_record','guidance_follow') then
   if _kind='guidance_session_record' then
     select * into sess from edu_sessions where id=(_p->>'sessionId')::uuid for update;
     select * into r from edu_records where id=sess.record_id and school_id=_school for update;
   elsif _kind in ('guidance_session_save','guidance_follow') then
     select * into r from edu_records where id=(_p->>'caseId')::uuid and school_id=_school for update;
   elsif nullif(_p->>'referralId','') is not null then
     select * into r from edu_records where id=(_p->>'referralId')::uuid and school_id=_school and kind='referral' for update;
   end if;
   if _kind='guidance_referral_save' and nullif(_p->>'referralId','') is null then
     r.school_id:=_school; r.kind:='referral'; r.student_id:=(_p->>'studentId')::uuid; r.created_by:=auth.uid();
   elsif r.id is null then raise exception 'السجل الإرشادي خارج النطاق'; end if;
   if _kind<>'guidance_referral_save' and (r.kind<>'case' or not private._edu_counselor(_school)) then raise exception 'الحالات والجلسات متاحة للموجّه المخول فقط' using errcode='42501'; end if;
   if not _edu_manage(r) then raise exception 'لا تملك صلاحية تعديل هذا السجل الإرشادي' using errcode='42501'; end if;
   if r.id is not null and not _edu_read(r) then raise exception 'لا تملك صلاحية الاطلاع على السجل' using errcode='42501'; end if;
   select * into st from students where id=r.student_id and school_id=_school and is_synthetic for update;
   if st.id is null then raise exception 'sanad_synthetic_student_required'; end if;
   if r.id is not null and r.record_date not between y.start_date and y.end_date then raise exception 'الحالة خارج العام المحدد'; end if;
   if _kind='guidance_referral_save' and (r.student_id is distinct from (_p->>'studentId')::uuid or (_p->>'date')::date not between y.start_date and y.end_date) then raise exception 'الإحالة خارج الطالب أو العام المحدد'; end if;
   if _kind='guidance_session_save' and (_p->>'date')::date not between y.start_date and y.end_date then raise exception 'الجلسة خارج العام المحدد'; end if;
   if _kind='guidance_session_record' and (_p->'d' ? 'session_date') and (_p->'d'->>'session_date')::date not between y.start_date and y.end_date then raise exception 'الجلسة خارج العام المحدد'; end if;
   if _kind='guidance_session_record' and (sess.session_date is null or sess.session_date not between y.start_date and y.end_date) then raise exception 'الجلسة خارج العام المحدد'; end if;
   target:=coalesce(sess.id,r.id,st.id);
   v:=jsonb_build_object('record',to_jsonb(r),'session',to_jsonb(sess),'student',to_jsonb(st),'sessions',(select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]') from edu_sessions s where s.record_id=r.id),'followups',(select coalesce(jsonb_agg(to_jsonb(f) order by f.id),'[]') from edu_followups f where f.record_id=r.id));
   v:=jsonb_build_object('fingerprint',md5(v::text));
 else raise exception 'unsupported_service_action'; end if;
 return jsonb_build_object('target',target,'state',v);
end $$;

create function private._sanad_service_call(_kind text,_p jsonb,_school uuid,_year uuid,_key uuid) returns jsonb language plpgsql security invoker set search_path=public as $$
declare r jsonb; id_ uuid;
begin
 case _kind
 when 'substitute_assign' then id_:=public.assign_substitute((_p->>'absenceId')::uuid,(_p->>'slotId')::uuid,(_p->>'teacherId')::uuid,_p->>'reason'); return jsonb_build_object('substitutionId',id_,'substitutionStatus','active');
 when 'substitute_cancel' then perform public.cancel_substitution((_p->>'substitutionId')::uuid,_p->>'reason'); return jsonb_build_object('substitutionId',(_p->>'substitutionId')::uuid,'substitutionStatus','cancelled');
 when 'guidance_referral_save' then id_:=public.edu_save(_school,nullif(_p->>'referralId','')::uuid,(_p->>'rev')::integer,jsonb_build_object('kind','referral','status',_p->>'status','student_id',_p->>'studentId','title',_p->>'title','description',_p->>'description','category',_p->>'category','area','teacher','record_date',_p->>'date','plan',coalesce((select plan from edu_records where id=nullif(_p->>'referralId','')::uuid),'{}'::jsonb)||jsonb_build_object('observed_on',_p->>'observedOn','prior_support',_p->>'priorSupport'))); return jsonb_build_object('guidanceId',id_);
 when 'guidance_session_save' then r:=public.edu_case_session_save(jsonb_build_object('case_ids',jsonb_build_array(_p->>'caseId'),'mode','individual','status',_p->>'status','session_date',_p->>'date','start_time',_p->>'startTime','place',_p->>'place','activity',_p->>'activity','achieved',_p->>'achieved','note',_p->>'note','next_step',_p->>'nextStep','goal_index',_p->'goalIndex')); return jsonb_build_object('guidanceId',(_p->>'caseId')::uuid,'sessionIds',r->'ids');
 when 'guidance_session_record' then r:=public.edu_case_session_record((_p->>'sessionId')::uuid,_p->'d'); return jsonb_build_object('guidanceId',(select record_id from edu_sessions where id=(_p->>'sessionId')::uuid),'sessionIds',jsonb_build_array(_p->>'sessionId'),'recorded',r);
 when 'guidance_follow' then id_:=public.edu_case_follow((_p->>'caseId')::uuid,(_p->>'rev')::integer,jsonb_build_object('goal_index',_p->'goalIndex','progress',_p->'progress','note',_p->>'note')); return jsonb_build_object('guidanceId',(_p->>'caseId')::uuid,'followupId',id_);
 else raise exception 'unsupported_service_action'; end case;
end $$;
revoke all on function private._sanad_service_state(text,jsonb,uuid,uuid), private._sanad_service_call(text,jsonb,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function private._sanad_service_state(text,jsonb,uuid,uuid), private._sanad_service_call(text,jsonb,uuid,uuid,uuid) to service_role;
-- Preserve the installed academic handlers verbatim except for dispatching the new kinds.
do $$ declare d text; anchor text; begin
 d:=pg_get_functiondef('private._sanad_academic_state(text,jsonb,uuid,uuid)'::regprocedure);
 anchor:=E'begin\n if auth.uid()';
 if position(anchor in d)=0 then raise exception 'state anchor missing'; end if;
 d:=replace(d,anchor,E'begin\n if _kind in (''substitute_assign'',''substitute_cancel'',''guidance_referral_save'',''guidance_session_save'',''guidance_session_record'',''guidance_follow'') then return private._sanad_service_state(_kind,_p,_school,_year); end if;\n if auth.uid()'); execute d;
 d:=pg_get_functiondef('private._sanad_academic_call(text,jsonb,uuid,uuid,uuid)'::regprocedure);
 anchor:=E'begin\n case _kind';
 if position(anchor in d)=0 then raise exception 'call anchor missing'; end if;
 d:=replace(d,anchor,E'begin\n if _kind in (''substitute_assign'',''substitute_cancel'',''guidance_referral_save'',''guidance_session_save'',''guidance_session_record'',''guidance_follow'') then return private._sanad_service_call(_kind,_p,_school,_year,_key); end if;\n case _kind'); execute d;
end $$;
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