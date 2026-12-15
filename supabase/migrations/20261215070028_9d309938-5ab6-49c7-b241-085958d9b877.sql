CREATE OR REPLACE FUNCTION public._sf_receipt_issue(_collection uuid, _synthetic_point_in_time boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c sf_collections; k bigint; yr uuid; snap jsonb; is_synthetic boolean;
BEGIN
  SELECT * INTO c FROM sf_collections WHERE id=_collection;
  IF c.id IS NULL THEN RETURN; END IF;
  SELECT s.is_synthetic INTO is_synthetic FROM students s WHERE s.id=c.student_id;
  IF _synthetic_point_in_time AND NOT coalesce(is_synthetic,false) THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('sf-receipt:'||c.student_id::text,0));
  IF EXISTS(SELECT 1 FROM sf_receipts WHERE collection_id=c.id) THEN RETURN; END IF;
  INSERT INTO sf_counters(org_id,kind,n) VALUES(c.org_id,'receipt',1)
    ON CONFLICT(org_id,kind) DO UPDATE SET n=sf_counters.n+1 RETURNING n INTO k;
  SELECT b.year_id INTO yr
    FROM sf_allocations a
    JOIN sf_obligations b ON b.id=a.obligation_id
    JOIN academic_years y ON y.id=b.year_id
   WHERE a.collection_id=c.id ORDER BY y.start_date DESC LIMIT 1;
  snap:=jsonb_build_object(
    'school',(SELECT name FROM schools WHERE id=c.school_id),
    'student',(SELECT jsonb_build_object('name',st.full_name,'national_id',st.national_id,'csmart_no',st.csmart_no,
      'stage',(SELECT sg.name FROM enrollments e JOIN sections se ON se.id=e.section_id JOIN grades g ON g.id=se.grade_id LEFT JOIN stages sg ON sg.id=g.stage_id WHERE e.student_id=st.id AND e.status='active' ORDER BY e.created_at DESC LIMIT 1),
      'grade',(SELECT g.name FROM enrollments e JOIN sections se ON se.id=e.section_id JOIN grades g ON g.id=se.grade_id WHERE e.student_id=st.id AND e.status='active' ORDER BY e.created_at DESC LIMIT 1),
      'section',(SELECT se.name FROM enrollments e JOIN sections se ON se.id=e.section_id WHERE e.student_id=st.id AND e.status='active' ORDER BY e.created_at DESC LIMIT 1),
      'guardian',(SELECT gu.full_name FROM student_guardians sgu JOIN guardians gu ON gu.id=sgu.guardian_id WHERE sgu.student_id=st.id AND sgu.verified ORDER BY sgu.created_at LIMIT 1))
      FROM students st WHERE st.id=c.student_id),
    'year',(SELECT name FROM academic_years WHERE id=yr),'amount',c.amount::text,'method',c.method,'paid_at',c.paid_at,'ref',c.ref,'payer',c.payer,'notes',c.notes,
    'actor',coalesce(_adm_name(c.created_by),''),'created_at',c.created_at,
    'allocations',(SELECT coalesce(jsonb_agg(jsonb_build_object('term',b.term,'kind',b.kind,'amount',a.amount::text,'year',y.name,'school',sc.name) ORDER BY y.start_date,b.term,b.kind),'[]') FROM sf_allocations a JOIN sf_obligations b ON b.id=a.obligation_id JOIN academic_years y ON y.id=b.year_id JOIN schools sc ON sc.id=b.school_id WHERE a.collection_id=c.id),
    'after',_sf_summary(c.student_id,yr)->'annual');
  INSERT INTO sf_receipts(org_id,school_id,student_id,collection_id,number,snapshot)
    VALUES(c.org_id,c.school_id,c.student_id,c.id,'RC-'||lpad(k::text,6,'0'),snap);
END $$;
REVOKE ALL ON FUNCTION public._sf_receipt_issue(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_receipt_issue(uuid,boolean) TO service_role;
CREATE OR REPLACE FUNCTION public._sf_receipt_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  PERFORM public._sf_receipt_issue(NEW.id,false);
  RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION public.sf_collect(_student uuid,_request_key uuid,_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE st students; o uuid; old sf_collections; item jsonb; b sf_obligations; v numeric; total numeric:=0; cid uuid; n integer; collection_school uuid;
BEGIN
  SELECT * INTO st FROM students WHERE id=_student FOR UPDATE;
  SELECT school_id INTO collection_school FROM sf_obligations WHERE id=(_p->'allocations'->0->>'obligation_id')::uuid AND student_id=_student;
  PERFORM _sf_guard(collection_school,'collect');
  SELECT org_id INTO o FROM schools WHERE id=st.school_id;
  SELECT * INTO old FROM sf_collections WHERE org_id=o AND request_key=_request_key;
  IF old.id IS NOT NULL THEN
    IF old.student_id<>_student OR old.payload<>_p THEN RAISE EXCEPTION 'مفتاح إعادة المحاولة مستخدم لعملية أخرى'; END IF;
    RETURN old.id;
  END IF;
  IF _request_key IS NULL OR _p->>'method' NOT IN ('cash','bank','mada','credit_card','electronic','other') OR NOT coalesce(jsonb_typeof(_p->'allocations')='array',false) OR jsonb_array_length(_p->'allocations') NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'بيانات سداد غير صالحة'; END IF;
  SELECT count(DISTINCT x->>'obligation_id') INTO n FROM jsonb_array_elements(_p->'allocations') x;
  IF n<>jsonb_array_length(_p->'allocations') THEN RAISE EXCEPTION 'المستحق مكرر'; END IF;
  FOR item IN SELECT x FROM jsonb_array_elements(_p->'allocations') x ORDER BY x->>'obligation_id' LOOP
    SELECT * INTO b FROM sf_obligations WHERE id=(item->>'obligation_id')::uuid AND student_id=_student FOR UPDATE;
    IF b.school_id IS DISTINCT FROM collection_school THEN RAISE EXCEPTION 'لا يمكن جمع مطالبات مدرستين في سداد واحد' USING ERRCODE='42501'; END IF;
    PERFORM _sf_guard(b.school_id,'collect');
    v:=(item->>'amount')::numeric;
    IF b.id IS NULL OR b.status<>'pending' OR v IS NULL OR v<=0 OR v='NaN'::numeric OR v<>round(v,2) OR v>(_sf_balance(b.id)->>'remaining')::numeric THEN RAISE EXCEPTION 'مبلغ السداد غير صالح أو أكبر من المتبقي'; END IF;
    total:=total+v;
  END LOOP;
  INSERT INTO sf_collections(org_id,student_id,school_id,request_key,payload,amount,method,paid_at,ref,payer,notes)
    VALUES(o,st.id,collection_school,_request_key,_p,total,_p->>'method',(_p->>'paid_at')::date,_p->>'ref',_p->>'payer',_p->>'notes') RETURNING id INTO cid;
  FOR item IN SELECT * FROM jsonb_array_elements(_p->'allocations') LOOP
    INSERT INTO sf_allocations(collection_id,obligation_id,amount) VALUES(cid,(item->>'obligation_id')::uuid,(item->>'amount')::numeric);
  END LOOP;
  IF coalesce(st.is_synthetic,false) THEN PERFORM public._sf_receipt_issue(cid,true); END IF;
  PERFORM _sf_event(collection_school,st.id,'collection_record',cid,NULL,jsonb_build_object('amount',total,'allocations',_p->'allocations','status','pending_accounting'));
  RETURN cid;
END $$;