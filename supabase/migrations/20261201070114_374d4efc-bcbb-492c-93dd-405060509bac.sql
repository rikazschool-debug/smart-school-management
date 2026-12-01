DO $$ DECLARE def text; old text := 'y:=(select id from academic_years where school_id=st.school_id and name=yk limit 1);'; BEGIN
 SELECT pg_get_functiondef('public.sf_family(text)'::regprocedure) INTO def;
 IF position(old in def)=0 THEN RAISE EXCEPTION 'sf_family changed; refusing replacement'; END IF;
 def:=replace(def,old,'y:=coalesce((select ay.id from academic_years ay where ay.name=yk and exists(select 1 from sf_obligations b where b.student_id=st.id and b.year_id=ay.id) order by (ay.school_id=st.school_id) desc,ay.start_date desc limit 1),(select id from academic_years where school_id=st.school_id and name=yk limit 1));');
 EXECUTE def;
END $$;