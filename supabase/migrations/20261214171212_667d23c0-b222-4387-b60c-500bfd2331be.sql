CREATE OR REPLACE FUNCTION public.sf_match_settings_get(_org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN PERFORM _sf_channel_owner(_org);
 RETURN coalesce((SELECT jsonb_build_object('window',window_days,'tolerance',tolerance) FROM sf_match_settings WHERE org_id=_org), jsonb_build_object('window',3,'tolerance',0)); END $f$;
REVOKE ALL ON FUNCTION public.sf_match_settings_get(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sf_match_settings_get(uuid) TO authenticated, service_role;