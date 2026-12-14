DROP FUNCTION public.sf_box_adjust_stage(uuid,uuid);
DROP FUNCTION public.sf_posting_report(uuid,date,date);

CREATE FUNCTION public.sf_box_adjust_stage(_adjustment uuid,_connection uuid,_actor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE a public.sf_box_adjustments; s public.sf_box_sessions; c public.wf_connections; p jsonb; src jsonb; op uuid;
BEGIN
 SELECT * INTO a FROM public.sf_box_adjustments WHERE id=_adjustment;
 IF a.id IS NULL THEN RAISE EXCEPTION 'التصحيح غير موجود'; END IF;
 SELECT * INTO s FROM public.sf_box_sessions WHERE id=a.session_id;
 SELECT * INTO c FROM public.wf_connections WHERE id=_connection;
 IF s.school_id<>'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'::uuid THEN RAISE EXCEPTION 'تجهيز التصحيح متاح في مدرسة الاختبار المحددة فقط' USING errcode='42501'; END IF;
 IF c.id IS NULL OR c.org_id<>s.org_id OR c.status<>'connected' OR c.financial_posting_enabled THEN RAISE EXCEPTION 'يلزم اتصال اختبار متصل والترحيل المالي العام معطل' USING errcode='42501'; END IF;
 IF _actor IS NULL OR s.status<>'approved' OR NOT public._perm_owner(_actor,s.org_id) THEN RAISE EXCEPTION 'تجهيز القيد للمدير النظام وبعد اعتماد الجلسة فقط' USING errcode='42501'; END IF;
 p:=public._sf_box_adjust_payload(a.id,c.id);
 IF NOT (p->>'ok')::boolean THEN RAISE EXCEPTION 'تعذر تجهيز القيد: %',p->'issues'; END IF;
 src:=public._wf_source(s.org_id,'sf_box_adjustments',a.id);
 op:=public._wf_stage_preview(_actor,s.org_id,c.id,'sf_box_adjustments',a.id,encode(extensions.digest(src::text,'sha256'),'hex'),'journal.create',p->'payload','{}'::jsonb);
 INSERT INTO public.sf_channel_log(org_id,action,subject_id,data,actor) VALUES(s.org_id,'box.adjust.stage',a.id,jsonb_build_object('operation',op,'connection',c.id,'external_send',false),_actor);
 RETURN op;
END $$;

CREATE FUNCTION public.sf_posting_report(_school uuid,_from date,_to date,_actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='public' AS $$
BEGIN
 IF _actor IS NULL OR NOT coalesce((SELECT sc.is_active AND org.is_active AND public.section_enabled(sc.org_id,'finance') AND
  (public._perm_owner(_actor,sc.org_id) OR public._perm_allows_user(sc.id,_actor,'student_finance','view'))
  FROM public.schools sc JOIN public.organizations org ON org.id=sc.org_id WHERE sc.id=_school),false) THEN
  RAISE EXCEPTION 'غير مصرح بعرض تقرير الترحيل' USING errcode='42501';
 END IF;
 IF _from IS NULL OR _to IS NULL OR _from>_to THEN RAISE EXCEPTION 'فترة التقرير غير صالحة'; END IF;
 RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(jsonb_build_object(
  'id',w.id,'source_type',w.source_type,'source_id',w.source_id,'operation',w.operation,'state',w.state,'simulation_state',w.simulation_state,
  'attempts',w.attempts,'created_at',w.created_at,'updated_at',w.updated_at,'external_id',w.external_id,'wafeq_id',w.wafeq_id,
  'amount',coalesce(w.source_snapshot->>'amount',w.source_snapshot->>'net'),
  'issues',coalesce(w.request_payload->'issues',w.request_payload->'_simulation_blockers','[]'::jsonb),
  'last_error',w.last_error,'external_send',w.attempts>0 OR w.state IN('processing','succeeded','unknown')) ORDER BY w.created_at DESC)
  FROM public.wf_operations w WHERE w.school_id=_school AND w.created_at::date BETWEEN _from AND _to),'[]'::jsonb));
END $$;

REVOKE ALL ON FUNCTION public.sf_box_adjust_stage(uuid,uuid,uuid),public.sf_posting_report(uuid,date,date,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sf_box_adjust_stage(uuid,uuid,uuid),public.sf_posting_report(uuid,date,date,uuid) TO service_role;