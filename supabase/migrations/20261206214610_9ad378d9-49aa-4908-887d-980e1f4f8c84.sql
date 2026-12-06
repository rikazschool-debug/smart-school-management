create policy cr_campaigns_rpc_only on public.cr_campaigns for all to authenticated using(false) with check(false);
create policy cr_responses_rpc_only on public.cr_responses for all to authenticated using(false) with check(false);
create policy cr_events_rpc_only on public.cr_events for all to authenticated using(false) with check(false);
-- Public definer RPCs are intentional: each validates the authenticated identity and school/guardian scope; internal helpers remain service-only.
do $$ declare def text; old text:='where s.school_id=c.school_id and _cr_eligible(c.id,s.id)'; begin def:=pg_get_functiondef('public.cr_roster(uuid)'::regprocedure); if position(old in def)=0 then raise exception 'Unexpected roster definition'; end if; execute replace(def,old,'where (s.school_id=c.school_id and _cr_eligible(c.id,s.id)) or r.id is not null'); end $$;
create function public._cr_transfer_changed() returns trigger language plpgsql security definer set search_path=public as $$ begin
 if new.status is distinct from old.status and new.status in('accepted','completed') then
 update cr_responses r set transport_state='reconfirm',rev=r.rev+1,updated_at=now() where r.transfer_id=new.id and r.transport_type<>'none' and r.transport_state<>'confirmed' and (r.transport_school_id is distinct from new.to_school_id or r.price_snapshot is distinct from (select to_jsonb(p) from sf_prices p where p.school_id=new.to_school_id and p.year_id=new.to_year_id and p.kind='transport' and p.transport_type=r.transport_type and p.status='approved'));
 end if; return new; end $$;
revoke all on function public._cr_transfer_changed() from public,anon,authenticated; grant execute on function public._cr_transfer_changed() to service_role;
create trigger cr_transfer_changed after update on public.ad_transfers for each row execute function public._cr_transfer_changed();
create function public.cr_transport_reconfirm(_response uuid,_p jsonb) returns void language plpgsql security definer set search_path=public as $$
 declare r cr_responses; c cr_campaigns; s students; y academic_years; p sf_prices; ty text:=_p->>'transport_type';
 begin
 select * into r from cr_responses where id=_response for update;
 if r.id is null or not is_guardian_of(r.student_id) or r.choice='leave' or r.transport_state='confirmed' then raise exception 'غير مصرح بإعادة تأكيد الرغبة' using errcode='42501'; end if;
 select * into c from cr_campaigns where id=r.campaign_id; select * into s from students where id=r.student_id;
 if not exists(select 1 from schools sc join organizations o on o.id=sc.org_id where sc.id=r.transport_school_id and sc.is_active and o.is_active and section_enabled(o.id,'admissions')) then raise exception 'المدرسة غير متاحة'; end if;
 if not _cr_eligible(c.id,s.id) and not exists(select 1 from enrollments e join academic_years ay on ay.id=e.year_id where e.student_id=s.id and e.school_id=r.transport_school_id and e.status='active' and ay.name=r.target_year_name and ay.status='current') then raise exception 'لا يوجد قيد مؤهل'; end if;
 if ty is null or ty not in('none','outbound','return','round_trip') then raise exception 'اختيار غير صالح'; end if;
 select * into y from academic_years where school_id=r.transport_school_id and name=r.target_year_name and status<>'closed';
 select * into p from sf_prices where school_id=r.transport_school_id and year_id=y.id and kind='transport' and transport_type=ty and status='approved';
 update cr_responses set transport_type=ty,outbound_point=case when ty in('outbound','round_trip') then left(nullif(trim(_p->>'outbound_point'),''),300) end,return_point=case when ty in('return','round_trip') then left(nullif(trim(_p->>'return_point'),''),300) end,price_snapshot=case when p.id is not null then to_jsonb(p) end,transport_state=case when ty='none' then 'none' else 'pending' end,responded_by=auth.uid(),rev=rev+1,updated_at=now() where id=r.id;
 insert into cr_events(campaign_id,response_id,actor,action,before_data,after_data) values(c.id,r.id,auth.uid(),'transport_reconfirm',to_jsonb(r),_p);
 end $$;
revoke all on function public.cr_transport_reconfirm(uuid,jsonb) from public,anon; grant execute on function public.cr_transport_reconfirm(uuid,jsonb) to authenticated,service_role;