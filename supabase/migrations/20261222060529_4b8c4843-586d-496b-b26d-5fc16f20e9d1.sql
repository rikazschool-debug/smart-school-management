do $$ declare d text; old text; begin
 d:=pg_get_functiondef('private._sanad_academic_prepare(text,jsonb,uuid,uuid)'::regprocedure);
 old:='sid join students st on st.id=sid::uuid union all select ''رقم الطالب''';
 if position(old in d)=0 then raise exception 'expected_selected_display_missing'; end if;
 execute replace(d,old,'sid join students st on st.id=sid::uuid where _p->''d''->>''audience''=''selected'' and exists(select 1 from enrollments e where e.student_id=st.id and e.section_id=(s->''state''->''course''->>''section_id'')::uuid and e.year_id=_year and e.status=''active'') union all select ''رقم الطالب''');
end $$;