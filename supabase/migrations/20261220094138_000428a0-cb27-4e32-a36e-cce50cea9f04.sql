create or replace function public._att_approval_recipients(_school uuid)
returns table(user_id uuid) language sql stable security definer set search_path=public as $$
 select distinct m.user_id from memberships m join schools s on s.id=_school join organizations o on o.id=s.org_id
 where s.is_active and o.is_active and m.org_id=s.org_id and m.is_active and not coalesce(m.branch_suspended,false)
 and (m.school_id=s.id or (m.school_id is null and m.role='org_owner'))
 and public._perm_allows_user(s.id,m.user_id,'attendance','approve')
$$;
revoke all on function public._att_approval_recipients(uuid) from public,anon,authenticated;
grant execute on function public._att_approval_recipients(uuid) to service_role;
create or replace function public.escalate_absence(_day uuid,_reason text) returns void language plpgsql security definer set search_path=public as $$
declare day attendance_days; sname text;
begin
 select * into day from attendance_days where id=_day for update;
 if day.id is null or not public.att_approver(day.school_id) then raise exception 'غير مصرح'; end if;
 if day.status<>'pending_review' then raise exception 'السجل ليس بانتظار المراجعة'; end if;
 if coalesce(trim(_reason),'')='' then raise exception 'سبب التصعيد مطلوب'; end if;
 if day.escalated_at is not null then raise exception 'صُعّد مسبقًا'; end if;
 if not exists(select 1 from public._att_approval_recipients(day.school_id)) then raise exception 'لا يوجد مسؤول مخول باعتماد المواظبة في هذه المدرسة'; end if;
 update attendance_days set escalated_at=now(),escalated_by=auth.uid(),escalation_note=_reason,updated_at=now() where id=_day;
 perform public._att_event(day.school_id,'day',_day,'escalate',null,null,_reason);
 select full_name into sname from students where id=day.student_id;
 perform public._notify(m.user_id,day.school_id,'attendance','تصعيد غياب',coalesce(sname,'') || ' — ' || day.date || ': ' || _reason,'/app/attendance','att-esc:' || _day || ':' || m.user_id)
 from public._att_approval_recipients(day.school_id) m;
end $$;
revoke execute on function public.escalate_absence(uuid,text) from public,anon;
grant execute on function public.escalate_absence(uuid,text) to authenticated,service_role;
-- Patch only verified recipient clauses; preserve all workflow checks and signatures.
do $$ declare f text; old_clause text; new_clause text; name text; begin
 for name,old_clause,new_clause in select * from (values
 ('create_pickup_request','from memberships m where m.school_id=s.school_id and m.is_active and m.role = any(p.approver_roles);','from public._att_approval_recipients(s.school_id) m;'),
 ('_pickup_delegate_set','from memberships m where m.school_id=r.school_id and m.is_active and m.role = any((public._att_default_policy(r.school_id)).approver_roles);','from public._att_approval_recipients(r.school_id) m;'),
 ('att_tick','from memberships m where m.school_id=s.id and m.is_active and (m.role = any(p.approver_roles) or m.role in (''principal'',''org_owner''));','from public._att_approval_recipients(s.id) m;')
 ) v(n,old_c,new_c) loop
 select pg_get_functiondef(p.oid) into strict f from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=name;
 if position(old_clause in f)=0 then raise exception 'Recipient clause drift for %',name; end if;
 execute replace(f,old_clause,new_clause);
 end loop;
end $$;