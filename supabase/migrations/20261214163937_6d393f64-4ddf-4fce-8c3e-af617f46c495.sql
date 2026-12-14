CREATE TABLE public.wf_prior_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 connection_id uuid NOT NULL,
 resource text NOT NULL CHECK (resource IN ('invoices','payments')),
 external_id text NOT NULL,
 decision text NOT NULL CHECK (decision IN ('opening_balance','already_recognized','excluded')),
 amount numeric,
 reason text NOT NULL,
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (connection_id, resource, external_id)
);
GRANT ALL ON public.wf_prior_reviews TO service_role;
ALTER TABLE public.wf_prior_reviews ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.wf_prior_list(_org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
 PERFORM _sf_channel_owner(_org);
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
   'connection_id',r.connection_id,'resource',r.resource,'external_id',r.external_id,
   'number',coalesce(r.payload->>'invoice_number',r.payload->>'reference',r.external_id),
   'date',coalesce(r.payload->>'invoice_date',r.payload->>'date'),
   'customer',coalesce(r.payload->'contact'->>'name',r.payload->>'contact'),
   'total',coalesce(r.payload->>'amount',r.payload->>'total_amount',r.payload->>'total'),
   'status',r.payload->>'status',
   'decision',p.decision,'reason',p.reason,'decided_at',p.decided_at) ORDER BY r.external_id)
  FROM wf_reference r JOIN wf_connections c ON c.id=r.connection_id
  LEFT JOIN wf_prior_reviews p ON p.connection_id=r.connection_id AND p.resource=r.resource AND p.external_id=r.external_id
  WHERE c.org_id=_org AND r.resource IN ('invoices','payments') AND r.removed_at IS NULL),'[]');
END $f$;

CREATE OR REPLACE FUNCTION public.wf_prior_decide(_org uuid, _connection uuid, _resource text, _external text, _decision text, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_amt numeric;
BEGIN
 PERFORM _sf_channel_owner(_org);
 IF coalesce(btrim(_reason),'')='' THEN RAISE EXCEPTION 'السبب مطلوب'; END IF;
 IF _decision NOT IN ('opening_balance','already_recognized','excluded') THEN RAISE EXCEPTION 'قرار غير صالح'; END IF;
 SELECT nullif(coalesce(r.payload->>'amount',r.payload->>'total_amount',r.payload->>'total'),'')::numeric INTO v_amt
  FROM wf_reference r JOIN wf_connections c ON c.id=r.connection_id
  WHERE c.org_id=_org AND r.connection_id=_connection AND r.resource=_resource AND r.external_id=_external AND r.removed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'المستند غير موجود في مراجع وافق'; END IF;
 IF EXISTS (SELECT 1 FROM wf_prior_reviews WHERE connection_id=_connection AND resource=_resource AND external_id=_external) THEN
   RAISE EXCEPTION 'تم اتخاذ قرار لهذا المستند مسبقًا'; END IF;
 INSERT INTO wf_prior_reviews(org_id,connection_id,resource,external_id,decision,amount,reason,decided_by)
  VALUES (_org,_connection,_resource,_external,_decision,v_amt,btrim(_reason),auth.uid());
 INSERT INTO sf_channel_log(org_id,action,details,actor) VALUES (_org,'wf_prior_decide',jsonb_build_object('resource',_resource,'external_id',_external,'decision',_decision,'reason',_reason),auth.uid());
END $f$;
REVOKE ALL ON FUNCTION public.wf_prior_list(uuid), public.wf_prior_decide(uuid,uuid,text,text,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wf_prior_list(uuid), public.wf_prior_decide(uuid,uuid,text,text,text,text) TO authenticated, service_role;