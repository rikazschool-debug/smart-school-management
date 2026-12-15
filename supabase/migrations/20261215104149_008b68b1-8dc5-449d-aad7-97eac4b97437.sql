CREATE OR REPLACE FUNCTION public._wf_invoice_finalize_finish(_actor uuid,_org uuid,_connection uuid,_id uuid,_fence bigint,_revision integer,_document jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o wf_operations;
BEGIN
 SELECT * INTO o FROM wf_operations WHERE id=_id AND connection_id=_connection FOR UPDATE;
 IF _wf_invoice_finalize_authorize(_actor,_org,_connection,_id,_fence,_revision) IS NOT TRUE THEN RAISE EXCEPTION 'finalize_authority_changed'; END IF;
 IF _document->>'id' IS DISTINCT FROM o.wafeq_id OR _document->>'organization_id' IS DISTINCT FROM 'org_jCBmR86vFM3esU' OR _document->>'external_id' IS DISTINCT FROM o.request_payload->>'external_id' OR coalesce(_document->>'status','') NOT IN ('FINALIZED','SENT') OR _document->>'currency' IS DISTINCT FROM 'SAR' OR (_document->>'amount')::numeric IS DISTINCT FROM 250::numeric OR (_document->>'tax_amount')::numeric IS DISTINCT FROM 32.61::numeric OR (_document->>'balance')::numeric IS DISTINCT FROM 250::numeric OR coalesce(_document->>'journal','')='' OR _document->>'contact' IS DISTINCT FROM o.request_payload->>'contact' OR _document->>'branch' IS DISTINCT FROM o.request_payload->>'branch' THEN RAISE EXCEPTION 'finalized_invoice_mismatch'; END IF;
 UPDATE wf_operations SET lease_owner=null,lease_until=null,updated_at=now() WHERE id=o.id;
 UPDATE wf_findings SET difference=difference||jsonb_build_object('provider_status',_document->>'status','finalized_readback',true) WHERE connection_id=_connection AND source_id=_id::text AND wafeq_id=o.wafeq_id AND kind='identity_reconciled_with_differences';
 PERFORM _wf_audit(_org,_connection,_actor,'invoice.finalize.verified',null,jsonb_build_object('operation_id',_id,'document_id',o.wafeq_id,'provider_status',_document->>'status','amount',250,'tax',32.61,'balance',250,'journal',_document->'journal','payment_sent',false,'printing_finally_accepted',false),null);
END $$;
REVOKE ALL ON FUNCTION public._wf_invoice_finalize_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_invoice_finalize_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';