DO $m$
DECLARE d text := pg_get_functiondef('public.wf_customer_matches(uuid,uuid,text,text,int,int)'::regprocedure);
BEGIN
 d := replace(d, 'coalesce(g.display_name,g.full_name) name, g.national_id nid', 'coalesce(g.display_name,g.full_name) name, g.full_name full_name, g.national_id nid');
 d := replace(d, 'SELECT ''student'', st.id, st.full_name, st.national_id', 'SELECT ''student'', st.id, st.full_name, st.full_name, st.national_id');
 d := replace(d, 'WHERE q IS NULL OR pa.name ILIKE ''%''||q||''%''', 'WHERE q IS NULL OR pa.name ILIKE ''%''||q||''%'' OR pa.full_name ILIKE ''%''||q||''%''');
 IF d NOT LIKE '%pa.full_name ILIKE%' OR d NOT LIKE '%st.full_name, st.full_name%' THEN RAISE EXCEPTION 'patch did not apply'; END IF;
 EXECUTE d;
END $m$;