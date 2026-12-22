do $$ declare d text; old text; replacement text; begin
 d:=pg_get_functiondef('private._sanad_academic_prepare(text,jsonb,uuid,uuid)'::regprocedure);
 old:='return jsonb_build_object(''actionId'',a,''status'',''awaiting_confirmation'');';
 if position(old in d)=0 then raise exception 'expected_prepare_contract_missing'; end if;
 replacement:=$body$
 return jsonb_build_object('actionId',a,'status','awaiting_confirmation','display',coalesce((
 select jsonb_agg(jsonb_build_object('label',label,'value',value)) from (
  select 'الطالب'::text label, st.full_name value from students st where st.id=coalesce((_p->>'studentId')::uuid,(s->'state'->'submission'->>'student_id')::uuid,(s->'state'->'transfer'->>'student_id')::uuid)
  union all select 'رقم الطالب',coalesce(st.csmart_no,st.student_no,'لا يوجد') from students st where st.id=coalesce((_p->>'studentId')::uuid,(s->'state'->'submission'->>'student_id')::uuid,(s->'state'->'transfer'->>'student_id')::uuid)
  union all select 'المقرر',sj.name from courses c join subjects sj on sj.id=c.subject_id where c.id=(s->'state'->'course'->>'id')::uuid
  union all select 'الشعبة',se.name from sections se where se.id=coalesce((s->'state'->'course'->>'section_id')::uuid,(s->'state'->'slot'->>'section_id')::uuid)
  union all select 'الواجب أو الاختبار الحالي',h.title from homework h where h.id=nullif(_p->>'id','')::uuid
  union all select st.full_name,case m->>'status' when 'present' then 'حاضر' when 'absent' then 'غائب' when 'late' then 'متأخر' when 'excused' then 'بعذر' end || coalesce(' · '||nullif(m->>'note',''),'') from jsonb_array_elements(coalesce(_p->'marks','[]')) m join students st on st.id=(m->>'student_id')::uuid
 ) x where value is not null
 ),'[]'::jsonb));
 $body$;
 execute replace(d,old,replacement);
end $$;