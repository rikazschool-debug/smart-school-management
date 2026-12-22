CREATE OR REPLACE FUNCTION public._cpay_test_notification_order(
  _gateway uuid,_merchant bigint,_invoice text,_guid uuid,_hash text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE b cpay_test_orders;r pg_requests;g pg_gateways;m cpay_test_merchants;n cpay_test_notifications;
BEGIN
  SELECT * INTO b FROM cpay_test_orders WHERE gateway_id=_gateway AND merchant_id=_merchant AND invoice_no=_invoice;
  IF b.request_id IS NULL THEN RAISE EXCEPTION 'cpay_test_order_not_bound' USING errcode='P0002';END IF;
  SELECT * INTO r FROM pg_requests WHERE id=b.request_id;
  SELECT * INTO g FROM pg_gateways WHERE id=_gateway;
  SELECT * INTO m FROM cpay_test_merchants WHERE gateway_id=_gateway AND merchant_id=_merchant;
  IF r.id IS NULL OR g.id IS NULL OR m.gateway_id IS NULL OR r.gateway_id IS DISTINCT FROM g.id
    OR g.config->>'provider' IS DISTINCT FROM 'cpay' OR g.config->>'environment' IS DISTINCT FROM 'test'
    OR r.gateway_revision IS DISTINCT FROM g.revision OR b.gateway_revision IS DISTINCT FROM g.revision
    OR m.org_id IS DISTINCT FROM r.org_id OR m.school_id IS DISTINCT FROM r.school_id OR g.org_id IS DISTINCT FROM r.org_id
    OR r.transaction_id IS DISTINCT FROM b.order_id::text OR r.currency<>'SAR' OR _hash IS NULL OR _hash!~'^[a-f0-9]{64}$'
    OR NOT section_enabled(r.org_id,'integrations')
    OR NOT EXISTS(SELECT 1 FROM schools s JOIN pg_school_gateways p ON p.school_id=s.id WHERE s.id=r.school_id AND s.org_id=r.org_id AND s.is_active AND p.gateway_id=r.gateway_id AND p.org_id=r.org_id AND p.environment='test' AND p.is_default)
    OR NOT EXISTS(SELECT 1 FROM students s JOIN sf_obligations f ON f.student_id=s.id WHERE s.id=r.student_id AND s.school_id=r.school_id AND f.id=r.obligation_id AND f.school_id=r.school_id) THEN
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
  _gateway uuid,_merchant bigint,_invoice text,_transaction bigint,_status integer,
  _amount numeric,_due numeric,_product bigint,_guid uuid,_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b cpay_test_orders;r pg_requests;g pg_gateways;m cpay_test_merchants;n cpay_test_notifications;outcome jsonb;v text;
BEGIN
  SELECT * INTO b FROM cpay_test_orders WHERE gateway_id=_gateway AND merchant_id=_merchant AND invoice_no=_invoice FOR UPDATE;
  SELECT * INTO r FROM pg_requests WHERE id=b.request_id FOR UPDATE;
  SELECT * INTO g FROM pg_gateways WHERE id=_gateway;
  SELECT * INTO m FROM cpay_test_merchants WHERE gateway_id=_gateway AND merchant_id=_merchant;
  IF b.request_id IS NULL OR g.config->>'provider' IS DISTINCT FROM 'cpay' OR g.config->>'environment' IS DISTINCT FROM 'test'
    OR r.gateway_id IS DISTINCT FROM g.id OR r.gateway_revision IS DISTINCT FROM g.revision OR b.gateway_revision IS DISTINCT FROM g.revision
    OR m.product_id IS DISTINCT FROM _product OR m.org_id IS DISTINCT FROM r.org_id OR m.school_id IS DISTINCT FROM r.school_id OR g.org_id IS DISTINCT FROM r.org_id
    OR r.transaction_id IS DISTINCT FROM b.order_id::text OR r.currency<>'SAR' OR _amount IS DISTINCT FROM r.amount OR _due IS DISTINCT FROM r.amount
    OR _transaction IS NULL OR _transaction<=0 OR _guid IS NULL OR _hash IS NULL OR _hash!~'^[a-f0-9]{64}$' OR NOT section_enabled(r.org_id,'integrations')
    OR NOT EXISTS(SELECT 1 FROM schools s JOIN pg_school_gateways p ON p.school_id=s.id WHERE s.id=r.school_id AND s.org_id=r.org_id AND s.is_active AND p.gateway_id=r.gateway_id AND p.org_id=r.org_id AND p.environment='test' AND p.is_default)
    OR NOT EXISTS(SELECT 1 FROM students s JOIN sf_obligations f ON f.student_id=s.id WHERE s.id=r.student_id AND s.school_id=r.school_id AND f.id=r.obligation_id AND f.school_id=r.school_id) THEN
    RAISE EXCEPTION 'cpay_test_confirmation_mismatch';
  END IF;
  IF _status NOT IN(3,4,7,10,13,14) THEN RAISE EXCEPTION 'cpay_test_unknown_status';END IF;
  IF b.cpay_transaction_id IS NOT NULL AND b.cpay_transaction_id IS DISTINCT FROM _transaction THEN RAISE EXCEPTION 'cpay_test_transaction_conflict';END IF;
  SELECT * INTO n FROM cpay_test_notifications WHERE gateway_id=_gateway AND guid=_guid;
  IF n.guid IS NOT NULL THEN
    IF n.request_id IS DISTINCT FROM r.id OR n.body_hash IS DISTINCT FROM _hash THEN RAISE EXCEPTION 'cpay_test_replay_conflict';END IF;
    RETURN n.result||jsonb_build_object('duplicate',true);
  END IF;
  IF _status=10 AND EXISTS(SELECT 1 FROM cpay_test_notifications x WHERE x.gateway_id=_gateway AND x.request_id=r.id AND x.result->>'status' IN('refunded','partially_refunded')) THEN
    RAISE EXCEPTION 'cpay_test_refund_conflict';
  END IF;
  UPDATE cpay_test_orders SET cpay_transaction_id=_transaction WHERE request_id=r.id;
  IF _status=10 THEN
    outcome:=_pg_confirm(r.id,'paid',r.transaction_id,r.id::text,_amount,r.currency);
    IF outcome->>'status' IS DISTINCT FROM 'paid' THEN RAISE EXCEPTION 'cpay_test_collection_refused';END IF;
  ELSE
    v:=CASE _status WHEN 3 THEN 'approved' WHEN 4 THEN 'rejected' WHEN 7 THEN 'refunded' WHEN 13 THEN 'partially_refunded' ELSE 'not_paid' END;
    outcome:=jsonb_build_object('status',v,'collection_id',r.collection_id,'duplicate',false);
  END IF;
  INSERT INTO cpay_test_notifications(gateway_id,guid,request_id,body_hash,result) VALUES(_gateway,_guid,r.id,_hash,outcome);
  RETURN outcome;
END $$;
REVOKE ALL ON FUNCTION public._cpay_test_confirm(uuid,bigint,text,bigint,integer,numeric,numeric,bigint,uuid,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._cpay_test_confirm(uuid,bigint,text,bigint,integer,numeric,numeric,bigint,uuid,text) TO service_role;
DROP FUNCTION IF EXISTS public._cpay_test_confirm(uuid,text,uuid,bigint,text,numeric,text,integer);