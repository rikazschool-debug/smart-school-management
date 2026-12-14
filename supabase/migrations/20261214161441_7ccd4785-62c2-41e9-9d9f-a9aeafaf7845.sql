CREATE OR REPLACE FUNCTION public.sf_channels_setup(_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 PERFORM _sf_channel_owner(_org);
 RETURN jsonb_build_object(
  'enforced', coalesce((SELECT enforced FROM sf_channel_settings WHERE org_id=_org), false),
  'methods', coalesce((SELECT jsonb_agg(to_jsonb(m) || jsonb_build_object('used',(SELECT count(*) FROM sf_collections c WHERE c.method_id=m.id)) ORDER BY m.name) FROM sf_pay_methods m WHERE m.org_id=_org),'[]'),
  'outlets', coalesce((SELECT jsonb_agg(to_jsonb(o) || jsonb_build_object(
     'methods',(SELECT coalesce(jsonb_agg(method_id),'[]') FROM sf_outlet_methods WHERE outlet_id=o.id),
     'users',(SELECT coalesce(jsonb_agg(user_id),'[]') FROM sf_outlet_users WHERE outlet_id=o.id),
     'used',(SELECT count(*) FROM sf_collections c WHERE c.outlet_id=o.id)) ORDER BY o.name) FROM sf_outlets o WHERE o.org_id=_org),'[]'),
  'schools', coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'is_active',is_active) ORDER BY name) FROM schools WHERE org_id=_org),'[]'),
  'staff', coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',m.user_id,'name',coalesce(p.full_name,p.email,'—'))) FROM memberships m LEFT JOIN profiles p ON p.id=m.user_id WHERE m.org_id=_org AND m.is_active AND m.role::text NOT IN ('student','guardian')),'[]'),
  -- Payment-enabled Wafeq accounts from synced references (never typed account numbers).
  'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.external_id,'name',coalesce(nullif(r.payload->>'name_ar',''),r.payload->>'name_en',r.external_id),'code',r.payload->>'account_code','connection',c.name) ORDER BY r.payload->>'account_code')
     FROM wf_reference r JOIN wf_connections c ON c.id=r.connection_id WHERE c.org_id=_org AND c.status='connected' AND r.resource='accounts' AND r.removed_at IS NULL AND coalesce((r.payload->>'is_payment_enabled')::boolean,false)),'[]'));
END $$;

CREATE OR REPLACE FUNCTION public.sf_channels_set_enforced(_org uuid, _on boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM _sf_channel_owner(_org);
 INSERT INTO sf_channel_settings(org_id,enforced,updated_by) VALUES(_org,_on,auth.uid()) ON CONFLICT(org_id) DO UPDATE SET enforced=excluded.enforced, updated_at=now(), updated_by=auth.uid();
 INSERT INTO sf_events(org_id,action,after_data,actor) VALUES(_org,'channels_enforced',jsonb_build_object('enforced',_on),auth.uid());
END $$;

CREATE INDEX IF NOT EXISTS sf_collections_collect_school_idx ON public.sf_collections(collect_school_id);