create or replace function private._sanad_placement_execute(_action uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare a sanad_placements; st students; current_s jsonb; result_id uuid; code text;
begin
 if auth.uid() is null then raise exception 'unauthenticated' using errcode='42501'; end if;
 select * into a from sanad_placements where id=_action and actor=auth.uid() for update;
 if a.id is null then raise exception 'action_not_found' using errcode='42501'; end if;
 if not can_place_students(a.school_id) or not year_allowed(a.year_id) or not year_writable(a.year_id) or not exists(select 1 from academic_years where id=a.year_id and school_id=a.school_id and available) then raise exception 'placement_not_authorized' using errcode='42501'; end if;
 select * into st from students where id=a.student_id for update;
 if st.school_id<>a.school_id or not st.is_synthetic or not _test_org_is_synthetic(a.org_id) or not exists(select 1 from test_sandbox_orgs where org_id=a.org_id and retired_at is null) then raise exception 'sanad_test_scope_required'; end if;
 if a.status='succeeded' then return jsonb_build_object('status','succeeded','enrollmentId',a.enrollment_id,'replayed',true); end if;
 if a.status='failed' then return jsonb_build_object('status','failed','code',a.error_code); end if;
 begin
  if a.expires_at<now() then raise exception 'preview_expired'; end if;
  perform 1 from sections where id=a.section_id and school_id=a.school_id and year_id=a.year_id for update;
  if not found then raise exception 'section_changed'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'section',section_id) order by id),'[]'::jsonb) into current_s from enrollments where student_id=a.student_id and year_id=a.year_id and status='active';
  if current_s<>a.before_state then raise exception 'preview_stale'; end if;
  result_id:=public.student_place(a.student_id,a.section_id);
  update sanad_placements set status='succeeded',enrollment_id=result_id,executed_at=now() where id=a.id;
  insert into sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),a.org_id,a.school_id,'placement.execute',a.student_id,'completed',1);
  return jsonb_build_object('status','succeeded','enrollmentId',result_id,'replayed',false);
 exception when others then
  get stacked diagnostics code=message_text;
  update sanad_placements set status='failed',error_code=left(code,160),executed_at=now() where id=a.id;
  insert into sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),a.org_id,a.school_id,'placement.execute',a.student_id,'error',0);
  return jsonb_build_object('status','failed','code',left(code,160));
 end;
end $$;