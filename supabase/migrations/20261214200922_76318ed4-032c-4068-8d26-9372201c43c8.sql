DO $fixture$
DECLARE f sf_extra_fees; st students; ob uuid; cid uuid; actor uuid:='d3e704be-32b4-4cce-9b8b-7e459d143783'; i integer:=0; p jsonb; k uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM wf_connections c JOIN schools s ON s.org_id=c.org_id WHERE c.id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' AND c.name='اختبار' AND c.environment='demo' AND NOT c.financial_posting_enabled AND s.id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427') THEN RAISE EXCEPTION 'test scope unavailable'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 IF NOT is_org_owner('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074') THEN RAISE EXCEPTION 'owner unavailable'; END IF;
 SELECT * INTO f FROM sf_extra_fees WHERE id='d705a876-1d6b-4265-96ee-0052e4d3cb33' AND school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' AND status='approved';
 IF f.id IS NULL OR f.amount<=0 THEN RAISE EXCEPTION 'approved fee unavailable'; END IF;
 UPDATE guardians SET national_id='1999999990' WHERE id='4a2d1c4c-8443-4810-9f3e-4869d211be3b' AND is_synthetic AND school_id=f.school_id AND coalesce(national_id,'')='';
 UPDATE student_guardians sg SET verified=true WHERE sg.guardian_id='4a2d1c4c-8443-4810-9f3e-4869d211be3b' AND sg.student_id IN(SELECT id FROM students WHERE is_synthetic AND school_id=f.school_id) AND NOT sg.verified;
 FOR st IN SELECT * FROM students WHERE is_synthetic AND school_id=f.school_id ORDER BY full_name LOOP
  i:=i+1;
  INSERT INTO sf_obligations(student_id,school_id,year_id,term,kind,price_snapshot,original,amount,due_date) VALUES(st.id,f.school_id,f.year_id,f.term,'extra:'||f.id,to_jsonb(f)||jsonb_build_object('synthetic',true,'test_label','اختبار المرحلة الثانية — لا إرسال'),f.amount,f.amount,current_date) ON CONFLICT DO NOTHING RETURNING id INTO ob;
  IF ob IS NOT NULL THEN PERFORM _sf_event(f.school_id,st.id,'obligation_create',ob,NULL,jsonb_build_object('synthetic',true,'source','phase2_work_review','amount',f.amount)); END IF;
  SELECT id INTO ob FROM sf_obligations WHERE student_id=st.id AND year_id=f.year_id AND term=f.term AND kind='extra:'||f.id;
  k:=CASE WHEN i=1 THEN 'bca557ed-6851-4f11-b828-ff3f34a0e011'::uuid ELSE 'bca557ed-6851-4f11-b828-ff3f34a0e012'::uuid END;
  p:=jsonb_build_object('method','mada','paid_at',current_date,'ref','SYN-PHASE2-WORK-POS-'||i,'notes','تحصيل تجريبي معزول — المرحلة الثانية — مراجعة Work — لا إرسال','synthetic',true,'outlet_id','2ae3f538-960c-4b96-8a8e-c342604ed678','method_id','6e43a38e-b75b-4f05-aea1-89d68e22ed9b','allocations',jsonb_build_array(jsonb_build_object('obligation_id',ob,'amount',CASE WHEN i=1 THEN f.amount ELSE round(f.amount*0.6,2) END)));
  cid:=sf_collect(st.id,k,p);
  IF i=2 THEN
   p:=jsonb_build_object('method','bank','paid_at',current_date,'ref','SYN-PHASE2-WORK-BANK-2','notes','حوالة تجريبية معزولة — معلقة لاعتماد المحاسب وتعيين منفذ الحوالات — لا إرسال','synthetic',true,'allocations',jsonb_build_array(jsonb_build_object('obligation_id',ob,'amount',f.amount-round(f.amount*0.6,2))));
   cid:=sf_transfer_submit(st.id,'bca557ed-6851-4f11-b828-ff3f34a0e013',p);
  END IF;
 END LOOP;
 IF i<>2 THEN RAISE EXCEPTION 'exactly two synthetic students required'; END IF;
END $fixture$;