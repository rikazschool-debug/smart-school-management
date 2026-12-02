DO $$ DECLARE def text; BEGIN
 SELECT pg_get_functiondef('public.sf_collect(uuid,uuid,jsonb)'::regprocedure) INTO def;
 IF position('perform _sf_guard(st.school_id,''collect'')' in def)=0 OR position('school_id,request_key,payload' in def)=0 THEN RAISE EXCEPTION 'sf_collect changed; refusing overwrite'; END IF;
 def:=replace(def,'total numeric:=0; cid uuid; n integer;','total numeric:=0; cid uuid; n integer; collection_school uuid;');
 def:=replace(def,'perform _sf_guard(st.school_id,''collect'');','SELECT school_id INTO collection_school FROM sf_obligations WHERE id=(_p->''allocations''->0->>''obligation_id'')::uuid AND student_id=_student; perform _sf_guard(collection_school,''collect'');');
 def:=replace(def,'v:=(item->>''amount'')::numeric;','IF b.school_id IS DISTINCT FROM collection_school THEN RAISE EXCEPTION ''لا يمكن جمع مطالبات مدرستين في سداد واح��'' USING ERRCODE=''42501''; END IF; perform _sf_guard(b.school_id,''collect''); v:=(item->>''amount'')::numeric;');
 def:=replace(def,'values(o,st.id,st.school_id,_request_key','values(o,st.id,collection_school,_request_key');
 def:=replace(def,'_sf_event(st.school_id,st.id,''collection_record''','_sf_event(collection_school,st.id,''collection_record''');
 EXECUTE def;
END $$;