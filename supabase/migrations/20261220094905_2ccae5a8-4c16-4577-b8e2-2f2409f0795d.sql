create or replace function public._att_nonvice_base(_school uuid,_uid uuid,_section text,_action text) returns boolean language sql stable security definer set search_path=public as $$
with roles as (
 select m.role from memberships m join schools s on s.id=m.school_id and s.org_id=m.org_id join organizations o on o.id=s.org_id
 where s.id=_school and s.is_active and o.is_active and m.user_id=_uid and m.is_active and not coalesce(m.branch_suspended,false) and m.role<>'vice_principal'
), caps as (
 select exists(select 1 from roles r where r.role='principal' or r.role=any((public._att_default_policy(_school)).approver_roles)) as approve,
 exists(select 1 from roles where role='counselor') as follow,
 exists(select 1 from roles where role in ('principal','student_affairs','security')) as gate,
 exists(select 1 from roles where role='security') as scan
)
select coalesce(public._perm_owner(_uid,public.school_org(_school)) or exists(select 1 from platform_admins where user_id=_uid) or
 case _section||'.'||_action when 'attendance.approve' then approve when 'attendance.record' then approve when 'attendance.view' then approve or follow when 'attendance.follow' then follow when 'gate.operate' then gate when 'gate.scan' then scan else false end,false) from caps
$$;
revoke all on function public._att_nonvice_base(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public._att_nonvice_base(uuid,uuid,text,text) to service_role;
do $$ declare f text; old_clause text := 'when _section in (''attendance'',''gate'') and _perm_vice_only(_school,_uid) then false'; begin
select pg_get_functiondef(p.oid) into strict f from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='_perm_base_pre332';
if position(old_clause in f)=0 then raise exception 'attendance vice base guard drift'; end if;
execute replace(f,old_clause,'when _section in (''attendance'',''gate'') and _perm_has_role(_uid,_school,''{vice_principal}'') then public._att_nonvice_base(_school,_uid,_section,_action)');
end $$;