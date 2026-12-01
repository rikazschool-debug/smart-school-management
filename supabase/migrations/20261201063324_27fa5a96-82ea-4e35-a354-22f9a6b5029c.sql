CREATE OR REPLACE FUNCTION public.sf_report(_school uuid, _year uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare yk text; begin
 perform _sf_guard(_school,'view'); yk:=(select name from academic_years where id=_year);
 return jsonb_build_object('mode','operational','accounting_status','disabled',
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',st.id,'name',st.full_name,'national_id',st.national_id,
   'student_status',st.status,
   'fees_unset',(_year is not null and not exists(select 1 from sf_obligations b where b.student_id=st.id and b.year_id=_year)),
   'grade',(select g.name from enrollments en join sections se on se.id=en.section_id join grades g on g.id=se.grade_id where en.student_id=st.id and en.status='active' order by en.created_at desc limit 1),
   'placed',exists(select 1 from enrollments where student_id=st.id and status='active'),
   'exempt_transport',exists(select 1 from sf_transport t where t.student_id=st.id and t.exempt and (_year is null or t.year_id=_year)),
   'transport_active',exists(select 1 from sf_transport t where t.student_id=st.id and t.active and (_year is null or t.year_id=_year)),
   'overdue',exists(select 1 from sf_obligations b where b.student_id=st.id and b.status='pending' and b.due_date<_sf_today() and (_sf_balance(b.id)->>'remaining')::numeric>0 and (_year is null or b.year_id=_year or exists(select 1 from sf_carries ca where ca.obligation_id=b.id and ca.to_key=yk))),
   'previous',case when yk is null then 0 else coalesce((select sum((_sf_balance(c.obligation_id)->>'remaining')::numeric) from sf_carries c where c.student_id=st.id and c.to_key=yk),0) end,
   'previous_credit',case when yk is null then 0 else coalesce((select sum((_sf_balance(c.obligation_id)->>'credit')::numeric) from sf_carries c where c.student_id=st.id and c.to_key=yk),0) end,
   'obligations',(select jsonb_agg(jsonb_build_object('term',b.term,'kind',b.kind,'status',b.status,'balance',_sf_balance(b.id))) from sf_obligations b where b.student_id=st.id and (_year is null or b.year_id=_year))))
  from students st where st.school_id=_school and (exists(select 1 from sf_obligations where student_id=st.id and (_year is null or year_id=_year))
    or (yk is not null and exists(select 1 from sf_carries c where c.student_id=st.id and c.to_key=yk))
    or (_year is not null and exists(select 1 from enrollments en where en.student_id=st.id and en.year_id=_year and en.status in ('active','ended')))
    or (_year is not null and exists(select 1 from promo_items pi where pi.student_id=st.id and pi.to_year_id=_year and pi.action in ('promote','repeat'))))),'[]'),
 'collections',coalesce((select jsonb_agg(to_jsonb(c)-'payload') from sf_collections c where c.school_id=_school and (_year is null or exists(select 1 from sf_allocations a join sf_obligations b on b.id=a.obligation_id where a.collection_id=c.id and b.year_id=_year))),'[]'),
 'outbox',case when _sf_ok(_school,'setup') then coalesce((select jsonb_agg(to_jsonb(q)) from sf_outbox q join sf_events e on e.id=q.event_id where e.school_id=_school),'[]') else '[]'::jsonb end);
 end$function$;