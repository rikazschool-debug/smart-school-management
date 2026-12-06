create function public._cr_guardian(_student uuid) returns boolean language sql stable security definer set search_path=public as $$ select is_guardian_of(_student) and exists(select 1 from memberships m join students s on s.id=_student join schools sc on sc.id=s.school_id join organizations o on o.id=sc.org_id where m.user_id=auth.uid() and m.org_id=sc.org_id and m.role='guardian' and m.is_active and sc.is_active and o.is_active) $$;
revoke all on function public._cr_guardian(uuid) from public,anon,authenticated; grant execute on function public._cr_guardian(uuid) to service_role;
do $$ declare def text; sig text; old text; begin
 def:=pg_get_functiondef('public.cr_reply(uuid,uuid,integer,jsonb)'::regprocedure);
 def:=replace(def,'yr int:=','counter_year int:='); def:=replace(def,'values(c.org_id,yr,1)','values(c.org_id,counter_year,1)'); def:=replace(def,'''TRF-''||yr||','''TRF-''||counter_year||'); execute def;
 foreach sig in array array['public.cr_reply(uuid,uuid,integer,jsonb)','public.cr_family()','public.cr_options(uuid,uuid,uuid)','public.cr_transport_reconfirm(uuid,jsonb)'] loop def:=pg_get_functiondef(sig::regprocedure); execute replace(def,'is_guardian_of(','_cr_guardian('); end loop;
 def:=pg_get_functiondef('public.cr_roster(uuid)'::regprocedure);
 old:='e.year_id=c.source_year_id and e.status=''active'''; if position(old in def)=0 then raise exception 'Unexpected roster enrollment definition'; end if;
 execute replace(def,old,'e.year_id=c.source_year_id and (e.status=''active'' or exists(select 1 from cr_responses rr where rr.campaign_id=c.id and rr.student_id=s.id))');
 end $$;