CREATE OR REPLACE FUNCTION public.wf_document_scope_decide(_actor uuid,_org uuid,_connection uuid,_resource text,_external text,_approve boolean,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; old public.wf_document_scopes; r public.wf_reference; actor uuid:=_actor; BEGIN
 c:=_wf_doc_context(actor,_org,_connection);
 IF NOT _wf_owner(_org,actor) AND perm_scope(_org,actor,'wafeq','branch_approve') IS DISTINCT FROM 'org' THEN RAISE EXCEPTION 'document_approval_denied' USING errcode='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_connection::text||_resource||_external,0));
 SELECT * INTO old FROM wf_document_scopes WHERE connection_id=_connection AND resource=_resource AND external_id=_external FOR UPDATE;
 SELECT * INTO r FROM wf_reference WHERE connection_id=_connection AND resource=_resource AND external_id=_external AND removed_at IS NULL;
 IF old.state IS DISTINCT FROM 'proposed' OR coalesce(length(trim(_reason)),0) NOT BETWEEN 3 AND 1000 OR old.revision<>c.revision OR old.organization<>c.wafeq_organization_id OR old.contact_id IS DISTINCT FROM coalesce(r.payload->'contact'->>'id',r.payload->>'contact') OR NOT EXISTS(SELECT 1 FROM wf_school_links sl JOIN schools h ON h.id=sl.school_id WHERE sl.connection_id=_connection AND sl.school_id=old.school_id AND sl.branch_id=old.branch_id AND sl.approved AND h.org_id=_org AND h.is_active) THEN RAISE EXCEPTION 'document_review_stale'; END IF;
 UPDATE wf_document_scopes SET state=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,decided_by=actor,reason=trim(_reason),updated_at=now() WHERE connection_id=_connection AND resource=_resource AND external_id=_external;
 PERFORM _wf_audit(_org,_connection,actor,CASE WHEN _approve THEN 'document.scope.approved' ELSE 'document.scope.rejected' END,to_jsonb(old),jsonb_build_object('resource',_resource,'external_id',_external,'school_id',old.school_id,'branch_id',old.branch_id,'source','manual_display_scope'),trim(_reason));
END $$;
REVOKE ALL ON FUNCTION public.wf_document_scope_decide(uuid,uuid,uuid,text,text,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wf_document_scope_decide(uuid,uuid,uuid,text,text,boolean,text) TO service_role;