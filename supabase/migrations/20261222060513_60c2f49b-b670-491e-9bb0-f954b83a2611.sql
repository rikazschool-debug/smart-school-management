do $$ declare d text; old text; begin
 d:=pg_get_functiondef('private._sanad_academic_prepare(text,jsonb,uuid,uuid)'::regprocedure);
 old:='union all select ''رقم الطالب'',coalesce(st.csmart_no,st.student_no,''لا يوجد'')';
 if position(old in d)=0 then raise exception 'expected_display_contract_missing'; end if;
 execute replace(d,old,'union all select ''طالب مستهدف'',st.full_name from jsonb_array_elements_text(coalesce(_p->''d''->''students'',''[]'')) sid join students st on st.id=sid::uuid union all select ''رقم الطالب'',coalesce(st.csmart_no,st.student_no,''لا يوجد'')');
end $$;