-- No backfill, financial send, source repricing or change to terminal operations.
CREATE OR REPLACE FUNCTION public._wf_payment_receipt_sync() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c sf_collections; src jsonb; v_org uuid;
BEGIN
 IF NEW.operation <> 'payment.create' OR NEW.source_type <> 'sf_collections'
    OR NEW.state <> 'succeeded' OR NEW.wafeq_id IS NULL THEN RETURN NEW; END IF;
 IF OLD.state = 'succeeded' THEN
  IF NEW.wafeq_id IS DISTINCT FROM OLD.wafeq_id THEN RAISE EXCEPTION 'payment_identity_immutable'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state <> 'processing' OR OLD.lease_owner IS NULL
    OR NEW.fence IS DISTINCT FROM OLD.fence OR NEW.lease_owner IS NOT NULL
    OR NEW.lease_until IS NOT NULL THEN RAISE EXCEPTION 'verified_payment_finish_required'; END IF;
 SELECT org_id INTO v_org FROM wf_connections WHERE id=NEW.connection_id;
 SELECT * INTO c FROM sf_collections WHERE id::text=NEW.source_id AND org_id=v_org FOR UPDATE;
 IF c.id IS NULL OR c.school_id IS DISTINCT FROM NEW.school_id OR c.status='reversed'
    OR c.amount IS DISTINCT FROM (NEW.request_payload->>'amount')::numeric
    OR c.paid_at::text IS DISTINCT FROM NEW.request_payload->>'date'
    OR NEW.request_payload->>'external_id' IS DISTINCT FROM 'rikaz:sf_collections:'||c.id
    THEN RAISE EXCEPTION 'payment_source_mismatch'; END IF;
 IF c.wafeq_id IS NOT NULL AND c.wafeq_id IS DISTINCT FROM NEW.wafeq_id THEN RAISE EXCEPTION 'payment_identity_conflict'; END IF;
 src:=_wf_source(v_org,'sf_collections',c.id);
 IF c.method IN ('bank','transfer','bank_transfer') AND (src->>'transfer_approved')::boolean IS DISTINCT FROM true
    THEN RAISE EXCEPTION 'accountant_approval_required'; END IF;
 IF (src->>'bank_linked')::boolean IS TRUE AND (src->>'bank_approved')::boolean IS DISTINCT FROM true
    THEN RAISE EXCEPTION 'bank_matching_approval_required'; END IF;
 UPDATE sf_collections SET wafeq_id=NEW.wafeq_id,accounting_confirmed=true,updated_at=now() WHERE id=c.id;
 PERFORM _wf_audit(v_org,NEW.connection_id,OLD.lease_owner::uuid,'payment.receipt.saved',null,
   jsonb_build_object('operation_id',NEW.id,'collection_id',c.id,'document_id',NEW.wafeq_id,'amount',c.amount),null);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._wf_payment_receipt_sync() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_payment_receipt_sync() TO service_role;
DROP TRIGGER IF EXISTS wf_payment_receipt_sync ON public.wf_operations;
CREATE TRIGGER wf_payment_receipt_sync AFTER UPDATE ON public.wf_operations
FOR EACH ROW EXECUTE FUNCTION public._wf_payment_receipt_sync();