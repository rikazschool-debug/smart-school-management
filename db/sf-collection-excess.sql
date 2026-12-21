-- Forward-only extension: preserve existing locks, school guards, bank gate and retry identity.
CREATE OR REPLACE FUNCTION public.sf_collection_credit_status(_student uuid, _school uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid; oid uuid; c uuid; mode text; extra_mode text; n integer;
BEGIN
  PERFORM _sf_guard(_school,'collect');
  SELECT s.school_id,h.org_id INTO sid,oid FROM students s JOIN schools h ON h.id=s.school_id WHERE s.id=_student;
  IF oid IS NULL OR NOT EXISTS(SELECT 1 FROM schools WHERE id=_school AND org_id=oid)
    OR (sid<>_school AND NOT EXISTS(SELECT 1 FROM sf_obligations WHERE student_id=_student AND school_id=_school)) THEN
    RAISE EXCEPTION 'الطالب خارج نطاق السداد' USING ERRCODE='42501';
  END IF;
  SELECT count(DISTINCT x.id),min(x.id::text)::uuid INTO n,c FROM wf_connections x JOIN wf_school_links l ON l.connection_id=x.id
    WHERE x.org_id=oid AND x.status='connected' AND x.environment='demo' AND l.school_id=_school AND l.approved AND l.cancelled_at IS NULL;
  IF n<>1 THEN RETURN jsonb_build_object('ready',false,'reason','يلزم اتصال وافق واحد متحقق ومعتمد لهذه المدرسة'); END IF;
  SELECT value->>'remainder_mode' INTO mode FROM wf_mappings WHERE connection_id=c AND category='policy' AND key='D10'
    AND (school_id IS NULL OR school_id=_school) AND approved AND disabled_at IS NULL AND cancelled_at IS NULL
    AND (effective_from IS NULL OR effective_from<=(now() AT TIME ZONE 'Asia/Riyadh')::date)
    AND (effective_to IS NULL OR effective_to>=(now() AT TIME ZONE 'Asia/Riyadh')::date)
    ORDER BY school_id NULLS LAST,revision DESC LIMIT 1;
  IF mode='advance' THEN RETURN jsonb_build_object('ready',true,'reason',NULL); END IF;
  IF mode='unallocated' THEN
    SELECT value->>'unallocated_mode' INTO extra_mode FROM wf_mappings WHERE connection_id=c AND category='policy' AND key='D22'
      AND (school_id IS NULL OR school_id=_school) AND approved AND disabled_at IS NULL AND cancelled_at IS NULL
      AND (effective_from IS NULL OR effective_from<=(now() AT TIME ZONE 'Asia/Riyadh')::date)
      AND (effective_to IS NULL OR effective_to>=(now() AT TIME ZONE 'Asia/Riyadh')::date)
      ORDER BY school_id NULLS LAST,revision DESC LIMIT 1;
    IF extra_mode='credit_note' THEN RETURN jsonb_build_object('ready',true,'reason',NULL); END IF;
    RETURN jsonb_build_object('ready',false,'reason','تعيين D22 لمعالجة الدفعات غير المخصصة كرصيد دائن غير معتمد');
  END IF;
  RETURN jsonb_build_object('ready',false,'reason','تعيين D10 لمعالجة المبلغ الزائد رصيدًا دائنًا غير معتمد');
END $$;
REVOKE ALL ON FUNCTION public.sf_collection_credit_status(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sf_collection_credit_status(uuid,uuid) TO authenticated,service_role;

DO $patch$
DECLARE d text; old text; fresh text;
BEGIN
  d:=pg_get_functiondef('public.sf_collect(uuid,uuid,jsonb)'::regprocedure);
  IF position('credit_amount' in d)=0 THEN
    old:='  INSERT INTO sf_collections(org_id,student_id,school_id,request_key,payload,amount,method,paid_at,ref,payer,notes)';
    fresh:=$body$  IF _p ? 'credit_amount' THEN
    IF coalesce(_p->>'credit_amount','') !~ '^\d+(\.\d{1,2})?$' OR coalesce(_p->>'received_amount','') !~ '^\d+(\.\d{1,2})?$'
      OR (_p->>'received_amount')::numeric <> total+(_p->>'credit_amount')::numeric THEN
      RAISE EXCEPTION 'المبلغ المستلم لا يطابق التخصيص والرصيد الدائن';
    END IF;
    IF (_p->>'credit_amount')::numeric>0 AND NOT (sf_collection_credit_status(_student,collection_school)->>'ready')::boolean THEN
      RAISE EXCEPTION 'معالجة الرصيد الدائن في وافق غير معتمدة';
    END IF;
    total:=total+(_p->>'credit_amount')::numeric;
  ELSIF _p ? 'received_amount' AND (_p->>'received_amount')::numeric IS DISTINCT FROM total THEN
    RAISE EXCEPTION 'المبلغ المستلم لا يطابق التخصيص';
  END IF;
  INSERT INTO sf_collections(org_id,student_id,school_id,request_key,payload,amount,method,paid_at,ref,payer,notes)$body$;
    IF position(old in d)=0 THEN RAISE EXCEPTION 'sf_collect extension target changed'; END IF;
    EXECUTE replace(d,old,fresh);
  END IF;
  d:=pg_get_functiondef('public.sf_transfer_submit(uuid,uuid,jsonb)'::regprocedure);
  old:='cid := sf_collect(_student, _request_key, _p);';
  fresh:=old||E'\n  SELECT amount INTO total FROM sf_collections WHERE id=cid;';
  IF position('SELECT amount INTO total FROM sf_collections WHERE id=cid;' in d)=0 THEN
    IF position(old in d)=0 THEN RAISE EXCEPTION 'sf_transfer_submit extension target changed'; END IF;
    EXECUTE replace(d,old,fresh);
  END IF;
  d:=pg_get_functiondef('public._sf_receipt_issue(uuid,boolean)'::regprocedure);
  old:='''year'',(SELECT name FROM academic_years WHERE id=yr),''amount'',c.amount::text';
  fresh:=old||',''credit_amount'',coalesce(c.payload->>''credit_amount'',''0.00'')';
  IF position('''credit_amount''' in d)=0 THEN
    IF position(old in d)=0 THEN RAISE EXCEPTION 'receipt extension target changed'; END IF;
    EXECUTE replace(d,old,fresh);
  END IF;
END $patch$;