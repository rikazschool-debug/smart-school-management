ALTER TABLE public.cpay_test_merchants
  ADD COLUMN merchant_name text,
  ADD COLUMN merchant_email text,
  ADD COLUMN merchant_phone text;

CREATE FUNCTION public._cpay_test_merchant_save_v2(
  _actor uuid,_gateway uuid,_school uuid,_merchant bigint,_product bigint,
  _name text,_email text,_phone text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g pg_gateways; m cpay_test_merchants;
  old_sub text:=current_setting('request.jwt.claim.sub',true);
  old_claims text:=current_setting('request.jwt.claims',true);
BEGIN
  PERFORM set_config('request.jwt.claim.sub',_actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
  SELECT * INTO g FROM pg_gateways WHERE id=_gateway FOR UPDATE;
  IF g.id IS NULL OR g.config->>'provider' IS DISTINCT FROM 'cpay' OR g.config->>'environment' IS DISTINCT FROM 'test'
    OR NOT coalesce(is_org_owner(g.org_id),false) OR NOT section_enabled(g.org_id,'integrations')
    OR NOT EXISTS(SELECT 1 FROM schools s WHERE s.id=_school AND s.org_id=g.org_id AND s.is_active)
    OR _merchant IS NULL OR _merchant<=0 OR _product IS NULL OR _product<=0 THEN
    RAISE EXCEPTION 'cpay_test_scope' USING errcode='42501';
  END IF;
  IF EXISTS(SELECT 1 FROM cpay_test_merchants x WHERE x.gateway_id=_gateway AND x.merchant_id=_merchant AND x.school_id IS DISTINCT FROM _school) THEN
    RAISE EXCEPTION 'cpay_test_merchant_already_linked';
  END IF;
  SELECT * INTO m FROM cpay_test_merchants WHERE gateway_id=_gateway AND school_id=_school FOR UPDATE;
  IF m.school_id IS NOT NULL AND EXISTS(SELECT 1 FROM cpay_test_orders o WHERE o.gateway_id=_gateway AND o.merchant_id=m.merchant_id)
    AND (m.merchant_id IS DISTINCT FROM _merchant OR m.product_id IS DISTINCT FROM _product) THEN
    RAISE EXCEPTION 'cpay_test_mapping_locked';
  END IF;
  INSERT INTO cpay_test_merchants(gateway_id,merchant_id,school_id,org_id,product_id,merchant_name,merchant_email,merchant_phone)
  VALUES(_gateway,_merchant,_school,g.org_id,_product,nullif(btrim(_name),''),nullif(btrim(_email),''),nullif(btrim(_phone),''))
  ON CONFLICT(gateway_id,school_id) DO UPDATE SET merchant_id=EXCLUDED.merchant_id,product_id=EXCLUDED.product_id,
    merchant_name=EXCLUDED.merchant_name,merchant_email=EXCLUDED.merchant_email,merchant_phone=EXCLUDED.merchant_phone;
  INSERT INTO pg_events(org_id,gateway_id,actor_id,event) VALUES(g.org_id,g.id,_actor,'cpay_test_merchant_bound');
  PERFORM set_config('request.jwt.claims',coalesce(old_claims,''),true);
  PERFORM set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
END $$;

CREATE FUNCTION public._cpay_test_config_save(
  _actor uuid,_org uuid,_gateway uuid,_config jsonb,_cipher text,_school uuid,
  _merchant bigint,_product bigint,_name text,_email text,_phone text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v uuid; g pg_gateways;
  old_sub text:=current_setting('request.jwt.claim.sub',true);
  old_claims text:=current_setting('request.jwt.claims',true);
BEGIN
  PERFORM set_config('request.jwt.claim.sub',_actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
  IF NOT coalesce(is_org_owner(_org),false) OR NOT section_enabled(_org,'integrations')
    OR _config->>'provider'<>'cpay' OR _config->>'environment'<>'test'
    OR _config->>'baseUrl'<>'https://cpay-stg.classera.com' OR length(coalesce(_cipher,''))<20 THEN
    RAISE EXCEPTION 'cpay_test_configuration_refused' USING errcode='42501';
  END IF;
  IF _gateway IS NULL THEN
    INSERT INTO pg_gateways(org_id,config,credential_cipher,configured_by)
    VALUES(_org,_config,_cipher,_actor) RETURNING id INTO v;
  ELSE
    SELECT * INTO g FROM pg_gateways WHERE id=_gateway AND org_id=_org FOR UPDATE;
    IF g.id IS NULL OR g.config->>'provider' IS DISTINCT FROM 'cpay' OR g.config->>'environment' IS DISTINCT FROM 'test' THEN
      RAISE EXCEPTION 'cpay_test_configuration_refused' USING errcode='42501';
    END IF;
    v:=g.id;
    IF g.config IS DISTINCT FROM _config OR g.credential_cipher IS DISTINCT FROM _cipher THEN
      UPDATE pg_gateways SET config=_config,credential_cipher=_cipher,configured_by=_actor,
        revision=revision+1,last_test_ok=false,last_payment_test_at=null,last_test_at=null,last_error=null
      WHERE id=v;
    END IF;
  END IF;
  PERFORM _cpay_test_merchant_save_v2(_actor,v,_school,_merchant,_product,_name,_email,_phone);
  INSERT INTO pg_events(org_id,gateway_id,actor_id,event) VALUES(_org,v,_actor,'cpay_configuration_saved');
  PERFORM set_config('request.jwt.claims',coalesce(old_claims,''),true);
  PERFORM set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
  RETURN v;
END $$;

CREATE FUNCTION public._cpay_test_event(_actor uuid,_gateway uuid,_event text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g pg_gateways;
  old_sub text:=current_setting('request.jwt.claim.sub',true);
  old_claims text:=current_setting('request.jwt.claims',true);
BEGIN
  PERFORM set_config('request.jwt.claim.sub',_actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
  SELECT * INTO g FROM pg_gateways WHERE id=_gateway;
  IF g.id IS NULL OR g.config->>'provider' IS DISTINCT FROM 'cpay' OR g.config->>'environment' IS DISTINCT FROM 'test'
    OR NOT coalesce(is_org_owner(g.org_id),false) OR _event IS NULL OR length(_event)>100 THEN
    RAISE EXCEPTION 'cpay_test_scope' USING errcode='42501';
  END IF;
  INSERT INTO pg_events(org_id,gateway_id,actor_id,event) VALUES(g.org_id,g.id,_actor,_event);
  PERFORM set_config('request.jwt.claims',coalesce(old_claims,''),true);
  PERFORM set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
END $$;

CREATE FUNCTION public.cpay_workspace(_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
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
    'operations',coalesce((SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM (
      SELECT jsonb_build_object('id',r.id,'gateway_id',r.gateway_id,'school_id',r.school_id,'school_name',sc.name,
        'student_id',st.id,'student_name',st.full_name,'student_number',coalesce(st.csmart_no,st.student_no),
        'obligation_id',r.obligation_id,'fee_kind',f.kind,'amount',r.amount,'currency',r.currency,'status',r.status,
        'transaction_id',r.transaction_id,'checkout_url',r.checkout_url,'collection_id',r.collection_id,
        'created_at',r.created_at,'updated_at',r.updated_at,'invoice_no',o.invoice_no,'order_id',o.order_id,
        'merchant_id',o.merchant_id,'cpay_transaction_id',o.cpay_transaction_id) AS x
      FROM pg_requests r JOIN pg_gateways g ON g.id=r.gateway_id JOIN schools sc ON sc.id=r.school_id
      JOIN students st ON st.id=r.student_id JOIN sf_obligations f ON f.id=r.obligation_id
      LEFT JOIN cpay_test_orders o ON o.request_id=r.id
      WHERE r.org_id=_org AND g.config->>'provider'='cpay' ORDER BY r.created_at DESC LIMIT 500
    ) q),'[]'),
    'notifications',coalesce((SELECT jsonb_agg(jsonb_build_object('guid',n.guid,'request_id',n.request_id,
      'gateway_id',n.gateway_id,'status',n.result->>'status','duplicate',coalesce((n.result->>'duplicate')::boolean,false),
      'created_at',n.created_at) ORDER BY n.created_at DESC) FROM cpay_test_notifications n
      JOIN pg_gateways g ON g.id=n.gateway_id WHERE g.org_id=_org AND g.config->>'provider'='cpay'),'[]'),
    'events',coalesce((SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM (
      SELECT jsonb_build_object('id',e.id,'event',e.event,'request_id',e.request_id,'gateway_id',e.gateway_id,
        'actor',coalesce(p.full_name,'النظام'),'created_at',e.created_at) AS x
      FROM pg_events e JOIN pg_gateways g ON g.id=e.gateway_id LEFT JOIN profiles p ON p.id=e.actor_id
      WHERE e.org_id=_org AND g.config->>'provider'='cpay' ORDER BY e.created_at DESC LIMIT 500
    ) q),'[]')
  );
END $$;

REVOKE ALL ON FUNCTION public._cpay_test_merchant_save_v2(uuid,uuid,uuid,bigint,bigint,text,text,text),
  public._cpay_test_config_save(uuid,uuid,uuid,jsonb,text,uuid,bigint,bigint,text,text,text),
  public._cpay_test_event(uuid,uuid,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._cpay_test_merchant_save_v2(uuid,uuid,uuid,bigint,bigint,text,text,text),
  public._cpay_test_config_save(uuid,uuid,uuid,jsonb,text,uuid,bigint,bigint,text,text,text),
  public._cpay_test_event(uuid,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.cpay_workspace(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.cpay_workspace(uuid) TO authenticated,service_role;
COMMENT ON FUNCTION public.cpay_workspace(uuid) IS 'Owner-only C-Pay test workspace; safe projections with no credential ciphertext or payment-card fields.';