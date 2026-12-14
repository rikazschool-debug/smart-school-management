DROP FUNCTION IF EXISTS public.sf_channel_report(uuid,date,date);
CREATE OR REPLACE FUNCTION public.sf_outlet_report(_school uuid, _from date, _to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 IF NOT _sf_ok(_school,'view') THEN RAISE EXCEPTION 'لا تملك صلاحية عرض تقارير حسابات الطلاب لهذا الفرع' USING errcode='42501'; END IF;
 RETURN jsonb_build_object(
  'collections', coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'paid_at',c.paid_at,'amount',c.amount,'status',c.status,'method',c.method,
     'method_name',pm.name,'outlet_id',c.outlet_id,'outlet',o.name,'outlet_kind',o.kind,'collector',p.full_name,'collector_id',c.collector_id,
     'school',ss.name,'collect_school',cs.name,'student',st.full_name,'posted',c.wafeq_id IS NOT NULL,
     'matched',EXISTS(SELECT 1 FROM bank_transaction_matches m WHERE m.collection_id=c.id)) ORDER BY c.paid_at DESC)
   FROM sf_collections c LEFT JOIN sf_outlets o ON o.id=c.outlet_id LEFT JOIN sf_pay_methods pm ON pm.id=c.method_id
   LEFT JOIN profiles p ON p.id=c.collector_id LEFT JOIN schools ss ON ss.id=c.school_id LEFT JOIN schools cs ON cs.id=c.collect_school_id
   LEFT JOIN students st ON st.id=c.student_id
   WHERE (c.school_id=_school OR c.collect_school_id=_school) AND c.paid_at::date BETWEEN _from AND _to),'[]'),
  'boxes', coalesce((SELECT jsonb_agg(jsonb_build_object('outlet',o.name,'opened_at',b.opened_at,'status',b.status,'expected',b.expected,'counted',b.counted,'difference',b.difference,
     'deposited',(SELECT coalesce(sum(amount),0) FROM sf_box_deposits d WHERE d.session_id=b.id)) ORDER BY b.opened_at DESC)
   FROM sf_box_sessions b JOIN sf_outlets o ON o.id=b.outlet_id WHERE b.school_id=_school AND b.opened_at::date BETWEEN _from AND _to),'[]'),
  'pos', coalesce((SELECT jsonb_agg(jsonb_build_object('outlet',o.name,'day',s.day,'gross',s.gross,'fee',s.fee,'fee_vat',s.fee_vat,'net',s.net,
     'matched',EXISTS(SELECT 1 FROM sf_deposit_matches m WHERE m.kind='pos' AND m.source_id=s.id AND m.status='matched')) ORDER BY s.day DESC)
   FROM sf_pos_settlements s JOIN sf_outlets o ON o.id=s.outlet_id WHERE s.school_id=_school AND s.day BETWEEN _from AND _to),'[]'));
END $f$;
REVOKE ALL ON FUNCTION public.sf_outlet_report(uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_outlet_report(uuid,date,date) TO authenticated, service_role;