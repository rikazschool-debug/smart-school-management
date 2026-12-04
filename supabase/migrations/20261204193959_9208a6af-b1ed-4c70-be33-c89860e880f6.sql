alter function private._sv3_visit_save_before_peer(uuid,int,jsonb) rename to _sv3_visit_save_impl;
create function private._sv3_visit_save_before_peer(_id uuid,_rev int,_p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare k text:=coalesce(_p->>'kind','classroom'); pid uuid:=nullif(_p->>'plan_id','')::uuid; pk text;
begin
 if pid is not null then select kind into pk from sv_plan_details where record_id=pid;
  if (k='peer' and pk is distinct from 'peer') or (k='classroom' and pk='peer') then raise exception 'نوع الخطة لا يطابق نوع الزيارة'; end if;
 end if;
 return private._sv3_visit_save_impl(_id,_rev,_p);
end $$;
create or replace function public.sv3_visit_save(_id uuid,_rev int,_p jsonb) returns uuid language sql security invoker set search_path=public as $$ select private._sv3_visit_save_before_peer(_id,_rev,_p) $$;
revoke all on function private._sv3_visit_save_impl(uuid,int,jsonb) from public,anon,authenticated;
grant execute on function private._sv3_visit_save_impl(uuid,int,jsonb) to service_role;
revoke all on function private._sv3_visit_save_before_peer(uuid,int,jsonb) from public,anon;
grant execute on function private._sv3_visit_save_before_peer(uuid,int,jsonb) to authenticated,service_role;
revoke all on function public.sv3_visit_save(uuid,int,jsonb) from public,anon;
grant execute on function public.sv3_visit_save(uuid,int,jsonb) to authenticated;