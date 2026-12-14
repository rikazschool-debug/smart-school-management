CREATE OR REPLACE FUNCTION public.sf_post_test_info(_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF NOT is_org_owner(_org) THEN RAISE EXCEPTION 'لمدير النظام فقط' USING errcode='42501'; END IF;
 RETURN jsonb_build_object(
  'connections', coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name) FROM wf_connections WHERE org_id=_org),'[]'),
  'runs', coalesce((SELECT jsonb_agg(jsonb_build_object('at',created_at,'data',data) ORDER BY created_at DESC) FROM (SELECT * FROM sf_channel_log WHERE org_id=_org AND action='post_test_run' ORDER BY created_at DESC LIMIT 10) l),'[]'),
  'staged', (SELECT count(*) FROM wf_operations w JOIN wf_connections c ON c.id=w.connection_id WHERE c.org_id=_org AND w.source_type='sf_collections'));
END $$;
REVOKE ALL ON FUNCTION public.sf_post_test_info(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_post_test_info(uuid) TO authenticated;