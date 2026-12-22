CREATE OR REPLACE FUNCTION public._cpay_test_notification_order(
  _gateway uuid,_merchant bigint,_invoice text,_guid uuid,_hash text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE b cpay_test_orders;r pg_requests;g pg_gateways;m cpay_test_merchants;n cpay_test_notifications;
BEGIN
  SELECT * INTO b FROM cpay_test_orders WHERE order_id IS NOT NULL AND merchant_id=_merchant AND invoice_no=_invoice;
  IF b.request_id IS NULL THEN RAISE EXCEPTION 'cpay_test_order_not_bound' USING errcode='P0002';END IF;
  SELECT * INTO r FROM pg_requests WHERE id=b.request_id;
  SELECT * INTO g FROM pg_gateways WHERE id=_gateway;
  SELECT * INTO m FROM cpay_test_merchants WHERE gateway_id=_gateway AND merchant_id=_merchant AND product_id=b.product_id;
  IF r.id IS NULL OR g.id IS NULL OR m.gateway_id IS NULL OR r.gateway_id<>g.id OR g.config->>'provider'<>'cpay' OR g.config->>'environment'<>'test'
    OR NOT section_enabled(g.org_id,'integrations') OR m.school_id<>r.school_id OR g.revision IS DISTINCT FROM r.gateway_revision THEN
    RAISE EXCEPTION 'cpay_test_binding_mismatch' USING errcode='42501';
  END IF;
  SELECT * INTO n FROM cpay_test_notifications WHERE gateway_id=_gateway AND guid=_guid;
  IF n.guid IS NOT NULL THEN
    IF n.request_id IS DISTINCT FROM r.id OR n.body_hash IS DISTINCT FROM _hash THEN
      RAISE EXCEPTION 'cpay_test_notification_replay_conflict' USING errcode='23505';
    END IF;
    RETURN jsonb_build_object('request_id',r.id,'order_id',b.order_id,'replay',n.result||jsonb_build_object('duplicate',true));
  END IF;
  RETURN jsonb_build_object('request_id',r.id,'order_id',b.order_id,'replay',null);
END $$;
REVOKE ALL ON FUNCTION public._cpay_test_notification_order(uuid,bigint,text,uuid,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._cpay_test_notification_order(uuid,bigint,text,uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public._cpay_test_confirm(
  _guid uuid,_hash text,_gateway uuid,_merchant bigint,_invoice text,
  _paid numeric,_transaction text,_status integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b cpay_test_orders;r pg_requests;g pg_gateways;m cpay_test_merchants;f sf_obligations;o jsonb;n cpay_test_notifications;v text;
BEGIN
  IF _status NOT IN (3,4,7,10,13,14) OR _paid<0 OR _transaction IS NULL OR btrim(_transaction)='' THEN
    RAISE EXCEPTION 'cpay_test_confirmation_invalid' USING errcode='22023';
  END IF;
  SELECT * INTO b FROM cpay_test_orders WHERE order_id IS NOT NULL AND merchant_id=_merchant AND invoice_no=_invoice FOR UPDATE;
  IF b.request_id IS NULL THEN RAISE EXCEPTION 'cpay_test_order_not_bound' USING errcode='P0002';END IF;
  SELECT * INTO r FROM pg_requests WHERE id=b.request_id;
  SELECT * INTO g FROM pg_gateways WHERE id=_gateway;
  SELECT * INTO m FROM cpay_test_merchants WHERE gateway_id=_gateway AND merchant_id=_merchant AND product_id=b.product_id;
  SELECT * INTO f FROM sf_obligations WHERE id=r.obligation_id;
  SELECT * INTO n FROM cpay_test_notifications WHERE gateway_id=_gateway AND guid=_guid;
  IF n.guid IS NOT NULL THEN
    IF n.request_id IS DISTINCT FROM r.id OR n.body_hash IS DISTINCT FROM _hash THEN RAISE EXCEPTION 'cpay_test_notification_replay_conflict' USING errcode='23505';END IF;
    RETURN n.result||jsonb_build_object('duplicate',true);
  END IF;
  IF r.id IS NULL OR g.id IS NULL OR m.gateway_id IS NULL OR f.id IS NULL OR r.gateway_id<>g.id OR g.config->>'provider'<>'cpay' OR g.config->>'environment'<>'test'
    OR NOT section_enabled(g.org_id,'integrations') OR m.school_id<>r.school_id OR g.revision IS DISTINCT FROM r.gateway_revision
    OR f.student_id<>r.student_id OR f.school_id<>r.school_id OR r.amount<>_paid OR r.amount<=0 OR b.order_id IS NULL
    OR (b.cpay_transaction_id IS NOT NULL AND b.cpay_transaction_id IS DISTINCT FROM _transaction)
    OR EXISTS(SELECT 1 FROM cpay_test_orders x WHERE x.request_id IS DISTINCT FROM b.request_id AND x.cpay_transaction_id=_transaction) THEN
    RAISE EXCEPTION 'cpay_test_binding_mismatch' USING errcode='42501';
  END IF;
  IF _status=10 AND EXISTS(SELECT 1 FROM cpay_test_notifications x WHERE x.request_id=r.id AND x.result->>'status' IN ('refunded','partially_refunded')) THEN
    RAISE EXCEPTION 'cpay_test_refund_conflict' USING errcode='23505';
  END IF;
  UPDATE cpay_test_orders SET cpay_transaction_id=_transaction WHERE request_id=b.request_id;
  IF _status=10 THEN
    o:=_pg_confirm(r.id,_transaction,_paid,'SAR',b.invoice_no);
  ELSE
    v:=CASE _status WHEN 3 THEN 'approved' WHEN 4 THEN 'rejected' WHEN 7 THEN 'refunded' WHEN 13 THEN 'partially_refunded' ELSE 'not_paid' END;
    o:=jsonb_build_object('status',v,'collection_id',r.collection_id,'duplicate',false);
  END IF;
  INSERT INTO cpay_test_notifications(guid,gateway_id,request_id,body_hash,result) VALUES(_guid,_gateway,r.id,_hash,o);
  RETURN o;
END $$;
REVOKE ALL ON FUNCTION public._cpay_test_confirm(uuid,text,uuid,bigint,text,numeric,text,integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._cpay_test_confirm(uuid,text,uuid,bigint,text,numeric,text,integer) TO service_role;

CREATE OR REPLACE FUNCTION public._cpay_workspace_read(_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(is_org_owner(_org),false) OR NOT section_enabled(_org,'integrations') THEN
    RAISE EXCEPTION 'غير مصرح' USING errcode='42501';
  END IF;
  RETURN jsonb_build_object(
    'gateways',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',g.id,'config',jsonb_build_object('name',g.config->>'name','environment',g.config->>'environment',
        'baseUrl',g.config->>'baseUrl','signatureProfile',g.config->>'signatureProfile','receiverOrigin',g.config->>'receiverOrigin'),
      'revision',g.revision,'last_test_at',g.last_test_at,'last_test_ok',g.last_test_ok,
      'last_payment_test_at',g.last_payment_test_at,'last_error',g.last_error,'last_operation_at',g.last_operation_at,
      'created_at',g.created_at,
      'merchants',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'merchant_id',m.merchant_id,'product_id',m.product_id,'school_id',m.school_id,
        'school_name',s.name,'school_kind',s.kind,'merchant_name',m.merchant_name,
        'merchant_email',m.merchant_email,'merchant_phone',m.merchant_phone,'updated_at',m.updated_at,
        'active',EXISTS(SELECT 1 FROM pg_school_gateways p WHERE p.gateway_id=m.gateway_id AND p.school_id=m.school_id),
        'default',EXISTS(SELECT 1 FROM pg_school_gateways p WHERE p.gateway_id=m.gateway_id AND p.school_id=m.school_id AND p.is_default)
      ) ORDER BY s.name) FROM cpay_test_merchants m JOIN schools s ON s.id=m.school_id WHERE m.gateway_id=g.id),'[]')
    ) ORDER BY g.created_at DESC) FROM pg_gateways g WHERE g.org_id=_org AND g.config->>'provider'='cpay' AND g.config->>'environment'='test'),'[]'),
    'schools',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'kind',s.kind) ORDER BY s.name)
      FROM schools s WHERE s.org_id=_org AND s.is_active),'[]'),
    'counts',jsonb_build_object(
      'total',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay'),
      'paid',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND r.status='paid'),
      'pending',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND r.status='pending'),
      'failed',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND r.status IN('failed','cancelled')),
      'matched',(SELECT count(*) FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id WHERE r.org_id=_org AND g.config->>'provider'='cpay' AND r.status='paid' AND r.collection_id IS NOT NULL)
    ),
    'operations',coalesce((SELECT jsonb_agg(q.x ORDER BY q.created_at DESC) FROM (
      SELECT jsonb_build_object('id',r.id,'gateway_id',r.gateway_id,'school_id',r.school_id,'school_name',sc.name,
        'student_id',st.id,'student_name',st.full_name,'student_number',coalesce(st.csmart_no,st.student_no),
        'obligation_id',r.obligation_id,'fee_kind',f.kind,'amount',r.amount,'currency',r.currency,'status',r.status,
        'provider_status',cn.provider_status,
        'transaction_id',r.transaction_id,'checkout_url',r.checkout_url,'collection_id',r.collection_id,
        'created_at',r.created_at,'updated_at',r.updated_at,'invoice_no',o.invoice_no,'order_id',o.order_id,
        'merchant_id',o.merchant_id,'cpay_transaction_id',o.cpay_transaction_id) AS x, r.created_at
      FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id JOIN schools sc ON sc.id=r.school_id
      JOIN students st ON st.id=r.student_id JOIN sf_obligations f ON f.id=r.obligation_id
      LEFT JOIN cpay_test_orders o ON o.request_id=r.id
      LEFT JOIN LATERAL (SELECT n.result->>'status' AS provider_status FROM cpay_test_notifications n WHERE n.request_id=r.id ORDER BY n.created_at DESC LIMIT 1) cn ON true
      WHERE r.org_id=_org AND g.config->>'provider'='cpay' ORDER BY r.created_at DESC LIMIT 500
    ) q),'[]'),
    'notifications',coalesce((SELECT jsonb_agg(jsonb_build_object('guid',n.guid,'request_id',n.request_id,
      'gateway_id',n.gateway_id,'status',n.result->>'status','duplicate',coalesce((n.result->>'duplicate')::boolean,false),
      'created_at',n.created_at) ORDER BY n.created_at DESC) FROM cpay_test_notifications n
      JOIN pg_gateways g ON g.id=n.gateway_id WHERE g.org_id=_org AND g.config->>'provider'='cpay'),'[]'),
    'events',coalesce((SELECT jsonb_agg(q.x ORDER BY q.created_at DESC) FROM (
      SELECT jsonb_build_object('id',e.id,'event',e.event,'request_id',e.request_id,'gateway_id',e.gateway_id,
        'actor',coalesce(p.full_name,'النظام'),'created_at',e.created_at) AS x, e.created_at
      FROM pg_events e JOIN pg_gateways g ON g.id=e.gateway_id LEFT JOIN profiles p ON p.id=e.actor_id
      WHERE e.org_id=_org AND g.config->>'provider'='cpay' ORDER BY e.created_at DESC LIMIT 500
    ) q),'[]')
  );
END $$;
REVOKE ALL ON FUNCTION public._cpay_workspace_read(uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._cpay_workspace_read(uuid) TO service_role;