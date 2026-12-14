CREATE OR REPLACE FUNCTION public._sf_box_adjust_payload(_adjustment uuid, _connection uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='public' AS $$
DECLARE a public.sf_box_adjustments; s public.sf_box_sessions; o public.sf_outlets;
  cash text; other text; amt numeric; v text; issues text[] := '{}'; p jsonb;
BEGIN
  SELECT * INTO a FROM public.sf_box_adjustments WHERE id=_adjustment;
  IF a.id IS NULL THEN RAISE EXCEPTION 'التصحيح غير موجود'; END IF;
  SELECT * INTO s FROM public.sf_box_sessions WHERE id=a.session_id;
  SELECT * INTO o FROM public.sf_outlets WHERE id=s.outlet_id;
  IF NOT EXISTS(SELECT 1 FROM public.wf_connections c WHERE c.id=_connection AND c.org_id=s.org_id) THEN
    RAISE EXCEPTION 'الاتصال خارج المجموعة' USING errcode='42501';
  END IF;
  cash:=o.wafeq_account_id;
  other:=CASE WHEN a.amount<0 THEN o.shortage_wafeq_account ELSE o.surplus_wafeq_account END;
  IF cash IS NULL OR NOT EXISTS(SELECT 1 FROM public.wf_reference r WHERE r.connection_id=_connection AND r.resource='accounts' AND r.external_id=cash AND r.removed_at IS NULL) THEN
    issues:=array_append(issues,'mapping_missing:cash:'||o.id);
  END IF;
  IF other IS NULL OR NOT EXISTS(SELECT 1 FROM public.wf_reference r WHERE r.connection_id=_connection AND r.resource='accounts' AND r.external_id=other AND r.removed_at IS NULL) THEN
    issues:=array_append(issues,CASE WHEN a.amount<0 THEN 'mapping_missing:shortage:' ELSE 'mapping_missing:surplus:' END||o.id);
  END IF;
  amt:=abs(round(a.amount,2)); v:=trim(to_char(amt,'FM999999999990.00'));
  p:=jsonb_build_object(
    'date',a.created_at::date,'external_id','rikaz:sf_box_adjustments:'||a.id,
    '_document_kind','journal','_simulation_blockers',jsonb_build_array('isolated_test_mode'),
    'line_items',jsonb_build_array(
      jsonb_build_object('account',CASE WHEN a.amount<0 THEN other ELSE cash END,'amount',v,'amount_to_bcy',v,'currency','SAR','description','تصحيح جلسة صندوق معتمدة: '||a.reason),
      jsonb_build_object('account',CASE WHEN a.amount<0 THEN cash ELSE other END,'amount','-'||v,'amount_to_bcy','-'||v,'currency','SAR','description','تصحيح جلسة صندوق معتمدة: '||a.reason)),
    '_correction',jsonb_build_object('adjustment_id',a.id,'session_id',s.id,'original_expected',s.expected,'original_counted',s.counted,'original_difference',s.difference,'signed_amount',a.amount));
  RETURN jsonb_build_object('ok',cardinality(issues)=0,'issues',to_jsonb(issues),'operation','journal.create','payload',p);
END $$;

DO $m$
DECLARE d text; n text;
BEGIN
  d:=pg_get_functiondef('public._wf_source(uuid,text,uuid)'::regprocedure);
  IF position('sf_box_adjustments' in d)>0 THEN RETURN; END IF;
  n:=replace(d,' else raise exception ''مصدر غير مدعوم''; end if;',
    ' elsif _type=''sf_box_adjustments'' then select jsonb_build_object(''id'',a.id,''source_type'',_type,''school_id'',s.school_id,''session_id'',s.id,''amount'',a.amount,''reason'',a.reason,''status'',s.status,''date'',a.created_at::date,''expected'',s.expected,''counted'',s.counted,''difference'',s.difference) into v from sf_box_adjustments a join sf_box_sessions s on s.id=a.session_id where a.id=_id and s.org_id=_org; else raise exception ''مصدر غير مدعوم''; end if;');
  IF n=d THEN RAISE EXCEPTION 'تعذر تحديث مصدر تصحيح الصندوق'; END IF;
  EXECUTE n;
END $m$;

CREATE OR REPLACE FUNCTION public.sf_box_adjust_stage(_adjustment uuid, _connection uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE a public.sf_box_adjustments; s public.sf_box_sessions; c public.wf_connections;
  p jsonb; src jsonb; op uuid;
BEGIN
  SELECT * INTO a FROM public.sf_box_adjustments WHERE id=_adjustment;
  IF a.id IS NULL THEN RAISE EXCEPTION 'التصحيح غير موجود'; END IF;
  SELECT * INTO s FROM public.sf_box_sessions WHERE id=a.session_id;
  SELECT * INTO c FROM public.wf_connections WHERE id=_connection;
  IF s.school_id<>'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'::uuid THEN
    RAISE EXCEPTION 'تجهيز التصحيح متاح في مدرسة الاختبار المحددة فقط' USING errcode='42501';
  END IF;
  IF c.id IS NULL OR c.org_id<>s.org_id OR c.status<>'connected' OR c.financial_posting_enabled THEN
    RAISE EXCEPTION 'يلزم اتصال اختبار متصل والترحيل المالي العام معطل' USING errcode='42501';
  END IF;
  IF s.status<>'approved' OR NOT public.is_org_owner(s.org_id) THEN
    RAISE EXCEPTION 'تجهيز القيد للمدير النظام وبعد اعتماد الجلسة فقط' USING errcode='42501';
  END IF;
  p:=public._sf_box_adjust_payload(a.id,c.id);
  IF NOT (p->>'ok')::boolean THEN RAISE EXCEPTION 'تعذر تجهيز القيد: %',p->'issues'; END IF;
  src:=public._wf_source(s.org_id,'sf_box_adjustments',a.id);
  op:=public._wf_stage_preview(auth.uid(),s.org_id,c.id,'sf_box_adjustments',a.id,
    encode(extensions.digest(src::text,'sha256'),'hex'),'journal.create',p->'payload','{}'::jsonb);
  INSERT INTO public.sf_channel_log(org_id,action,subject_id,data,actor)
    VALUES(s.org_id,'box.adjust.stage',a.id,jsonb_build_object('operation',op,'connection',c.id,'external_send',false),auth.uid());
  RETURN op;
END $$;

CREATE OR REPLACE FUNCTION public.sf_posting_report(_school uuid, _from date, _to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='public' AS $$
BEGIN
  PERFORM public._sf_guard(_school,'view');
  IF _from IS NULL OR _to IS NULL OR _from>_to THEN RAISE EXCEPTION 'فترة التقرير غير صالحة'; END IF;
  RETURN jsonb_build_object('rows',coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id',w.id,'source_type',w.source_type,'source_id',w.source_id,'operation',w.operation,
      'state',w.state,'simulation_state',w.simulation_state,'attempts',w.attempts,
      'created_at',w.created_at,'updated_at',w.updated_at,'external_id',w.external_id,'wafeq_id',w.wafeq_id,
      'amount',coalesce(w.source_snapshot->>'amount',w.source_snapshot->>'net'),
      'issues',coalesce(w.request_payload->'issues',w.request_payload->'_simulation_blockers','[]'::jsonb),
      'last_error',w.last_error,'external_send',w.attempts>0 OR w.state IN ('processing','succeeded','unknown'))
      ORDER BY w.created_at DESC)
    FROM public.wf_operations w
    WHERE w.school_id=_school AND w.created_at::date BETWEEN _from AND _to),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.sf_box_list(_school uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='public' AS $$
BEGIN PERFORM public._sf_guard(_school,'collect');
 RETURN jsonb_build_object(
  'outlets',coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'kind',o.kind,'fee_pct',o.fee_pct,'fee_fixed',o.fee_fixed,'fee_vat_pct',o.fee_vat_pct,
   'mine',EXISTS(SELECT 1 FROM public.sf_outlet_users u WHERE u.outlet_id=o.id AND u.user_id=auth.uid()),
   'open',(SELECT jsonb_build_object('id',s.id,'opened_at',s.opened_at,'expected',public._sf_box_expected(s.id)) FROM public.sf_box_sessions s WHERE s.outlet_id=o.id AND s.status='open')) ORDER BY o.name)
   FROM public.sf_outlets o WHERE o.school_id=_school AND o.active AND o.kind IN('cash_box','pos')),'[]'),
  'sessions',coalesce((SELECT jsonb_agg(to_jsonb(s)||jsonb_build_object('outlet',o.name,'closer',(SELECT full_name FROM public.profiles WHERE id=s.closed_by),'receiver',(SELECT full_name FROM public.profiles WHERE id=s.handed_to),
   'deposited',(SELECT coalesce(sum(amount),0) FROM public.sf_box_deposits dd WHERE dd.session_id=s.id),
   'can_deposit',s.status='approved' AND (s.handed_to=auth.uid() OR public._sf_ok(_school,'approve')),
   'can_recount',s.status='rejected' AND s.closed_by=auth.uid(),
   'can_decide',s.status='closed' AND s.closed_by<>auth.uid() AND (s.handed_to=auth.uid() OR public._sf_ok(_school,'approve')),
   'can_adjust',s.status='approved' AND s.opened_by<>auth.uid() AND s.closed_by<>auth.uid() AND public._sf_ok(_school,'approve')) ORDER BY s.opened_at DESC)
   FROM (SELECT * FROM public.sf_box_sessions WHERE school_id=_school AND status<>'open' ORDER BY opened_at DESC LIMIT 50) s JOIN public.sf_outlets o ON o.id=s.outlet_id),'[]'),
  'settlements',coalesce((SELECT jsonb_agg(to_jsonb(p)||jsonb_build_object('outlet',o.name) ORDER BY p.day DESC) FROM (SELECT * FROM public.sf_pos_settlements WHERE school_id=_school ORDER BY day DESC LIMIT 60) p JOIN public.sf_outlets o ON o.id=p.outlet_id),'[]'),
  'staff',coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',m.user_id,'name',coalesce(p.full_name,'—'))) FROM public.memberships m LEFT JOIN public.profiles p ON p.id=m.user_id JOIN public.schools sc ON sc.org_id=m.org_id WHERE sc.id=_school AND m.is_active AND m.role::text NOT IN('student','guardian') AND m.user_id<>auth.uid()),'[]'),
  'can_approve',public._sf_ok(_school,'approve'),
  'banks',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name) FROM public.sf_outlets WHERE school_id=_school AND active AND kind='bank_account'),'[]'));
END $$;

CREATE OR REPLACE FUNCTION public.sf_box_transfers_list(_school uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_org uuid;
BEGIN
 PERFORM public._sf_guard(_school,'view'); SELECT org_id INTO v_org FROM public.schools WHERE id=_school;
 RETURN jsonb_build_object(
  'transfers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'from',fo.name,'to',tob.name,'amount',x.amount,'ref',x.ref,'status',x.status,'sent_at',x.sent_at,
   'sender',ps.full_name,'receiver',pr.full_name,'reason',x.decide_reason,
   'can_decide',x.status='pending' AND x.sent_by<>auth.uid() AND (EXISTS(SELECT 1 FROM public.sf_outlet_users WHERE outlet_id=ts.outlet_id AND user_id=auth.uid()) OR public.is_org_owner(x.org_id))) ORDER BY x.sent_at DESC)
   FROM public.sf_box_transfers x JOIN public.sf_box_sessions fs ON fs.id=x.from_session JOIN public.sf_box_sessions ts ON ts.id=x.to_session
   JOIN public.sf_outlets fo ON fo.id=fs.outlet_id JOIN public.sf_outlets tob ON tob.id=ts.outlet_id
   LEFT JOIN public.profiles ps ON ps.id=x.sent_by LEFT JOIN public.profiles pr ON pr.id=x.decided_by WHERE fs.school_id=_school OR ts.school_id=_school),'[]'),
  'adjustments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'outlet',o.name,'amount',a.amount,'reason',a.reason,'at',a.created_at,
   'session',s.id,'original_expected',s.expected,'original_counted',s.counted,'original_difference',s.difference,
   'operation',w.id,'operation_state',w.state,'external_send',coalesce(w.attempts,0)>0,
   'can_stage',public.is_org_owner(s.org_id) AND s.school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'::uuid) ORDER BY a.created_at DESC)
   FROM public.sf_box_adjustments a JOIN public.sf_box_sessions s ON s.id=a.session_id JOIN public.sf_outlets o ON o.id=s.outlet_id
   LEFT JOIN public.wf_operations w ON w.source_type='sf_box_adjustments' AND w.source_id=a.id::text AND w.operation='journal.create'
   WHERE s.school_id=_school),'[]'),
  'connections',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) ORDER BY c.name) FROM public.wf_connections c WHERE c.org_id=v_org AND c.status='connected' AND NOT c.financial_posting_enabled),'[]'));
END $$;

REVOKE ALL ON FUNCTION public._sf_box_adjust_payload(uuid,uuid),public.sf_box_adjust_stage(uuid,uuid),public.sf_posting_report(uuid,date,date),public.sf_box_list(uuid),public.sf_box_transfers_list(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public._sf_box_adjust_payload(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.sf_box_adjust_stage(uuid,uuid),public.sf_posting_report(uuid,date,date),public.sf_box_list(uuid),public.sf_box_transfers_list(uuid) TO authenticated,service_role;