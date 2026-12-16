-- Owner approval Dec16 18:31: all records in this test scope are test data.
-- Service-only delegation; original sf_collect/worker/RLS authority remains in use.
CREATE FUNCTION public._wf_aryam_final_action(_actor uuid,_action text,_fence bigint DEFAULT NULL,_document jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; w wf_operations; claimed jsonb;
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' FOR UPDATE;
 SELECT * INTO w FROM wf_operations WHERE id='34ef76d6-d158-47f7-aa55-fd18df3acf94' AND connection_id=c.id FOR UPDATE;
 IF _actor IS NULL OR NOT EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd')
 OR _wf_owner(c.org_id,_actor) IS DISTINCT FROM true OR c.org_id IS DISTINCT FROM 'a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074'::uuid
 OR c.name IS DISTINCT FROM 'اختبار' OR c.environment IS DISTINCT FROM 'demo' OR c.status IS DISTINCT FROM 'connected'
 OR c.financial_posting_enabled IS DISTINCT FROM false OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU'
 OR w.wafeq_id IS DISTINCT FROM 'inv_2c27vTz9eZHADuev6XhsJe' OR w.state IS DISTINCT FROM 'succeeded'
 OR w.source_id IS DISTINCT FROM '2d72c2a6-95ec-4205-b553-705a18f03122'
 OR NOT EXISTS(SELECT 1 FROM wf_customer_links l JOIN students s ON s.id=l.party_id WHERE l.connection_id=c.id AND l.party_kind='student' AND s.id='9ff7971a-c01c-4fa8-b50f-62336f4b9b8e' AND s.csmart_no='10021' AND l.student_number=s.csmart_no AND l.verified_at IS NOT NULL AND l.ended_at IS NULL AND l.wafeq_organization_id=c.wafeq_organization_id AND l.wafeq_contact_id='co_h3SnzgGdRo695Uq4PtShck')
 THEN RAISE EXCEPTION 'aryam_approved_test_scope_required'; END IF;
 IF _action='claim' THEN
  IF w.lease_until>clock_timestamp() THEN RAISE EXCEPTION 'aryam_final_action_running'; END IF;
  UPDATE wf_operations SET fence=fence+1,lease_owner=_actor::text,lease_until=clock_timestamp()+interval '2 minutes' WHERE id=w.id RETURNING * INTO w;
  RETURN jsonb_build_object('fence',w.fence,'revision',c.revision,'recover_only',EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=c.id AND action='aryam.final.dispatch'), 'request',w.request_payload);
 END IF;
 IF w.fence IS DISTINCT FROM _fence OR w.lease_owner IS DISTINCT FROM _actor::text OR w.lease_until IS NULL OR w.lease_until<=clock_timestamp() THEN RAISE EXCEPTION 'aryam_final_fence_changed'; END IF;
 IF _action='authorize' THEN RETURN jsonb_build_object('allowed',true); END IF;
 IF _action='dispatch' THEN
  IF EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=c.id AND action='aryam.final.dispatch') THEN RAISE EXCEPTION 'aryam_final_send_consumed'; END IF;
  PERFORM _wf_audit(c.org_id,c.id,_actor,'aryam.final.dispatch',null,jsonb_build_object('invoice',w.wafeq_id,'fence',w.fence,'approval','20261216T1831Z'),null);
  RETURN jsonb_build_object('allowed',true);
 END IF;
 IF _action='finish' THEN
  IF _document->>'id' IS DISTINCT FROM w.wafeq_id OR _document->>'contact' IS DISTINCT FROM 'co_h3SnzgGdRo695Uq4PtShck'
  OR coalesce(_document->>'status','') NOT IN ('FINALIZED','SENT') OR nullif(_document->>'journal','') IS NULL
  OR _document->>'currency' IS DISTINCT FROM 'SAR' OR (_document->>'amount')::numeric IS DISTINCT FROM 250
  OR (_document->>'tax_amount')::numeric IS DISTINCT FROM 32.61 OR (_document->>'balance')::numeric IS DISTINCT FROM 250
  THEN RAISE EXCEPTION 'aryam_final_readback_mismatch'; END IF;
  UPDATE wf_operations SET lease_owner=NULL,lease_until=NULL WHERE id=w.id;
  PERFORM _wf_audit(c.org_id,c.id,_actor,'aryam.final.verified',null,jsonb_build_object('invoice',w.wafeq_id,'document',_document,'approval','20261216T1831Z'),null);
  RETURN jsonb_build_object('verified',true,'invoice',w.wafeq_id);
 END IF;
 RAISE EXCEPTION 'aryam_final_action_invalid';
END $$;
CREATE FUNCTION public._sf_aryam_collect_test(_actor uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; cid uuid; prior_sub text; payload jsonb;
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' FOR UPDATE;
 IF _actor IS NULL OR _wf_owner(c.org_id,_actor) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT 1 FROM private.bank_test_environment WHERE id AND project_ref='czoaudsfbinpkwqsmhrd')
 OR c.environment IS DISTINCT FROM 'demo' OR c.status IS DISTINCT FROM 'connected' OR c.name IS DISTINCT FROM 'اختبار'
 OR c.financial_posting_enabled IS DISTINCT FROM false OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU'
 OR (clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date <> '2026-12-16'::date
 OR NOT EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=c.id AND action='aryam.final.verified')
 OR NOT EXISTS(SELECT 1 FROM sf_obligations o JOIN students s ON s.id=o.student_id WHERE o.id='2d72c2a6-95ec-4205-b553-705a18f03122' AND s.id='9ff7971a-c01c-4fa8-b50f-62336f4b9b8e' AND s.csmart_no='10021' AND o.school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' AND o.amount=250)
 THEN RAISE EXCEPTION 'aryam_test_collection_scope_required'; END IF;
 payload:=jsonb_build_object('method','mada','paid_at','2026-12-16','ref','RZ-P2-10021-100-20261216','payer','اختبار معتمد من مدير النظام','notes','اختبار100 ريال معتمد 16 ديسمبر، نطاق ركاز والراء التجريبي فقط','collection_confirmed',true,'outlet_id','2ae3f538-960c-4b96-8a8e-c342604ed678','method_id','6e43a38e-b75b-4f05-aea1-89d68e22ed9b','allocations',jsonb_build_array(jsonb_build_object('obligation_id','2d72c2a6-95ec-4205-b553-705a18f03122','amount',100)));
 prior_sub:=current_setting('request.jwt.claim.sub',true);
 PERFORM set_config('request.jwt.claim.sub',_actor::text,true);
 cid:=sf_collect('9ff7971a-c01c-4fa8-b50f-62336f4b9b8e','b8e25909-57d8-4a30-bab0-c8db038d7b1b',payload);
 PERFORM set_config('request.jwt.claim.sub',coalesce(prior_sub,''),true);
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public._wf_aryam_final_action(uuid,text,bigint,jsonb),public._sf_aryam_collect_test(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_aryam_final_action(uuid,text,bigint,jsonb),public._sf_aryam_collect_test(uuid) TO service_role;
NOTIFY pgrst,'reload schema';
