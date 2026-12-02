-- Previous-balance drill-down (read-only). Same sets as sf_dashboard.previous_remaining / sf_report.previous / sf_get.previous.
create or replace function public._sf_prev_rows(_students uuid[], _yk text, _school uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object(
   'carry_id',c.id,'student_id',st.id,'student',st.full_name,
   'guardian',(select string_agg(distinct coalesce(nullif(g.display_name,''),g.full_name),'، ') from student_guardians sg join guardians g on g.id=sg.guardian_id where sg.student_id=st.id and sg.verified),
   'school',sc.name,'year',y.name,'kind',b.kind,'term',b.term,'direction',c.direction,'due_date',b.due_date,'obligation_id',b.id,'carried_at',c.created_at,
   'balance',_sf_balance(b.id),
   'payments',coalesce((select jsonb_agg(jsonb_build_object('collection_id',col.id,'paid_at',col.paid_at,'amount',a.amount,'method',col.method,'status',col.status,
       'receipt',(select _sf_receipt_json(r) from sf_receipts r where r.collection_id=col.id limit 1)) order by col.paid_at,col.created_at)
     from sf_allocations a join sf_collections col on col.id=a.collection_id where a.obligation_id=b.id),'[]'::jsonb))
   order by st.full_name,y.start_date,b.term,b.kind),'[]'::jsonb)
 from sf_carries c join sf_obligations b on b.id=c.obligation_id join students st on st.id=c.student_id
  join academic_years y on y.id=b.year_id join schools sc on sc.id=b.school_id
 where c.to_key=_yk and (_students is null or c.student_id=any(_students)) and (_school is null or b.school_id=_school) $fn$;
revoke all on function public._sf_prev_rows(uuid[],text,uuid) from public, anon, authenticated;
grant execute on function public._sf_prev_rows(uuid[],text,uuid) to service_role;

-- Staff: items carried into the chosen year for the chosen school (finance view permission).
create or replace function public.sf_previous_detail(_school uuid, _year uuid, _student uuid default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $fn$
declare yk text; begin
 perform _sf_guard(_school,'view');
 yk:=(select name from academic_years where id=_year);
 if yk is null then return '[]'::jsonb; end if;
 return _sf_prev_rows(case when _student is null then null else array[_student] end, yk, _school);
end $fn$;
revoke all on function public.sf_previous_detail(uuid,uuid,uuid) from public, anon;
grant execute on function public.sf_previous_detail(uuid,uuid,uuid) to authenticated, service_role;

-- Guardian: same items for linked children only (same child set and year resolution as sf_family).
create or replace function public.sf_family_previous(_year text default null, _student uuid default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $fn$
declare r jsonb:='[]'::jsonb; st record; yk text; begin
 if auth.uid() is null then raise exception 'غير مصرح' using errcode='42501'; end if;
 if _student is not null and not coalesce(is_guardian_of(_student),false) then raise exception 'غير مصرح' using errcode='42501'; end if;
 for st in select distinct s.id,s.school_id,s.full_name from students s join student_guardians sg on sg.student_id=s.id and sg.verified and sg.can_follow
   join guardians g on g.id=sg.guardian_id and g.user_id=auth.uid() join schools sc on sc.id=s.school_id and sc.is_active and section_enabled(sc.org_id,'finance')
   where (_student is null or s.id=_student) and (s.status='active' or exists(select 1 from sf_obligations b where b.student_id=s.id and b.status<>'void'
     and ((_sf_balance(b.id)->>'remaining')::numeric>0 or (_sf_balance(b.id)->>'credit')::numeric>0))) order by s.full_name loop
  yk:=coalesce(_year,(select name from academic_years where school_id=st.school_id and is_current order by start_date desc limit 1),(select name from academic_years where school_id=st.school_id order by start_date desc limit 1));
  r:=r||_sf_prev_rows(array[st.id],yk,null);
 end loop;
 return r;
end $fn$;
revoke all on function public.sf_family_previous(text,uuid) from public, anon;
grant execute on function public.sf_family_previous(text,uuid) to authenticated, service_role;