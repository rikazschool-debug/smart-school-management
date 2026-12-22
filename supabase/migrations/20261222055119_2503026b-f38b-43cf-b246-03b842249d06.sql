create table public.sanad_academic_actions (
 id uuid primary key default gen_random_uuid(), actor uuid not null, org_id uuid not null references public.organizations(id), school_id uuid not null references public.schools(id), year_id uuid not null references public.academic_years(id),
 kind text not null check(kind in ('homework_save','exam_save','homework_publish','grade_save','exam_review','exam_approve','exam_publish','attendance_open','attendance_save','attendance_approve','promotion','transfer_create','transfer_accept')),
 target_id uuid not null, payload jsonb not null, before_state jsonb not null, status text not null default 'preview' check(status in ('preview','succeeded','failed')), result jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '15 minutes'
);
grant select on public.sanad_academic_actions to authenticated; grant all on public.sanad_academic_actions to service_role;
alter table public.sanad_academic_actions enable row level security;
create policy sanad_academic_actions_read on public.sanad_academic_actions for select to authenticated using(actor=(select auth.uid()) and public.year_allowed(year_id));
create index sanad_academic_actor_idx on public.sanad_academic_actions(actor);
create index sanad_academic_org_idx on public.sanad_academic_actions(org_id);
create index sanad_academic_school_idx on public.sanad_academic_actions(school_id);
create index sanad_academic_year_idx on public.sanad_academic_actions(year_id);
create index sanad_academic_target_idx on public.sanad_academic_actions(target_id);

create function private._sanad_academic_state(_kind text,_p jsonb,_school uuid,_year uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare c courses; h homework; s students; sh lesson_attendance; sl timetable_slots; sub homework_submissions; tr ad_transfers; org uuid; dest uuid; sec uuid; target uuid; v jsonb;
begin
 if auth.uid() is null then raise exception 'unauthenticated' using errcode='42501'; end if;
 org:=school_org(_school);
 if not exists(select 1 from schools where id=_school and is_active and kind='school') or not exists(select 1 from academic_years where id=_year and school_id=_school and available) or not year_allowed(_year) or not year_writable(_year) then raise exception 'academic_scope_invalid'; end if;
 if not _test_org_is_synthetic(org) or not exists(select 1 from test_sandbox_orgs where org_id=org and retired_at is null) then raise exception 'sanad_test_scope_required'; end if;
 if _kind in ('homework_save','exam_save') then
   select * into c from courses where id=(_p->'d'->>'course_id')::uuid and school_id=_school and year_id=_year for update;
   if nullif(_p->>'id','') is not null then select * into h from homework where id=(_p->>'id')::uuid and course_id=c.id for update; if h.id is null then raise exception 'homework_scope_invalid'; end if; end if;
 elsif _kind in ('homework_publish') then
   select * into h from homework where id=(_p->>'id')::uuid and school_id=_school and year_id=_year for update;
   select * into c from courses where id=h.course_id for update;
 elsif _kind in ('grade_save','exam_review','exam_approve','exam_publish') then
   select * into sub from homework_submissions where id=(_p->>'submissionId')::uuid for update;
   select * into h from homework where id=sub.homework_id and school_id=_school and year_id=_year for update;
   select * into c from courses where id=h.course_id for update;
   if not exists(select 1 from students where id=sub.student_id and is_synthetic) then raise exception 'sanad_synthetic_student_required'; end if;
 elsif _kind='attendance_open' then
   select * into sl from timetable_slots where id=(_p->>'slotId')::uuid and school_id=_school for update;
   if not exists(select 1 from timetables where id=sl.timetable_id and year_id=_year and status='published' and is_active) then raise exception 'attendance_scope_invalid'; end if;
   select * into sh from lesson_attendance where slot_id=sl.id and date=(_p->>'date')::date for update;
 elsif _kind in ('attendance_save','attendance_approve') then
   select * into sh from lesson_attendance where id=(_p->>'sheetId')::uuid and school_id=_school for update;
   select * into sl from timetable_slots where id=sh.slot_id for update;
   if sh.id is null or sh.kind<>'daily' or not exists(select 1 from timetables where id=sl.timetable_id and year_id=_year) or sh.date not between (select start_date from academic_years where id=_year) and (select end_date from academic_years where id=_year) then raise exception 'attendance_scope_invalid'; end if;
 else
   if _kind not in ('promotion','transfer_create','transfer_accept') then raise exception 'unsupported_academic_action'; end if;
   if not can_place_students(_school) then raise exception 'placement_not_authorized' using errcode='42501'; end if;
   if _kind='transfer_accept' then
     select * into tr from ad_transfers where id=(_p->>'transferId')::uuid and to_school_id=_school and to_year_id=_year for update;
     if tr.id is null then raise exception 'transfer_scope_invalid'; end if;
     select * into s from students where id=tr.student_id for update;
     dest:=_school; sec:=(_p->>'sectionId')::uuid;
   else
     select * into s from students where id=(_p->>'studentId')::uuid and school_id=_school for update;
     if _kind='promotion' then
       dest:=_school; sec:=(_p->>'sectionId')::uuid;
       if not exists(select 1 from academic_years where id=(_p->>'toYearId')::uuid and school_id=_school and available and status<>'closed') or not year_allowed((_p->>'toYearId')::uuid) or not year_writable((_p->>'toYearId')::uuid) then raise exception 'promotion_year_invalid'; end if;
     else dest:=(_p->>'toSchoolId')::uuid;
       if school_org(dest) is distinct from org or not exists(select 1 from schools where id=dest and is_active and kind='school') or not exists(select 1 from enrollments where student_id=s.id and school_id=_school and year_id=_year and status='active') then raise exception 'transfer_scope_invalid'; end if;
     end if;
   end if;
   if s.id is null or not s.is_synthetic then raise exception 'sanad_synthetic_student_required'; end if;
   if school_org(s.school_id) is distinct from org then raise exception 'student_org_invalid'; end if;
   if sec is not null then
     perform 1 from sections where id=sec and school_id=dest and year_id=case when _kind='promotion' then (_p->>'toYearId')::uuid else _year end for update;
     if not found then raise exception 'section_scope_invalid'; end if;
   end if;
   target:=s.id;
   select jsonb_build_object('student',to_jsonb(s),'transfer',to_jsonb(tr),'destination',(select to_jsonb(x) from schools x where id=dest),'section',(select to_jsonb(x) from sections x where id=sec),'enrollments',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from enrollments x where x.student_id=s.id),'promotions',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from promo_items x where x.student_id=s.id),'destinationYear',(select to_jsonb(x) from academic_years x where id=(_p->>'toYearId')::uuid)) into v;
   return jsonb_build_object('target',target,'state',v);
 end if;
 if _kind like 'attendance_%' then
   if sl.id is null then raise exception 'attendance_slot_invalid'; end if;
   if exists(select 1 from enrollments e join students st on st.id=e.student_id where e.section_id=sl.section_id and e.year_id=_year and e.status='active' and not st.is_synthetic) then raise exception 'sanad_synthetic_roster_required'; end if;
   target:=coalesce(sh.id,sl.id);
   select jsonb_build_object('slot',to_jsonb(sl),'sheet',to_jsonb(sh),'marks',(select coalesce(jsonb_agg(to_jsonb(x) order by x.student_id),'[]') from lesson_attendance_marks x where x.session_id=sh.id),'roster',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from enrollments x where x.section_id=sl.section_id and x.year_id=_year and x.status='active')) into v;
 else
   if c.id is null or not is_course_teacher(c.id) then raise exception 'course_not_authorized' using errcode='42501'; end if;
   if exists(select 1 from enrollments e join students st on st.id=e.student_id where e.section_id=c.section_id and e.year_id=_year and e.status='active' and not st.is_synthetic) then raise exception 'sanad_synthetic_roster_required'; end if;
   target:=coalesce(sub.id,h.id,c.id);
   select jsonb_build_object('course',to_jsonb(c),'homework',to_jsonb(h),'submission',to_jsonb(sub),'grade',(select to_jsonb(x) from homework_grades x where x.submission_id=sub.id),'paper',(select to_jsonb(x) from exam_papers x where x.homework_id=h.id),'targets',(select coalesce(jsonb_agg(to_jsonb(x) order by x.student_id),'[]') from homework_targets x where x.homework_id=h.id),'roster',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from enrollments x where x.section_id=c.section_id and x.year_id=_year and x.status='active')) into v;
 end if;
 return jsonb_build_object('target',target,'state',v);
end $$;

create function private._sanad_academic_call(_kind text,_p jsonb,_school uuid,_year uuid,_key uuid) returns jsonb language plpgsql security invoker set search_path=public as $$
declare id_ uuid; nr integer; r jsonb;
begin
 case _kind
 when 'homework_save' then id_:=public.save_homework(nullif(_p->>'id','')::uuid,_p->'d'); return jsonb_build_object('homeworkId',id_);
 when 'exam_save' then id_:=public.exam_draft_save(nullif(_p->>'id','')::uuid,_p->'d',_p->'questions',_p->>'delivery',(_p->>'duration')::integer,(_p->>'count')::integer); return jsonb_build_object('homeworkId',id_);
 when 'homework_publish' then return jsonb_build_object('homeworkId',(_p->>'id')::uuid,'state',public.publish_homework((_p->>'id')::uuid));
 when 'grade_save' then nr:=public.grade_submission((_p->>'submissionId')::uuid,(_p->>'score')::numeric,coalesce(_p->'criteria','[]'),_p->>'feedback',true,(_p->>'rev')::integer); return jsonb_build_object('submissionId',(_p->>'submissionId')::uuid,'rev',nr);
 when 'exam_review' then nr:=public.exam_result_action((_p->>'submissionId')::uuid,'review',(_p->>'rev')::integer); return jsonb_build_object('submissionId',(_p->>'submissionId')::uuid,'rev',nr);
 when 'exam_approve' then nr:=public.exam_result_action((_p->>'submissionId')::uuid,'approve',(_p->>'rev')::integer); return jsonb_build_object('submissionId',(_p->>'submissionId')::uuid,'rev',nr);
 when 'exam_publish' then id_:=(select homework_id from homework_submissions where id=(_p->>'submissionId')::uuid); nr:=public.publish_results(id_,array[(_p->>'submissionId')::uuid]); return jsonb_build_object('submissionId',(_p->>'submissionId')::uuid,'count',nr);
 when 'attendance_open' then
   if nullif(trim(_p->>'reason'),'') is not null then id_:=public.la_exception_open((_p->>'slotId')::uuid,(_p->>'date')::date,_p->>'reason'); else id_:=public.la_open((_p->>'slotId')::uuid,(_p->>'date')::date); end if;
   return jsonb_build_object('sheetId',id_);
 when 'attendance_save' then nr:=public.la_save((_p->>'sheetId')::uuid,(_p->>'rev')::integer,_p->'marks',nullif(_p->>'reason','')); return jsonb_build_object('sheetId',(_p->>'sheetId')::uuid,'rev',nr);
 when 'attendance_approve' then perform public.la_approve((_p->>'sheetId')::uuid,(_p->>'rev')::integer); return jsonb_build_object('sheetId',(_p->>'sheetId')::uuid);
 when 'promotion' then
   r:=public.promo_apply(_school,_year,(_p->>'toYearId')::uuid,jsonb_build_array(jsonb_build_object('student',(_p->>'studentId')::uuid,'action','promote','section',(_p->>'sectionId')::uuid)));
   if (r->>'done')::integer<>1 then raise exception 'promotion_already_processed'; end if;
   return jsonb_build_object('studentId',(_p->>'studentId')::uuid,'promotion',r);
 when 'transfer_create' then id_:=public.ad_transfer_create((_p->>'studentId')::uuid,(_p->>'toSchoolId')::uuid,(_p->>'effective')::date,_p->>'reason','sanad:'||_key::text); return jsonb_build_object('transferId',id_,'studentId',(_p->>'studentId')::uuid);
 when 'transfer_accept' then r:=public.ad_transfer_act((_p->>'transferId')::uuid,(_p->>'rev')::integer,'accept',jsonb_build_object('section',(_p->>'sectionId')::uuid,'note',_p->>'note'),'sanad:'||_key::text); return jsonb_build_object('transferId',(_p->>'transferId')::uuid,'state',r->'transfer'->>'status');
 else raise exception 'unsupported_academic_action';
 end case;
end $$;
revoke all on function private._sanad_academic_state(text,jsonb,uuid,uuid),private._sanad_academic_call(text,jsonb,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function private._sanad_academic_state(text,jsonb,uuid,uuid),private._sanad_academic_call(text,jsonb,uuid,uuid,uuid) to service_role;

create function private._sanad_academic_prepare(_kind text,_p jsonb,_school uuid,_year uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare s jsonb; a uuid:=gen_random_uuid(); r jsonb; code text; org uuid;
begin
 org:=school_org(_school);
 begin
  s:=private._sanad_academic_state(_kind,_p,_school,_year);
  -- Validate through the canonical procedure, rolling back ALL business changes before saving the preview.
  begin
   r:=private._sanad_academic_call(_kind,_p,_school,_year,a);
   raise exception using errcode='P9991',message='sanad_preview_rollback';
  exception when sqlstate 'P9991' then null; end;
  insert into sanad_academic_actions(id,actor,org_id,school_id,year_id,kind,target_id,payload,before_state) values(a,auth.uid(),org,_school,_year,_kind,(s->>'target')::uuid,_p,s->'state');
  insert into sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),org,_school,_kind||'.prepare',(s->>'target')::uuid,'preview',1);
  return jsonb_build_object('actionId',a,'status','awaiting_confirmation');
 exception when others then
  get stacked diagnostics code=message_text;
  if auth.uid() is not null and exists(select 1 from memberships where user_id=auth.uid() and org_id=org and is_active) then insert into sanad_audit(actor,org_id,school_id,tool,result,item_count) values(auth.uid(),org,_school,_kind||'.prepare','error',0); end if;
  return jsonb_build_object('status','failed','code',left(code,160));
 end;
end $$;

create function private._sanad_academic_execute(_action uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare a sanad_academic_actions; s jsonb; r jsonb; code text;
begin
 if auth.uid() is null then raise exception 'unauthenticated' using errcode='42501'; end if;
 select * into a from sanad_academic_actions where id=_action and actor=auth.uid() for update;
 if a.id is null then raise exception 'action_not_found' using errcode='42501'; end if;
 begin
  s:=private._sanad_academic_state(a.kind,a.payload,a.school_id,a.year_id);
  -- Replay still rechecks current authority but compares snapshots only before first execution.
  if a.status='succeeded' then return a.result||jsonb_build_object('status','succeeded','replayed',true); end if;
  if a.status='failed' then return a.result; end if;
  if now()>a.expires_at then raise exception 'preview_expired'; end if;
  if s->'state' is distinct from a.before_state then raise exception 'preview_stale'; end if;
  r:=private._sanad_academic_call(a.kind,a.payload,a.school_id,a.year_id,a.id);
  r:=r||jsonb_build_object('status','succeeded','replayed',false);
  update sanad_academic_actions set status='succeeded',result=r,updated_at=now() where id=a.id;
  insert into sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),a.org_id,a.school_id,a.kind||'.execute',a.target_id,'completed',1);
  return r;
 exception when others then
  get stacked diagnostics code=message_text;
  r:=jsonb_build_object('status','failed','code',left(code,160));
  -- Never erase a successful outcome when replay authority has since been revoked.
  update sanad_academic_actions set status='failed',result=r,updated_at=now() where id=a.id and status='preview';
  insert into sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),a.org_id,a.school_id,a.kind||'.execute',a.target_id,'error',0);
  return r;
 end;
end $$;
revoke all on function private._sanad_academic_prepare(text,jsonb,uuid,uuid),private._sanad_academic_execute(uuid) from public,anon;
grant execute on function private._sanad_academic_prepare(text,jsonb,uuid,uuid),private._sanad_academic_execute(uuid) to authenticated,service_role;
create function public.sanad_academic_prepare(_kind text,_p jsonb,_school uuid,_year uuid) returns jsonb language sql security invoker set search_path=public as $$select private._sanad_academic_prepare(_kind,_p,_school,_year)$$;
create function public.sanad_academic_execute(_action uuid) returns jsonb language sql security invoker set search_path=public as $$select private._sanad_academic_execute(_action)$$;
revoke all on function public.sanad_academic_prepare(text,jsonb,uuid,uuid),public.sanad_academic_execute(uuid) from public,anon;
grant execute on function public.sanad_academic_prepare(text,jsonb,uuid,uuid),public.sanad_academic_execute(uuid) to authenticated,service_role;