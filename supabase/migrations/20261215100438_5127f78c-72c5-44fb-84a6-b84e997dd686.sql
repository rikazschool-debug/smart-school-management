CREATE OR REPLACE FUNCTION public._wf_invoice_fields_claim(_actor uuid,_org uuid,_connection uuid,_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; o wf_operations;
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id=_connection FOR UPDATE;
 IF _id<>'8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e'::uuid OR _connection<>'b95a27b8-6adc-4f04-b752-1b8e1d7850f5'::uuid OR NOT _wf_test_operation_allowed(_actor,_org,_connection,_id) THEN RAISE EXCEPTION 'approved_invoice_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM wf_operations WHERE id=_id AND connection_id=_connection FOR UPDATE;
 IF o.operation<>'invoice.create' OR o.wafeq_id IS DISTINCT FROM 'inv_YCQjau2YC8SJG9u8bz7Fs3' OR o.state NOT IN ('needs_review','succeeded','unknown','processing') OR o.request_payload->>'status'<>'DRAFT' THEN RAISE EXCEPTION 'existing_draft_required'; END IF;
 IF o.lease_until>clock_timestamp() THEN RAISE EXCEPTION 'correction_already_running'; END IF;
 UPDATE wf_operations SET fence=fence+1,lease_owner=_actor::text,lease_until=clock_timestamp()+interval '2 minutes',updated_at=now() WHERE id=o.id RETURNING * INTO o;
 PERFORM _wf_audit(_org,_connection,_actor,'invoice.fields.claim',null,jsonb_build_object('operation_id',_id,'fence',o.fence,'no_payment',true),null);
 RETURN jsonb_build_object('request',o.request_payload,'document_id',o.wafeq_id,'revision',c.revision,'organization',c.wafeq_organization_id,'fence',o.fence);
END $$;
CREATE OR REPLACE FUNCTION public._wf_invoice_fields_finish(_actor uuid,_org uuid,_connection uuid,_id uuid,_fence bigint,_revision integer,_document jsonb,_fields jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; o wf_operations; k text; field_id text;
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id=_connection FOR UPDATE;
 SELECT * INTO o FROM wf_operations WHERE id=_id AND connection_id=_connection FOR UPDATE;
 IF _id<>'8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e'::uuid OR NOT _wf_test_operation_allowed(_actor,_org,_connection,_id) OR c.revision IS DISTINCT FROM _revision OR o.fence IS DISTINCT FROM _fence OR o.lease_owner IS DISTINCT FROM _actor::text OR o.lease_until<clock_timestamp() THEN RAISE EXCEPTION 'correction_fence_changed'; END IF;
 IF _document->>'id' IS DISTINCT FROM o.wafeq_id OR _document->>'organization_id' IS DISTINCT FROM c.wafeq_organization_id OR _document->>'external_id' IS DISTINCT FROM o.request_payload->>'external_id' OR _document->>'status'<>'DRAFT' OR (_document->>'amount')::numeric<>250 OR (_document->>'tax_amount')::numeric<>32.61 OR (_document->>'balance')::numeric<>250 OR _document->>'journal' IS NOT NULL OR _document->>'contact' IS DISTINCT FROM o.request_payload->>'contact' OR _document->>'branch' IS DISTINCT FROM o.request_payload->>'branch' THEN RAISE EXCEPTION 'corrected_draft_mismatch'; END IF;
 FOR k IN SELECT jsonb_object_keys(o.request_payload->'custom_fields') LOOP
  field_id:=_fields->>k;
  IF field_id IS NULL OR field_id !~ '^cf_[A-Za-z0-9]+$' OR _document->'custom_fields'->field_id IS DISTINCT FROM o.request_payload->'custom_fields'->k THEN RAISE EXCEPTION 'custom_field_readback_missing'; END IF;
 END LOOP;
 UPDATE wf_operations SET state='succeeded',last_error=null,lease_owner=null,lease_until=null,updated_at=now() WHERE id=o.id;
 UPDATE wf_findings SET status='resolved',resolved_by=_actor,resolved_at=now(),resolution='Existing draft custom fields verified by official field IDs',difference=difference||jsonb_build_object('provider_status','DRAFT','differences','[]'::jsonb,'field_ids',_fields,'corrected_readback',true) WHERE connection_id=_connection AND source_id=_id::text AND wafeq_id=o.wafeq_id AND kind='identity_reconciled_with_differences';
 PERFORM _wf_audit(_org,_connection,_actor,'invoice.fields.verified',null,jsonb_build_object('operation_id',_id,'document_id',o.wafeq_id,'provider_status','DRAFT','field_ids',_fields,'amount',250,'tax',32.61,'balance',250,'no_payment',true,'no_approval',true),null);
END $$;
REVOKE ALL ON FUNCTION public._wf_invoice_fields_claim(uuid,uuid,uuid,uuid),public._wf_invoice_fields_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_invoice_fields_claim(uuid,uuid,uuid,uuid),public._wf_invoice_fields_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';