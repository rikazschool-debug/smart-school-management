CREATE OR REPLACE FUNCTION public._sf_outlet_account_class(_org uuid, _acc text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT r.payload->>'classification' FROM wf_reference r JOIN wf_connections c ON c.id=r.connection_id
 WHERE c.org_id=_org AND r.external_id=_acc AND r.resource IN ('accounts','payment_accounts') AND r.removed_at IS NULL LIMIT 1 $$;
REVOKE ALL ON FUNCTION public._sf_outlet_account_class(uuid,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sf_outlet_account_class(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public._sf_outlet_account_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE cl text; BEGIN
 IF NEW.wafeq_account_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.wafeq_account_id IS DISTINCT FROM OLD.wafeq_account_id) THEN
  cl := _sf_outlet_account_class(NEW.org_id, NEW.wafeq_account_id);
  IF cl IS DISTINCT FROM 'ASSET' THEN RAISE EXCEPTION 'حساب السداد للمنفذ يجب أن يكون حساب أصول (صندوق/بنك/وسيط تحصيل)، لا حساب إيرادات أو غيره' USING errcode='22023'; END IF;
 END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS sf_outlet_account_guard ON public.sf_outlets;
CREATE TRIGGER sf_outlet_account_guard BEFORE INSERT OR UPDATE ON public.sf_outlets FOR EACH ROW EXECUTE FUNCTION public._sf_outlet_account_guard();

CREATE OR REPLACE FUNCTION public.sf_post_gate(_collection uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c sf_collections; o sf_outlets; v_iss jsonb;
BEGIN
 SELECT * INTO c FROM sf_collections WHERE id=_collection;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'issues',jsonb_build_array('collection_missing')); END IF;
 IF c.outlet_id IS NULL THEN RETURN jsonb_build_object('ok',false,'issues',jsonb_build_array('outlet_missing')); END IF;
 SELECT x->'issues' INTO v_iss FROM jsonb_array_elements((SELECT _sf_outlet_readiness_core(c.org_id))->'outlets') x WHERE (x->>'id')::uuid=c.outlet_id;
 v_iss := coalesce(v_iss, jsonb_build_array('outlet_inactive'));
 SELECT * INTO o FROM sf_outlets WHERE id=c.outlet_id;
 IF o.wafeq_account_id IS NOT NULL AND _sf_outlet_account_class(o.org_id,o.wafeq_account_id) IS DISTINCT FROM 'ASSET' THEN v_iss := v_iss||'["payment_account_not_asset"]'; END IF;
 RETURN jsonb_build_object('ok', jsonb_array_length(v_iss)=0, 'issues', v_iss);
END $function$;