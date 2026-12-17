CREATE OR REPLACE FUNCTION public._wf_issued_invoice_repair(_actor uuid,_org uuid,_connection uuid,_id uuid,_action text,_fence bigint DEFAULT NULL,_revision integer DEFAULT NULL,_document jsonb DEFAULT NULL,_fields jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; o wf_operations; k text; evidence jsonb;
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id=_connection FOR UPDATE;
 SELECT * INTO o FROM wf_operations WHERE id=_id AND connection_id=_connection FOR UPDATE;
 IF _id IS DISTINCT FROM '1a9aaaca-e6e3-4183-8a28-481ad5804b15'::uuid OR _connection IS DISTINCT FROM 'b95a27b8-6adc-4f04-b752-1b8e1d7850f5'::uuid OR _org IS DISTINCT FROM 'a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074'::uuid OR NOT coalesce(_wf_test_operation_allowed(_actor,_org,_connection,_id),false) OR o.source_id IS DISTINCT FROM 'f301821e-0dc4-46f1-be8b-700a2d9848fd' OR o.operation IS DISTINCT FROM 'invoice.create' OR o.last_error='dead_letter' THEN RAISE EXCEPTION 'approved_invoice_scope_required' USING ERRCODE='42501'; END IF;
 IF _action='claim' THEN
  IF o.state NOT IN ('unknown','needs_review','succeeded') OR o.lease_until>clock_timestamp() THEN RAISE EXCEPTION 'repair_not_claimable'; END IF;
  UPDATE wf_operations SET fence=fence+1,lease_owner=_actor::text,lease_until=clock_timestamp()+interval '2 minutes',updated_at=now() WHERE id=o.id RETURNING * INTO o;
  PERFORM _wf_audit(_org,_connection,_actor,'invoice.issued_repair.claim',null,jsonb_build_object('operation_id',o.id,'fence',o.fence,'no_invoice_create',true),null);
  RETURN jsonb_build_object('request',o.request_payload,'revision',c.revision,'fence',o.fence,'organization',c.wafeq_organization_id,'document_id','inv_Akdvrb5e85muWvmRWDNArr');
 END IF;
 IF o.fence IS DISTINCT FROM _fence OR c.revision IS DISTINCT FROM _revision OR o.lease_owner IS DISTINCT FROM _actor::text OR o.lease_until<clock_timestamp() THEN RAISE EXCEPTION 'repair_fence_changed'; END IF;
 IF _action='authorize' THEN RETURN 'true'::jsonb; END IF;
 IF _action='patch' THEN
  IF EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=_connection AND action='invoice.issued_repair.patch_started' AND after_data->>'operation_id'=_id::text) THEN RETURN 'false'::jsonb; END IF;
  PERFORM _wf_audit(_org,_connection,_actor,'invoice.issued_repair.patch_started',null,jsonb_build_object('operation_id',_id,'document_id','inv_Akdvrb5e85muWvmRWDNArr','fields_only',true), 'Owner requested repair of the existing invoice; a lost field-correction response is read-only recoverable.');
  RETURN 'true'::jsonb;
 END IF;
 IF _action<>'finish' THEN RAISE EXCEPTION 'invalid_repair_action'; END IF;
 IF _document->>'id' IS DISTINCT FROM 'inv_Akdvrb5e85muWvmRWDNArr' OR _document->>'organization_id' IS DISTINCT FROM c.wafeq_organization_id OR _document->>'external_id' IS DISTINCT FROM o.request_payload->>'external_id' OR _document->>'status' NOT IN ('SENT','FINALIZED') OR nullif(_document->>'journal','') IS NULL OR (_document->>'amount')::numeric IS DISTINCT FROM 1000::numeric OR (_document->>'tax_amount')::numeric IS DISTINCT FROM 0::numeric OR (_document->>'balance')::numeric IS DISTINCT FROM 1000::numeric OR _document->>'contact' IS DISTINCT FROM o.request_payload->>'contact' OR _document->>'branch' IS DISTINCT FROM o.request_payload->>'branch' OR _document->>'currency' IS DISTINCT FROM 'SAR' THEN RAISE EXCEPTION 'issued_invoice_mismatch'; END IF;
 IF _fields IS DISTINCT FROM jsonb_build_object('اسم ولي الأمر','cf_JzfDwRUn9wjTa2cAs9UciC','رقم هوية ولي الأمر','cf_VkJGwfCJY666E95F87Rg2s') THEN RAISE EXCEPTION 'verified_fields_required'; END IF;
 FOR k IN SELECT jsonb_object_keys(o.request_payload->'custom_fields') LOOP
  IF _document->'custom_fields'->(_fields->>k) IS DISTINCT FROM o.request_payload->'custom_fields'->k THEN RAISE EXCEPTION 'custom_field_readback_missing'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM wf_operations WHERE connection_id=_connection AND wafeq_id=_document->>'id' AND id<>o.id) THEN RAISE EXCEPTION 'document_already_linked'; END IF;
 evidence:=jsonb_build_object('provider_status',_document->>'status','document_id',_document->>'id','field_ids',_fields,'differences','[]'::jsonb,'issued_readback',true,'journal',_document->>'journal','no_invoice_create',true);
 UPDATE wf_operations SET wafeq_id=_document->>'id',state='succeeded',last_error=null,lease_owner=null,lease_until=null,updated_at=now() WHERE id=o.id;
 INSERT INTO wf_findings(connection_id,school_id,kind,source_id,wafeq_id,difference,status,resolved_by,resolved_at,resolution) VALUES(c.id,o.school_id,'identity_reconciled_with_differences',o.id::text,_document->>'id',evidence,'resolved',_actor,now(),'Issued original and both custom fields verified; no new invoice') ON CONFLICT DO NOTHING;
 PERFORM _wf_audit(_org,_connection,_actor,'invoice.issued_repair.verified',null,evidence||jsonb_build_object('operation_id',o.id),null);
 RETURN evidence;
END $$;
REVOKE ALL ON FUNCTION public._wf_issued_invoice_repair(uuid,uuid,uuid,uuid,text,bigint,integer,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_issued_invoice_repair(uuid,uuid,uuid,uuid,text,bigint,integer,jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';