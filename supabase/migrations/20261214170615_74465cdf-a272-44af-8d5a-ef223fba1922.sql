CREATE OR REPLACE FUNCTION public.wf_scope_status(_org uuid, _conn uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE c wf_connections;
BEGIN
 PERFORM _wf_guard(_org, auth.uid(), 'view'); PERFORM _wf_conn_of(_org,_conn);
 SELECT * INTO c FROM wf_connections WHERE id=_conn;
 RETURN jsonb_build_object('name',c.name,'status',c.status,'auth_method',c.auth_method,'organization',c.wafeq_organization_name,
   'scopes',to_jsonb(coalesce(c.scopes,'{}')),'last_test_at',c.last_test_at,'last_test_ok',c.last_test_ok,
   'token_expires_at',c.token_expires_at,'posting_enabled',c.financial_posting_enabled);
END $f$;
REVOKE ALL ON FUNCTION public.wf_scope_status(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wf_scope_status(uuid,uuid) TO authenticated, service_role;