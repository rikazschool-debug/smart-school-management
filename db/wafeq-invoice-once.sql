-- Explicit owner approval 2026-12-17T20:54Z («ابدأ»): ONE resend of the existing rejected 1000-SAR test invoice
-- (operation 1a9aaaca…, student 0002, connection «اختبار»). Wafeq refused it (HTTP 400) because the general tuition
-- item of the mapping was removed from Wafeq on 2026-12-15; only the line item/description may change.
-- No new operation, no general posting, original failure kept in immutable audit, sending budget enforced.
CREATE OR REPLACE FUNCTION public._wf_invoice_once_requalify(_actor uuid,_proof jsonb,_request jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c wf_connections; o wf_operations; src jsonb; snap jsonb; line jsonb; old_line jsonb;
 v_id uuid:='1a9aaaca-e6e3-4183-8a28-481ad5804b15';
 v_connection uuid:='b95a27b8-6adc-4f04-b752-1b8e1d7850f5';
 v_source uuid:='f301821e-0dc4-46f1-be8b-700a2d9848fd';
 v_key text:='20261217T2054Z';
BEGIN
 SELECT * INTO c FROM wf_connections WHERE id=v_connection FOR UPDATE;
 SELECT * INTO o FROM wf_operations WHERE id=v_id AND connection_id=c.id FOR UPDATE;
 IF _actor IS NULL OR NOT _wf_owner(c.org_id,_actor) OR c.name IS DISTINCT FROM 'اختبار' OR c.environment IS DISTINCT FROM 'demo'
    OR c.status IS DISTINCT FROM 'connected' OR c.financial_posting_enabled IS NOT FALSE
    OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU'
    OR _wf_test_operation_allowed(_actor,c.org_id,c.id,o.id) IS NOT TRUE
    THEN RAISE EXCEPTION 'approved_invoice_scope_required'; END IF;
 IF EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=c.id AND action='invoice.once.requalified'
    AND after_data->>'approval_key'=v_key) THEN RAISE EXCEPTION 'invoice_once_approval_consumed'; END IF;
 IF o.operation IS DISTINCT FROM 'invoice.create' OR o.source_type IS DISTINCT FROM 'sf_obligations'
    OR o.source_id IS DISTINCT FROM v_source::text
    OR o.state IS DISTINCT FROM 'failed' OR o.last_error IS DISTINCT FROM 'dead_letter'
    OR o.attempts IS DISTINCT FROM 2 OR o.wafeq_id IS NOT NULL OR o.lease_until>clock_timestamp()
    THEN RAISE EXCEPTION 'existing_rejected_invoice_required'; END IF;
 IF (_proof->>'duplicateSearchComplete')::boolean IS DISTINCT FROM true
    OR (_proof->>'noExistingInvoice')::boolean IS DISTINCT FROM true OR _proof->>'verifiedAt' IS NULL
    OR (_proof->>'verifiedAt')::timestamptz NOT BETWEEN clock_timestamp()-interval '2 minutes' AND clock_timestamp()
    THEN RAISE EXCEPTION 'fresh_invoice_absence_proof_required'; END IF;
 src:=_wf_source(c.org_id,'sf_obligations',v_source); snap:=_wf_snapshot(c.id,src);
 IF (src->>'amount')::numeric IS DISTINCT FROM 1000 OR src->>'wafeq_id' IS NOT NULL
    OR (src->>'accounting_confirmed')::boolean IS TRUE
    OR o.source_hash IS DISTINCT FROM encode(extensions.digest(src::text,'sha256'),'hex')
    OR o.mapping_snapshot IS DISTINCT FROM snap
    THEN RAISE EXCEPTION 'invoice_source_or_mapping_changed'; END IF;
 line:=_request#>'{line_items,0}'; old_line:=o.request_payload#>'{line_items,0}';
 -- Only the service item and its description may differ from the rejected request.
 IF (_request - 'line_items') IS DISTINCT FROM (o.request_payload - 'line_items')
    OR jsonb_array_length(_request->'line_items') IS DISTINCT FROM 1
    OR (line - 'item' - 'description') IS DISTINCT FROM (old_line - 'item' - 'description')
    OR (line->>'unit_amount')::numeric IS DISTINCT FROM 1000 OR (line->>'quantity')::numeric IS DISTINCT FROM 1
    OR _request->'_simulation_blockers' IS DISTINCT FROM '[]'::jsonb
    OR _request->>'external_id' IS DISTINCT FROM 'rikaz:sf_obligations:'||v_source::text
    THEN RAISE EXCEPTION 'approved_invoice_payload_required'; END IF;
 -- The new item must be the owner-approved link of the student's own grade and still exist in Wafeq.
 IF NOT EXISTS(
   SELECT 1 FROM wf_phase2_service_links l
   JOIN enrollments e ON e.student_id=(src->>'student_id')::uuid AND e.school_id=l.school_id AND e.year_id=l.year_id AND e.status='active'
   JOIN sections s ON s.id=e.section_id AND s.grade_id=l.grade_id
   JOIN wf_reference r ON r.connection_id=l.connection_id AND r.resource='items' AND r.external_id=l.wafeq_item_id AND r.removed_at IS NULL
   WHERE l.connection_id=c.id AND l.school_id=(src->>'school_id')::uuid AND l.year_id=(src->>'year_id')::uuid
     AND l.kind='tuition' AND l.approved AND l.wafeq_organization_id=c.wafeq_organization_id
     AND l.connection_revision=c.revision AND l.wafeq_item_id=line->>'item')
   THEN RAISE EXCEPTION 'approved_service_item_required'; END IF;
 PERFORM _wf_audit(c.org_id,c.id,_actor,'invoice.once.requalified',to_jsonb(o),
   jsonb_build_object('approval_key',v_key,'operation_id',o.id,'maximum_attempts',3,'proof',_proof,
     'item_before',old_line->>'item','item_after',line->>'item'),
   'Explicit owner approval: existing 1000 invoice, one send only after fresh absence proof; removed service item replaced by the approved grade item');
 UPDATE wf_operations SET state='pending',last_error=null,next_retry_at=null,lease_owner=null,lease_until=null,
   request_payload=_request,request_hash=encode(extensions.digest(_request::text,'sha256'),'hex'),updated_at=now()
   WHERE id=o.id;
END $$;
CREATE OR REPLACE FUNCTION public._wf_invoice_once_budget() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.id='1a9aaaca-e6e3-4183-8a28-481ad5804b15'::uuid
    AND EXISTS(SELECT 1 FROM wf_audit WHERE connection_id=NEW.connection_id AND action='invoice.once.requalified'
      AND after_data->>'approval_key'='20261217T2054Z') AND NEW.attempts>3
    THEN RAISE EXCEPTION 'invoice_once_attempt_exhausted'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._wf_invoice_once_requalify(uuid,jsonb,jsonb),public._wf_invoice_once_budget() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_invoice_once_requalify(uuid,jsonb,jsonb),public._wf_invoice_once_budget() TO service_role;
DROP TRIGGER IF EXISTS wf_invoice_once_budget ON public.wf_operations;
CREATE TRIGGER wf_invoice_once_budget BEFORE UPDATE ON public.wf_operations FOR EACH ROW EXECUTE FUNCTION public._wf_invoice_once_budget();
