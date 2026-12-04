alter function public._sv3_visit_save_before_peer(uuid,int,jsonb) set schema private;
create or replace function public.sv3_visit_save(_id uuid,_rev int,_p jsonb) returns uuid language plpgsql security invoker set search_path=public as $$
declare k text:=coalesce(_p->>'kind','classroom'); pid uuid:=nullif(_p->>'plan_id','')::uuid; pk text;
begin
 if pid is not null then select kind into pk from sv_plan_details where record_id=pid;
  if (k='peer' and pk is distinct from 'peer') or (k='classroom' and pk='peer') then raise exception 'نوع الخطة لا يطابق نوع الزيارة'; end if;
 end if;
 return private._sv3_visit_save_before_peer(_id,_rev,_p);
end $$;
revoke all on function public.sv3_visit_save(uuid,int,jsonb) from public,anon;
grant execute on function public.sv3_visit_save(uuid,int,jsonb) to authenticated;
revoke all on function private._sv3_visit_save_before_peer(uuid,int,jsonb) from public,anon;
grant execute on function private._sv3_visit_save_before_peer(uuid,int,jsonb) to authenticated,service_role;