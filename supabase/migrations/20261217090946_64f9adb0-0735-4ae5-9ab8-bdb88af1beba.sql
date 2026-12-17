CREATE OR REPLACE FUNCTION public._wf_doc_context(_actor uuid,_org uuid,_connection uuid) RETURNS public.wf_connections LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; BEGIN
 SELECT * INTO c FROM wf_connections WHERE id=_connection AND org_id=_org;
 IF _actor IS NULL OR c.id IS NULL OR c.id<>'b95a27b8-6adc-4f04-b752-1b8e1d7850f5' OR c.environment<>'demo' OR c.status<>'connected' OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU' OR c.financial_posting_enabled IS TRUE OR NOT EXISTS(SELECT 1 FROM organizations WHERE id=_org AND is_active) OR NOT section_enabled(_org,'wafeq') THEN RAISE EXCEPTION 'document_test_scope_required' USING errcode='42501'; END IF;
 RETURN c;
END $$;
REVOKE ALL ON FUNCTION public._wf_doc_context(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_doc_context(uuid,uuid,uuid) TO service_role;