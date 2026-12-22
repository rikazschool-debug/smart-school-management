create table public.sanad_placements (
 id uuid primary key default gen_random_uuid(), actor uuid not null,
 org_id uuid not null references public.organizations(id), school_id uuid not null references public.schools(id),
 student_id uuid not null references public.students(id), section_id uuid not null references public.sections(id), year_id uuid not null references public.academic_years(id),
 before_state jsonb not null, status text not null default 'preview' check(status in ('preview','succeeded','failed')),
 enrollment_id uuid references public.enrollments(id), error_code text, created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '15 minutes', executed_at timestamptz
);
grant select on public.sanad_placements to authenticated; grant all on public.sanad_placements to service_role;
alter table public.sanad_placements enable row level security;
create policy sanad_placements_read on public.sanad_placements for select to authenticated using(actor=(select auth.uid()) or public.is_org_owner(org_id));
create index sanad_placements_actor_idx on public.sanad_placements(actor);
create index sanad_placements_org_idx on public.sanad_placements(org_id);
create index sanad_placements_school_idx on public.sanad_placements(school_id);
create index sanad_placements_student_idx on public.sanad_placements(student_id);
create index sanad_placements_section_idx on public.sanad_placements(section_id);
create index sanad_placements_year_idx on public.sanad_placements(year_id);
create index sanad_placements_enrollment_idx on public.sanad_placements(enrollment_id);
create function private._sanad_placement_prepare(_student uuid,_section uuid,_school uuid,_year uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare st students; sc sections; a uuid; before_s jsonb; org uuid;
begin
 if auth.uid() is null or not can_place_students(_school) then raise exception 'placement_not_authorized' using errcode='42501'; end if;
 select * into st from students where id=_student and school_id=_school;
 select * into sc from sections where id=_section and school_id=_school and year_id=_year;
 if st.id is null or sc.id is null or not exists(select 1 from academic_years where id=_year and school_id=_school and available) or not year_allowed(_year) or not year_writable(_year) then raise exception 'placement_scope_invalid'; end if;
 org:=school_org(_school);
 if not st.is_synthetic or not _test_org_is_synthetic(org) or not exists(select 1 from test_sandbox_orgs where org_id=org and retired_at is null) then raise exception 'sanad_test_scope_required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'section',section_id) order by id),'[]'::jsonb) into before_s from enrollments where student_id=st.id and year_id=_year and status='active';
 insert into sanad_placements(actor,org_id,school_id,student_id,section_id,year_id,before_state) values(auth.uid(),org,_school,st.id,sc.id,_year,before_s) returning id into a;
 insert into sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),org,_school,'placement.prepare',st.id,'preview',1);
 return jsonb_build_object('actionId',a,'status','awaiting_confirmation');
end $$;
create function private._sanad_placement_execute(_action uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare a sanad_placements; st students; current_s jsonb; result_id uuid; code text;
begin
 if auth.uid() is null then raise exception 'unauthenticated' using errcode='42501'; end if;
 select * into a from sanad_placements where id=_action and actor=auth.uid() for update;
 if a.id is null then raise exception 'action_not_found' using errcode='42501'; end if;
 if not can_place_students(a.school_id) or not year_allowed(a.year_id) or not year_writable(a.year_id) then raise exception 'placement_not_authorized' using errcode='42501'; end if;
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
revoke all on function private._sanad_placement_prepare(uuid,uuid,uuid,uuid) from public,anon;
revoke all on function private._sanad_placement_execute(uuid) from public,anon;
grant execute on function private._sanad_placement_prepare(uuid,uuid,uuid,uuid),private._sanad_placement_execute(uuid) to authenticated,service_role;
create function public.sanad_placement_prepare(_student uuid,_section uuid,_school uuid,_year uuid) returns jsonb language sql security invoker set search_path=public as $$select private._sanad_placement_prepare(_student,_section,_school,_year)$$;
create function public.sanad_placement_execute(_action uuid) returns jsonb language sql security invoker set search_path=public as $$select private._sanad_placement_execute(_action)$$;
revoke all on function public.sanad_placement_prepare(uuid,uuid,uuid,uuid),public.sanad_placement_execute(uuid) from public,anon;
grant execute on function public.sanad_placement_prepare(uuid,uuid,uuid,uuid),public.sanad_placement_execute(uuid) to authenticated,service_role;