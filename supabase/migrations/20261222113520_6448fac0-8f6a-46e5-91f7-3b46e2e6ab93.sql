ALTER FUNCTION public.cpay_workspace(uuid) RENAME TO _cpay_workspace_read;
REVOKE ALL ON FUNCTION public._cpay_workspace_read(uuid) FROM public,anon,authenticated;

CREATE FUNCTION public._cpay_workspace(_actor uuid,_org uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public AS $$
DECLARE result jsonb;
  old_sub text:=current_setting('request.jwt.claim.sub',true);
  old_claims text:=current_setting('request.jwt.claims',true);
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'غير مصرح' USING errcode='42501'; END IF;
  PERFORM set_config('request.jwt.claim.sub',_actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
  result:=_cpay_workspace_read(_org);
  PERFORM set_config('request.jwt.claims',coalesce(old_claims,''),true);
  PERFORM set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public._cpay_workspace(uuid,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._cpay_workspace(uuid,uuid),public._cpay_workspace_read(uuid) TO service_role;
COMMENT ON FUNCTION public._cpay_workspace(uuid,uuid) IS 'Service-only owner-checked C-Pay test workspace; safe projections with no credential ciphertext or payment-card fields.';