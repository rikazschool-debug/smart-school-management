CREATE OR REPLACE FUNCTION public.sf_outlet_readiness(_org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb;
BEGIN
 PERFORM _sf_channel_owner(_org);
 WITH acc AS (
   SELECT r.external_id, coalesce((r.payload->>'is_payment_enabled')::boolean,false) pay
   FROM wf_reference r JOIN wf_connections c ON c.id=r.connection_id
   WHERE c.org_id=_org AND c.status='connected' AND r.resource='accounts' AND r.removed_at IS NULL),
 chk AS (
   SELECT o.id, o.name, o.kind, array_remove(ARRAY[
     CASE WHEN o.wafeq_account_id IS NULL THEN 'payment_account_missing'
          WHEN NOT EXISTS (SELECT 1 FROM acc WHERE external_id=o.wafeq_account_id) THEN 'payment_account_invalid'
          WHEN NOT EXISTS (SELECT 1 FROM acc WHERE external_id=o.wafeq_account_id AND pay) THEN 'payment_account_not_payable' END,
     CASE WHEN o.kind='pos' AND (coalesce(o.fee_pct,0)>0 OR coalesce(o.fee_fixed,0)>0) AND (o.fee_wafeq_account IS NULL OR NOT EXISTS (SELECT 1 FROM acc WHERE external_id=o.fee_wafeq_account)) THEN 'commission_account_missing' END,
     CASE WHEN o.kind='pos' AND coalesce(o.fee_vat_pct,0)>0 AND (o.fee_vat_wafeq_account IS NULL OR NOT EXISTS (SELECT 1 FROM acc WHERE external_id=o.fee_vat_wafeq_account)) THEN 'commission_vat_account_missing' END,
     CASE WHEN o.kind='pos' AND o.bank_account_id IS NULL THEN 'settlement_bank_missing' END,
     CASE WHEN o.kind='cash' AND (o.shortage_wafeq_account IS NULL OR NOT EXISTS (SELECT 1 FROM acc WHERE external_id=o.shortage_wafeq_account)) THEN 'shortage_account_missing' END,
     CASE WHEN o.kind='cash' AND (o.surplus_wafeq_account IS NULL OR NOT EXISTS (SELECT 1 FROM acc WHERE external_id=o.surplus_wafeq_account)) THEN 'surplus_account_missing' END
   ]::text[], NULL) issues
   FROM sf_outlets o WHERE o.org_id=_org AND o.active)
 SELECT jsonb_build_object('ready', coalesce(bool_and(cardinality(issues)=0),true),
   'outlets', coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'kind',kind,'issues',to_jsonb(issues)) ORDER BY name),'[]'))
 INTO r FROM chk;
 RETURN r;
END $f$;
REVOKE ALL ON FUNCTION public.sf_outlet_readiness(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_outlet_readiness(uuid) TO authenticated, service_role;