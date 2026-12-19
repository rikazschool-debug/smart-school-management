DO $migration$
DECLARE definition text; before_text text := 'c:=_wf_doc_context(_actor,_org,_connection);'; after_text text := $reader$
 SELECT * INTO c FROM public.wf_connections WHERE id=_connection AND org_id=_org;
 IF _actor IS NULL OR c.id IS NULL OR c.id<>'b95a27b8-6adc-4f04-b752-1b8e1d7850f5' OR c.environment<>'demo' OR c.status<>'connected' OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU' OR NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=_org AND is_active) OR NOT public.section_enabled(_org,'wafeq') THEN RAISE EXCEPTION 'document_test_scope_required' USING errcode='42501'; END IF;
$reader$;
BEGIN
 definition:=pg_get_functiondef('public._wf_document_scopes(uuid,uuid,uuid,uuid)'::regprocedure);
 IF strpos(definition,before_text)=0 THEN RAISE EXCEPTION 'document_reader_patch_target_missing'; END IF;
 EXECUTE replace(definition,before_text,after_text);
END $migration$;
REVOKE ALL ON FUNCTION public._wf_document_scopes(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_document_scopes(uuid,uuid,uuid,uuid) TO service_role;