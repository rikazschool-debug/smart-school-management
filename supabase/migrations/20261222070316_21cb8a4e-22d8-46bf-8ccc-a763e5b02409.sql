CREATE OR REPLACE FUNCTION private._sanad_log(_school uuid, _tool text, _target uuid, _result text, _count integer DEFAULT 0)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare v_org uuid;
begin
  if auth.uid() is null or _tool !~ '^[a-z_]+$' or _result not in('completed','error','preview','blocked') then raise exception 'sanad_log_invalid'; end if;
  if _school is not null then
    select org_id into v_org from public.schools where id=_school;
    if v_org is null or not (public.is_org_owner(v_org) or exists(select 1 from public.memberships m where m.user_id=auth.uid() and m.org_id=v_org and m.is_active)) then raise exception 'sanad_log_scope'; end if;
  elsif not (public.is_org_owner(null::uuid) or exists(select 1 from public.memberships m where m.user_id=auth.uid() and m.is_active)) then raise exception 'sanad_log_scope'; end if;
  insert into public.sanad_audit(actor,org_id,school_id,tool,target_id,result,item_count) values(auth.uid(),v_org,_school,left(_tool,80),_target,_result,greatest(coalesce(_count,0),0));
end$function$;