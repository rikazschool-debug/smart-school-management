create table public.sanad_actions(
  id uuid primary key default gen_random_uuid(),
  actor uuid not null references auth.users(id),
  org_id uuid not null references public.organizations(id),
  school_id uuid not null references public.schools(id),
  student_id uuid not null references public.students(id),
  request_key uuid not null,
  payload jsonb not null,
  status text not null default 'preview' check(status in('preview','running','succeeded','failed')),
  collection_id uuid references public.sf_collections(id),
  error_code text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  executed_at timestamptz,
  unique(actor,id),
  unique(actor,request_key)
);
create index sanad_actions_actor_idx on public.sanad_actions(actor,created_at desc);
create index sanad_actions_request_idx on public.sanad_actions(org_id,request_key);
alter table public.sanad_actions enable row level security;
create policy sanad_actions_read on public.sanad_actions for select to authenticated using(actor=auth.uid() or public.is_org_owner(org_id));
revoke all on table public.sanad_actions from public,anon;
grant select on table public.sanad_actions to authenticated;
grant all on table public.sanad_actions to service_role;
create table public.sanad_audit(
  id bigint generated always as identity primary key,
  actor uuid not null references auth.users(id),
  org_id uuid references public.organizations(id),
  school_id uuid references public.schools(id),
  tool text not null,
  target_id uuid,
  result text not null,
  item_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index sanad_audit_actor_idx on public.sanad_audit(actor,created_at desc);
create index sanad_audit_org_idx on public.sanad_audit(org_id,created_at desc);
alter table public.sanad_audit enable row level security;
create policy sanad_audit_read on public.sanad_audit for select to authenticated using(actor=auth.uid() or (org_id is not null and public.is_org_owner(org_id)));
revoke all on table public.sanad_audit from public,anon;
grant select on table public.sanad_audit to authenticated;
grant all on table public.sanad_audit to service_role;
create or replace function public.sanad_log(_school uuid,_tool text,_target uuid,_result text,_count integer default 0) returns void language plpgsql security definer set search_path=public as $$
declare v_org uuid;
begin
  if auth.uid() is null or _tool !~ '^[a-z_]+$' or _result not in('completed','error','preview','blocked') then raise exception 'sanad_log_invalid'; end if;
  if _school is not null then
    select org_id into v_org from public.schools where id=_school;
    if v_org is null or not exists(select 1 from public.memberships m where m.user_id=auth.uid() and m.org_id=v_org and m.is_active) then raise exception 'sanad_log_scope'; end if;
  elsif not exists(select 1 from public.memberships m where m.user_id=auth.uid() and m.is_active) then raise exception 'sanad_log_scope'; end if;
  insert into public.sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),v_org,_school,left(_tool,80),_target,_result,greatest(coalesce(_count,0),0));
end$$;
revoke all on function public.sanad_log(uuid,text,uuid,text,integer) from public,anon;
grant execute on function public.sanad_log(uuid,text,uuid,text,integer) to authenticated;
create or replace function public.sanad_collection_prepare(_student uuid,_p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare st public.students; v_org uuid; v_school uuid; v_id uuid; v_key uuid;
begin
  if auth.uid() is null then raise exception 'unauthenticated'; end if;
  select * into st from public.students where id=_student;
  if st.id is null then raise exception 'student_not_found'; end if;
  select s.org_id into v_org from public.schools s where s.id=st.school_id;
  select o.school_id into v_school from public.sf_obligations o where o.id=(_p->'allocations'->0->>'obligation_id')::uuid and o.student_id=st.id;
  if v_school is null then raise exception 'allocation_not_found'; end if;
  perform public._sf_guard(v_school,'collect');
  if not st.is_synthetic or not public._test_org_is_synthetic(v_org) or not exists(select 1 from public.test_sandbox_orgs t where t.org_id=v_org and t.retired_at is null) or exists(select 1 from public.wf_connections w where w.org_id=v_org) then raise exception 'sanad_test_scope_required'; end if;
  if nullif(btrim(_p->>'payer_name'),'') is null or length(_p->>'payer_name')>160 or nullif(_p->>'paid_at','') is null or _p->>'method' not in('cash','bank','mada','credit_card','electronic','other') then raise exception 'sanad_collection_invalid'; end if;
  v_id:=gen_random_uuid(); v_key:=gen_random_uuid();
  insert into public.sanad_actions(actor,org_id,school_id,student_id,request_key,payload,expires_at) values(auth.uid(),v_org,v_school,st.id,v_key,_p,now()+interval '15 minutes') returning id into v_id;
  insert into public.sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),v_org,v_school,'collection.prepare',st.id,'preview',jsonb_array_length(_p->'allocations'));
  return jsonb_build_object('actionId',v_id,'requestKey',v_key,'expiresAt',now()+interval '15 minutes');
end$$;
revoke all on function public.sanad_collection_prepare(uuid,jsonb) from public,anon;
grant execute on function public.sanad_collection_prepare(uuid,jsonb) to authenticated;
create or replace function public.sanad_collection_execute(_action uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare a public.sanad_actions; st public.students; v_collection uuid; v_state text; v_code text;
begin
  if auth.uid() is null then raise exception 'unauthenticated'; end if;
  select * into a from public.sanad_actions where id=_action and actor=auth.uid() for update;
  if a.id is null then raise exception 'action_not_found'; end if;
  if a.status='succeeded' and a.collection_id is not null then return jsonb_build_object('status','succeeded','collectionId',a.collection_id,'replayed',true); end if;
  select c.id into v_collection from public.sf_collections c where c.org_id=a.org_id and c.request_key=a.request_key;
  if v_collection is not null then
    update public.sanad_actions set status='succeeded',collection_id=v_collection,executed_at=coalesce(executed_at,now()),error_code=null where id=a.id;
    return jsonb_build_object('status','succeeded','collectionId',v_collection,'replayed',true);
  end if;
  if a.expires_at<now() then raise exception 'preview_expired'; end if;
  select * into st from public.students where id=a.student_id;
  perform public._sf_guard(a.school_id,'collect');
  if st.id is null or not st.is_synthetic or not public._test_org_is_synthetic(a.org_id) or not exists(select 1 from public.test_sandbox_orgs t where t.org_id=a.org_id and t.retired_at is null) or exists(select 1 from public.wf_connections w where w.org_id=a.org_id) then raise exception 'sanad_test_scope_required'; end if;
  update public.sanad_actions set status='running',error_code=null where id=a.id;
  begin
    if a.payload->>'method'='bank' then v_collection:=public.sf_transfer_submit(a.student_id,a.request_key,a.payload); else v_collection:=public.sf_collect(a.student_id,a.request_key,a.payload); end if;
    update public.sanad_actions set status='succeeded',collection_id=v_collection,executed_at=now(),error_code=null where id=a.id;
    insert into public.sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),a.org_id,a.school_id,'collection.execute',a.student_id,'completed',1);
    return jsonb_build_object('status','succeeded','collectionId',v_collection,'replayed',false);
  exception when others then
    v_state:=SQLSTATE; v_code:=left(SQLERRM,200);
    select c.id into v_collection from public.sf_collections c where c.org_id=a.org_id and c.request_key=a.request_key;
    if v_collection is not null then
      update public.sanad_actions set status='succeeded',collection_id=v_collection,executed_at=now(),error_code=null where id=a.id;
      return jsonb_build_object('status','succeeded','collectionId',v_collection,'replayed',true);
    end if;
    update public.sanad_actions set status='failed',error_code=v_state where id=a.id;
    insert into public.sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),a.org_id,a.school_id,'collection.execute',a.student_id,'error',0);
    return jsonb_build_object('status','failed','code',v_state,'message',v_code);
  end;
end$$;
revoke all on function public.sanad_collection_execute(uuid) from public,anon;
grant execute on function public.sanad_collection_execute(uuid) to authenticated;