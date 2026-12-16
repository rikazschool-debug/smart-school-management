-- Extend the existing registry without copying or relinking any economic record.
ALTER TABLE public.sf_pay_methods ADD COLUMN config jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(config)='object');
CREATE TABLE public.sf_method_access (
 outlet_id uuid NOT NULL, method_id uuid NOT NULL, user_ids uuid[] NOT NULL DEFAULT '{}',
 updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
 PRIMARY KEY(outlet_id,method_id),
 FOREIGN KEY(outlet_id,method_id) REFERENCES public.sf_outlet_methods(outlet_id,method_id) ON DELETE CASCADE);
GRANT ALL ON public.sf_method_access TO service_role;
ALTER TABLE public.sf_method_access ENABLE ROW LEVEL SECURITY;
CREATE INDEX sf_method_access_method_idx ON public.sf_method_access(method_id);

CREATE FUNCTION public._sf_method_config(_config jsonb,_base text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE cat text:=_config->>'category'; typ text:=_config->>'type'; expected text;
BEGIN
 IF jsonb_typeof(_config)<>'object' OR _config='{}' THEN RAISE EXCEPTION 'payment_category_required'; END IF;
 expected:=CASE
 WHEN cat='traditional' AND typ='cash' THEN 'cash'
 WHEN cat='traditional' AND typ IN ('paper_cheque','electronic_cheque','cod') THEN 'other'
 WHEN cat='cards' AND typ='debit' AND _config->>'network'='mada' THEN 'mada'
 WHEN cat='cards' AND typ IN ('debit','credit') THEN 'credit_card'
 WHEN cat='wallets' AND typ IN ('apple_pay','google_pay','stc_pay','paypal') THEN 'electronic'
 WHEN cat='transfers' AND typ IN ('local','international','swift') THEN 'bank'
 WHEN cat='deferred' AND typ IN ('tamara','tabby','pay_later') THEN 'other'
 WHEN cat='gateways' AND typ IN ('payfort','hyperpay','tap','custom','pos') THEN 'electronic' END;
 IF expected IS NULL OR expected IS DISTINCT FROM _base THEN RAISE EXCEPTION 'payment_category_type_mismatch'; END IF;
 IF cat='cards' AND coalesce(_config->>'network','') NOT IN ('visa','mastercard','amex','mada','mada_pay','other') THEN RAISE EXCEPTION 'card_network_required'; END IF;
 IF cat IN ('wallets','gateways','deferred') AND length(btrim(coalesce(_config->>'provider','')))=0 THEN RAISE EXCEPTION 'payment_provider_required'; END IF;
 IF cat='deferred' AND length(btrim(coalesce(_config->>'due_terms','')))=0 THEN RAISE EXCEPTION 'payment_due_terms_required'; END IF;
 IF _config ? 'settlement_days' AND (jsonb_typeof(_config->'settlement_days')<>'number' OR (_config->>'settlement_days')::numeric NOT BETWEEN 0 AND 365 OR (_config->>'settlement_days')::numeric<>trunc((_config->>'settlement_days')::numeric)) THEN RAISE EXCEPTION 'invalid_settlement_days'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(_config) k WHERE k NOT IN ('category','type','network','provider','settlement_days','due_terms')) THEN RAISE EXCEPTION 'unsupported_payment_config'; END IF;
 RETURN _config;
END $$;

ALTER FUNCTION public.sf_method_save(uuid,jsonb) RENAME TO _sf_method_save_original;
CREATE FUNCTION public.sf_method_save(_org uuid,_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v uuid; cfg jsonb; old sf_pay_methods; base text;
BEGIN
 PERFORM _sf_channel_owner(_org);
 IF nullif(_p->>'id','') IS NOT NULL THEN SELECT * INTO old FROM sf_pay_methods WHERE id=(_p->>'id')::uuid AND org_id=_org FOR UPDATE; END IF;
 base:=coalesce(_p->>'base_method',old.base_method);
 IF _p ? 'config' THEN
  cfg:=_sf_method_config(_p->'config',base);
  IF old.id IS NOT NULL AND EXISTS(SELECT 1 FROM sf_collections WHERE method_id=old.id) AND old.config<>'{}' AND (old.config->>'category',old.config->>'type',old.config->>'network',old.config->>'provider') IS DISTINCT FROM (cfg->>'category',cfg->>'type',cfg->>'network',cfg->>'provider') THEN RAISE EXCEPTION 'used_payment_identity_locked'; END IF;
 END IF;
 v:=_sf_method_save_original(_org,_p);
 IF cfg IS NOT NULL THEN UPDATE sf_pay_methods SET config=cfg,updated_at=now() WHERE id=v; END IF;
 RETURN v;
END $$;

CREATE FUNCTION public.sf_method_access_save(_org uuid,_outlet uuid,_method uuid,_users uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s uuid; u uuid; before_users uuid[];
BEGIN
 PERFORM _sf_channel_owner(_org);
 SELECT o.school_id INTO s FROM sf_outlets o JOIN sf_outlet_methods om ON om.outlet_id=o.id WHERE o.id=_outlet AND o.org_id=_org AND om.method_id=_method FOR UPDATE OF o;
 IF s IS NULL THEN RAISE EXCEPTION 'channel_scope_required' USING errcode='42501'; END IF;
 FOREACH u IN ARRAY coalesce(_users,'{}') LOOP
  IF NOT EXISTS(SELECT 1 FROM memberships WHERE user_id=u AND org_id=_org AND is_active AND role NOT IN ('student','guardian') AND (school_id=s OR school_id IS NULL)) THEN RAISE EXCEPTION 'channel_staff_branch_required' USING errcode='42501'; END IF;
  INSERT INTO sf_outlet_users(outlet_id,user_id) VALUES(_outlet,u) ON CONFLICT DO NOTHING;
 END LOOP;
 SELECT user_ids INTO before_users FROM sf_method_access WHERE outlet_id=_outlet AND method_id=_method;
 INSERT INTO sf_method_access(outlet_id,method_id,user_ids,updated_by) VALUES(_outlet,_method,coalesce(_users,'{}'),auth.uid()) ON CONFLICT(outlet_id,method_id) DO UPDATE SET user_ids=excluded.user_ids,updated_at=now(),updated_by=excluded.updated_by;
 INSERT INTO sf_events(org_id,action,subject_id,actor,old,new) VALUES(_org,'method_access',_outlet,auth.uid(),jsonb_build_object('method',_method,'users',before_users),jsonb_build_object('method',_method,'users',_users));
END $$;

ALTER FUNCTION public.sf_channels_setup(uuid) RENAME TO _sf_channels_setup_original;
CREATE FUNCTION public.sf_channels_setup(_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb;
BEGIN
 r:=_sf_channels_setup_original(_org);
 RETURN r||jsonb_build_object('method_access',coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM sf_method_access a JOIN sf_outlets o ON o.id=a.outlet_id WHERE o.org_id=_org),'[]'),
 'staff',coalesce((SELECT jsonb_agg(x) FROM (SELECT jsonb_build_object('id',m.user_id,'name',coalesce(p.full_name,p.email,'—'),'school_ids',jsonb_agg(DISTINCT m.school_id)) x FROM memberships m LEFT JOIN profiles p ON p.id=m.user_id WHERE m.org_id=_org AND m.is_active AND m.role NOT IN ('student','guardian') GROUP BY m.user_id,p.full_name,p.email) q),'[]'));
END $$;

-- Keep unchanged joins and their method-specific grants when editing an outlet.
DO $preserve$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public.sf_outlet_save(uuid,jsonb)'::regprocedure);
 IF position('DELETE FROM sf_outlet_methods WHERE outlet_id=v;' IN d)=0 THEN RAISE EXCEPTION 'outlet_method_definition_changed'; END IF;
 d:=replace(d,'DELETE FROM sf_outlet_methods WHERE outlet_id=v;','DELETE FROM sf_outlet_methods WHERE outlet_id=v AND NOT method_id=ANY(array(SELECT jsonb_array_elements_text(_p->''methods'')::uuid));');
 d:=replace(d,'INSERT INTO sf_outlet_methods VALUES(v,m);','INSERT INTO sf_outlet_methods(outlet_id,method_id) VALUES(v,m) ON CONFLICT DO NOTHING;');
 EXECUTE d;
END $preserve$;

CREATE OR REPLACE FUNCTION public.sf_my_channels(_school uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE org uuid;
BEGIN
 PERFORM _sf_guard(_school,'collect'); SELECT org_id INTO org FROM schools WHERE id=_school;
 RETURN jsonb_build_object('enforced',coalesce((SELECT enforced FROM sf_channel_settings WHERE org_id=org),false),'configured',EXISTS(SELECT 1 FROM sf_pay_methods WHERE org_id=org),
 'outlets',coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'kind',o.kind,'school_id',o.school_id,'methods',
  (SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'base_method',m.base_method,'config',m.config) ORDER BY m.name),'[]') FROM sf_outlet_methods om JOIN sf_pay_methods m ON m.id=om.method_id LEFT JOIN sf_method_access a ON a.outlet_id=om.outlet_id AND a.method_id=om.method_id
   WHERE om.outlet_id=o.id AND m.active AND (cardinality(m.school_ids)=0 OR o.school_id=ANY(m.school_ids)) AND (is_org_owner(org) OR a.outlet_id IS NULL OR auth.uid()=ANY(a.user_ids)))) ORDER BY o.name)
 FROM sf_outlets o WHERE o.org_id=org AND o.school_id=_school AND o.active AND (o.starts IS NULL OR o.starts<=_sf_today()) AND (is_org_owner(org) OR EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=o.id AND user_id=auth.uid()))),'[]'));
END $$;

CREATE FUNCTION public._sf_collection_method_policy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m sf_pay_methods; a sf_method_access; s uuid; cfg jsonb;
BEGIN
 IF new.method_id IS NULL THEN RETURN new; END IF; -- Legacy rows and verified gateway paths remain unchanged.
 SELECT * INTO m FROM sf_pay_methods WHERE id=new.method_id AND org_id=new.org_id;
 SELECT school_id INTO s FROM sf_outlets WHERE id=new.outlet_id AND org_id=new.org_id;
 PERFORM _sf_guard(s,'collect');
 SELECT * INTO a FROM sf_method_access WHERE outlet_id=new.outlet_id AND method_id=new.method_id;
 IF a.outlet_id IS NOT NULL AND NOT is_org_owner(new.org_id) AND NOT auth.uid()=ANY(a.user_ids) THEN RAISE EXCEPTION 'collection_method_not_authorized' USING errcode='42501'; END IF;
 cfg:=m.config;
 IF cfg<>'{}' THEN
  PERFORM _sf_method_config(cfg,new.method);
  IF (cfg->>'category'='deferred' OR cfg->>'type' IN ('paper_cheque','electronic_cheque','cod')) AND (new.payload->>'collection_confirmed' IS DISTINCT FROM 'true' OR length(btrim(coalesce(new.payload->>'ref','')))=0) THEN RAISE EXCEPTION 'actual_collection_confirmation_required'; END IF;
 END IF;
 new.payload:=new.payload||jsonb_build_object('method_snapshot',jsonb_build_object('id',m.id,'name',m.name,'base_method',m.base_method,'config',cfg));
 RETURN new;
END $$;
CREATE TRIGGER sf_collection_method_policy BEFORE INSERT ON public.sf_collections FOR EACH ROW EXECUTE FUNCTION public._sf_collection_method_policy();
REVOKE ALL ON FUNCTION public._sf_method_config(jsonb,text),public._sf_method_save_original(uuid,jsonb),public._sf_channels_setup_original(uuid),public._sf_collection_method_policy() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_method_config(jsonb,text),public._sf_method_save_original(uuid,jsonb),public._sf_channels_setup_original(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.sf_method_save(uuid,jsonb),public.sf_channels_setup(uuid),public.sf_method_access_save(uuid,uuid,uuid,uuid[]),public.sf_my_channels(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sf_method_save(uuid,jsonb),public.sf_channels_setup(uuid),public.sf_method_access_save(uuid,uuid,uuid,uuid[]),public.sf_my_channels(uuid) TO authenticated,service_role;
