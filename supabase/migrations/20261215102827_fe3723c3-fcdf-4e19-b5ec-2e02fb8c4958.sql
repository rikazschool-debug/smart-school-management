CREATE OR REPLACE FUNCTION public._wf_invoice_finalize_claim(_actor uuid,_org uuid,_connection uuid,_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; o wf_operations;
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id=_connection FOR UPDATE;
 IF _actor IS NULL OR _id IS DISTINCT FROM '8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e'::uuid OR _connection IS DISTINCT FROM 'b95a27b8-6adc-4f04-b752-1b8e1d7850f5'::uuid OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU' OR _wf_test_operation_allowed(_actor,_org,_connection,_id) IS NOT TRUE THEN RAISE EXCEPTION 'approved_invoice_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM wf_operations WHERE id=_id AND connection_id=_connection FOR UPDATE;
 IF o.state IS DISTINCT FROM 'succeeded' OR o.wafeq_id IS DISTINCT FROM 'inv_YCQjau2YC8SJG9u8bz7Fs3' OR o.operation IS DISTINCT FROM 'invoice.create' THEN RAISE EXCEPTION 'linked_invoice_required'; END IF;
 IF o.lease_until>clock_timestamp() THEN RAISE EXCEPTION 'invoice_action_running'; END IF;
 IF EXISTS(SELECT 1 FROM wf_operations p WHERE p.id='d286920e-72be-4245-b6cb-578a10c6b7a1' AND (p.lease_until>clock_timestamp() OR p.state='processing')) THEN RAISE EXCEPTION 'payment_action_running'; END IF;
 UPDATE wf_operations SET fence=fence+1,lease_owner=_actor::text,lease_until=clock_timestamp()+interval '2 minutes',updated_at=now() WHERE id=o.id RETURNING * INTO o;
 PERFORM _wf_audit(_org,_connection,_actor,'invoice.finalize.claim',null,jsonb_build_object('operation_id',_id,'document_id',o.wafeq_id,'fence',o.fence,'amount',250,'payment_sent',false),null);
 RETURN jsonb_build_object('request',o.request_payload,'document_id',o.wafeq_id,'organization',c.wafeq_organization_id,'revision',c.revision,'fence',o.fence);
END $$;
CREATE OR REPLACE FUNCTION public._wf_invoice_finalize_authorize(_actor uuid,_org uuid,_connection uuid,_id uuid,_fence bigint,_revision integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT _actor IS NOT NULL AND _id='8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e'::uuid AND _connection='b95a27b8-6adc-4f04-b752-1b8e1d7850f5'::uuid AND _wf_test_operation_allowed(_actor,_org,_connection,_id) IS TRUE AND EXISTS(SELECT 1 FROM wf_operations o JOIN wf_connections c ON c.id=o.connection_id WHERE o.id=_id AND c.id=_connection AND c.revision=_revision AND c.wafeq_organization_id='org_jCBmR86vFM3esU' AND o.fence=_fence AND o.lease_owner=_actor::text AND o.lease_until>statement_timestamp() AND o.wafeq_id='inv_YCQjau2YC8SJG9u8bz7Fs3');
$$;
CREATE OR REPLACE FUNCTION public._wf_invoice_finalize_finish(_actor uuid,_org uuid,_connection uuid,_id uuid,_fence bigint,_revision integer,_document jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o wf_operations;
BEGIN
 SELECT * INTO o FROM wf_operations WHERE id=_id AND connection_id=_connection FOR UPDATE;
 IF _wf_invoice_finalize_authorize(_actor,_org,_connection,_id,_fence,_revision) IS NOT TRUE THEN RAISE EXCEPTION 'finalize_authority_changed'; END IF;
 IF _document->>'id' IS DISTINCT FROM o.wafeq_id OR _document->>'organization_id' IS DISTINCT FROM 'org_jCBmR86vFM3esU' OR _document->>'external_id' IS DISTINCT FROM o.request_payload->>'external_id' OR _document->>'status' IS DISTINCT FROM 'FINALIZED' OR _document->>'currency' IS DISTINCT FROM 'SAR' OR (_document->>'amount')::numeric IS DISTINCT FROM 250::numeric OR (_document->>'tax_amount')::numeric IS DISTINCT FROM 32.61::numeric OR (_document->>'balance')::numeric IS DISTINCT FROM 250::numeric OR _document->>'journal' IS NULL OR _document->>'contact' IS DISTINCT FROM o.request_payload->>'contact' OR _document->>'branch' IS DISTINCT FROM o.request_payload->>'branch' THEN RAISE EXCEPTION 'finalized_invoice_mismatch'; END IF;
 UPDATE wf_operations SET lease_owner=null,lease_until=null,updated_at=now() WHERE id=o.id;
 UPDATE wf_findings SET difference=difference||jsonb_build_object('provider_status','FINALIZED','finalized_readback',true) WHERE connection_id=_connection AND source_id=_id::text AND wafeq_id=o.wafeq_id AND kind='identity_reconciled_with_differences';
 PERFORM _wf_audit(_org,_connection,_actor,'invoice.finalize.verified',null,jsonb_build_object('operation_id',_id,'document_id',o.wafeq_id,'provider_status','FINALIZED','amount',250,'tax',32.61,'balance',250,'journal',_document->'journal','payment_sent',false,'printing_finally_accepted',false),null);
END $$;
REVOKE ALL ON FUNCTION public._wf_invoice_finalize_claim(uuid,uuid,uuid,uuid),public._wf_invoice_finalize_authorize(uuid,uuid,uuid,uuid,bigint,integer),public._wf_invoice_finalize_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_invoice_finalize_claim(uuid,uuid,uuid,uuid),public._wf_invoice_finalize_authorize(uuid,uuid,uuid,uuid,bigint,integer),public._wf_invoice_finalize_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';