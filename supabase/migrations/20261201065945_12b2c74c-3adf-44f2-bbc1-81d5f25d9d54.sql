CREATE INDEX promo_items_receiving_school_idx ON public.promo_items(receiving_school_id);
CREATE INDEX promo_items_receiving_year_idx ON public.promo_items(receiving_year_id);
DO $$ DECLARE def text; old text := 'from students st where st.school_id=_school and ('; BEGIN
 SELECT pg_get_functiondef('public.sf_report(uuid,uuid)'::regprocedure) INTO def;
 IF position(old in def)=0 THEN RAISE EXCEPTION 'sf_report definition differs; refusing replacement'; END IF;
 def:=replace(def,old,'from students st where (st.school_id=_school or exists(select 1 from sf_obligations hist where hist.student_id=st.id and hist.school_id=_school and (_year is null or hist.year_id=_year)) or exists(select 1 from enrollments hist where hist.student_id=st.id and hist.school_id=_school and hist.year_id=_year) or exists(select 1 from sf_carries hist join sf_obligations hb on hb.id=hist.obligation_id where hist.student_id=st.id and hb.school_id=_school and hist.to_key=yk)) and (');
 def:=replace(def,'from sf_carries c where c.student_id=st.id and c.to_key=yk','from sf_carries c join sf_obligations origin on origin.id=c.obligation_id where c.student_id=st.id and origin.school_id=_school and c.to_key=yk');
 def:=replace(def,'from sf_obligations b where b.student_id=st.id and','from sf_obligations b where b.student_id=st.id and b.school_id=_school and');
 EXECUTE def;
END $$;