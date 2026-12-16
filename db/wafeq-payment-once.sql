-- Explicit owner approval 2026-12-16T10:15Z. No new collection/operation or general posting.
CREATE OR REPLACE FUNCTION public._wf_payment_once_requalify(_actor uuid,_proof jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; o wf_operations; src jsonb; snap jsonb; p jsonb;
 v_id uuid:='d286920e-72be-4245-b6cb-578a10c6b7a1';
 v_connection uuid:='b95a27b8-6adc-4f04-b752-1b8e1d7850f5';
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id=v_connection FOR UPDATE;
 SELECT * INTO o FROM wf_operations WHERE id=v_id AND connection_id=c.id FOR UPDATE;
 IF _actor IS NULL OR c.name IS DISTINCT FROM 'اختبار' OR c.environment IS DISTINCT FROM 'demo'
    OR c.status IS DISTINCT FROM 'connected' OR c.financial_posting_enabled IS NOT FALSE
    OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU'
    OR _wf_test_operation_allowed(_actor,c.org_id,c.id,o.id) IS NOT TRUE
    THEN RAISE EXCEPTION 'approved_payment_scope_required'; END IF;
 IF EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=c.id AND action='payment.once.requalified'
    AND after_data->>'approval_key'='20261216T1015Z') THEN RAISE EXCEPTION 'payment_once_approval_consumed'; END IF;
 IF o.operation IS DISTINCT FROM 'payment.create' OR o.source_type IS DISTINCT FROM 'sf_collections'
    OR o.source_id IS DISTINCT FROM 'b76d5167-cc61-422e-b43c-36784d8a83c4'
    OR o.state IS DISTINCT FROM 'failed' OR o.last_error IS DISTINCT FROM 'dead_letter'
    OR o.attempts IS DISTINCT FROM 1 OR o.wafeq_id IS NOT NULL OR o.lease_until>clock_timestamp()
    THEN RAISE EXCEPTION 'existing_failed_payment_required'; END IF;
 IF (_proof->>'duplicateSearchComplete')::boolean IS DISTINCT FROM true
    OR (_proof->>'noExistingReceipt')::boolean IS DISTINCT FROM true OR (_proof->>'amount')::numeric IS DISTINCT FROM 250
    OR _proof->>'verifiedAt' IS NULL
    OR (_proof->>'verifiedAt')::timestamptz NOT BETWEEN clock_timestamp()-interval '2 minutes' AND clock_timestamp()
    THEN RAISE EXCEPTION 'fresh_payment_absence_proof_required'; END IF;
 src:=_wf_source(c.org_id,'sf_collections',o.source_id::uuid); snap:=_wf_snapshot(c.id,src);
 IF (src->>'amount')::numeric IS DISTINCT FROM 250 OR src->>'method' IS DISTINCT FROM 'mada'
    OR src->>'date' IS DISTINCT FROM '2026-12-14' OR src->>'wafeq_id' IS NOT NULL
    OR (src->>'accounting_confirmed')::boolean IS NOT FALSE
    OR o.source_hash IS DISTINCT FROM encode(extensions.digest(src::text,'sha256'),'hex')
    OR snap#>>'{collection_outlet,account_id}' IS DISTINCT FROM 'acc_gsscEKbWX6kAjStPXz7rWM'
    OR snap#>>'{linked_student_customer,contact_id}' IS DISTINCT FROM 'co_6An5hYk3qj8C7TEEfJzdQ2'
    THEN RAISE EXCEPTION 'payment_source_or_account_changed'; END IF;
 IF (o.request_payload->>'amount')::numeric IS DISTINCT FROM 250 OR o.request_payload->>'currency' IS DISTINCT FROM 'SAR'
    OR o.request_payload->>'external_id' IS DISTINCT FROM 'rikaz:sf_collections:b76d5167-cc61-422e-b43c-36784d8a83c4'
    OR o.request_payload#>>'{invoice_payments,0,invoice}' IS DISTINCT FROM 'inv_YCQjau2YC8SJG9u8bz7Fs3'
    OR jsonb_array_length(o.request_payload->'invoice_payments') IS DISTINCT FROM 1
    THEN RAISE EXCEPTION 'approved_payment_payload_required'; END IF;
 p:=o.request_payload||jsonb_build_object('contact',snap#>>'{linked_student_customer,contact_id}');
 PERFORM _wf_audit(c.org_id,c.id,_actor,'payment.once.requalified',to_jsonb(o),
   jsonb_build_object('approval_key','20261216T1015Z','operation_id',o.id,'maximum_attempts',2,'proof',_proof),
   'Explicit owner approval: existing250 payment, one send only after fresh absence proof');
 UPDATE wf_operations SET state='pending',last_error=null,next_retry_at=null,lease_owner=null,lease_until=null,
   mapping_snapshot=snap,request_payload=p,request_hash=encode(extensions.digest(p::text,'sha256'),'hex'),updated_at=now()
   WHERE id=o.id;
END $$;
CREATE OR REPLACE FUNCTION public._wf_payment_once_budget() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.id='d286920e-72be-4245-b6cb-578a10c6b7a1'::uuid
    AND EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=NEW.connection_id AND action='payment.once.requalified'
      AND after_data->>'approval_key'='20261216T1015Z') AND NEW.attempts>2
    THEN RAISE EXCEPTION 'payment_once_attempt_exhausted'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public._wf_payment_once_dispatch(_actor uuid,_fence bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; o wf_operations;
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' FOR UPDATE;
 SELECT * INTO o FROM wf_operations WHERE id='d286920e-72be-4245-b6cb-578a10c6b7a1' AND connection_id=c.id FOR UPDATE;
 IF _actor IS NULL OR _wf_test_operation_allowed(_actor,c.org_id,c.id,o.id) IS NOT TRUE
    OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU' OR c.financial_posting_enabled IS NOT FALSE
    OR o.state IS DISTINCT FROM 'processing' OR o.attempts IS DISTINCT FROM 2 OR o.fence IS DISTINCT FROM _fence
    OR o.lease_owner IS DISTINCT FROM _actor::text OR o.lease_until<=clock_timestamp()
    THEN RAISE EXCEPTION 'payment_once_dispatch_scope_changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=c.id AND action='payment.once.requalified'
    AND after_data->>'approval_key'='20261216T1015Z') OR EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=c.id
    AND action='payment.once.dispatch' AND after_data->>'approval_key'='20261216T1015Z')
    THEN RAISE EXCEPTION 'payment_once_approval_consumed'; END IF;
 PERFORM _wf_audit(c.org_id,c.id,_actor,'payment.once.dispatch',null,
   jsonb_build_object('approval_key','20261216T1015Z','operation_id',o.id,'fence',o.fence,'amount',250),null);
END $$;
REVOKE ALL ON FUNCTION public._wf_payment_once_requalify(uuid,jsonb),public._wf_payment_once_budget(),public._wf_payment_once_dispatch(uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_payment_once_requalify(uuid,jsonb),public._wf_payment_once_budget(),public._wf_payment_once_dispatch(uuid,bigint) TO service_role;
DROP TRIGGER IF EXISTS wf_payment_once_budget ON public.wf_operations;
CREATE TRIGGER wf_payment_once_budget BEFORE UPDATE ON public.wf_operations FOR EACH ROW EXECUTE FUNCTION public._wf_payment_once_budget();