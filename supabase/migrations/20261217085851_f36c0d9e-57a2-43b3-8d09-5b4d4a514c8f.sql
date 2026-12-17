CREATE FUNCTION public.wf_document_scope_propose(_actor uuid,_org uuid,_connection uuid,_resource text,_external text,_school uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; r public.wf_reference; l public.wf_school_links; old public.wf_document_scopes; actor uuid:=_actor; contact text; BEGIN
 c:=_wf_doc_context(actor,_org,_connection);
 IF NOT _wf_owner(_org,actor) AND NOT (_perm_allows_user(_school,actor,'wafeq','branch_propose') AND _perm_allows_user(_school,actor,'student_finance','view')) THEN RAISE EXCEPTION 'document_proposal_denied' USING errcode='42501'; END IF;
 SELECT * INTO r FROM wf_reference WHERE connection_id=_connection AND resource=_resource AND external_id=_external AND removed_at IS NULL;
 SELECT sl.* INTO l FROM wf_school_links sl JOIN schools h ON h.id=sl.school_id WHERE sl.connection_id=_connection AND sl.school_id=_school AND sl.approved AND h.org_id=_org AND h.is_active;
 contact:=coalesce(r.payload->'contact'->>'id',r.payload->>'contact');
 IF r.id IS NULL OR l.id IS NULL OR contact IS NULL OR coalesce(length(trim(_reason)),0) NOT BETWEEN 3 AND 1000 OR _resource NOT IN ('invoices','payments','credit_notes','debit_notes') THEN RAISE EXCEPTION 'document_proposal_invalid'; END IF;
 IF NOT _wf_owner(_org,actor) AND NOT EXISTS(SELECT 1 FROM wf_customer_links cl JOIN students s ON s.id=cl.party_id WHERE cl.connection_id=_connection AND cl.org_id=_org AND cl.party_kind='student' AND cl.ended_at IS NULL AND cl.verified_at IS NOT NULL AND cl.wafeq_organization_id=c.wafeq_organization_id AND cl.wafeq_contact_id=contact AND s.school_id=_school) THEN RAISE EXCEPTION 'document_proposal_contact_denied' USING errcode='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_connection::text||_resource||_external,0));
 SELECT * INTO old FROM wf_document_scopes WHERE connection_id=_connection AND resource=_resource AND external_id=_external;
 IF old.state='approved' THEN RAISE EXCEPTION 'document_scope_already_approved'; END IF;
 INSERT INTO wf_document_scopes(connection_id,resource,external_id,org_id,revision,organization,contact_id,school_id,branch_id,state,proposed_by,reason)
 VALUES(_connection,_resource,_external,_org,c.revision,c.wafeq_organization_id,contact,_school,l.branch_id,'proposed',actor,trim(_reason))
 ON CONFLICT(connection_id,resource,external_id) DO UPDATE SET revision=excluded.revision,organization=excluded.organization,contact_id=excluded.contact_id,school_id=excluded.school_id,branch_id=excluded.branch_id,state='proposed',proposed_by=actor,decided_by=NULL,reason=excluded.reason,updated_at=now();
 PERFORM _wf_audit(_org,_connection,actor,'document.scope.proposed',to_jsonb(old),jsonb_build_object('resource',_resource,'external_id',_external,'school_id',_school,'branch_id',l.branch_id,'source','manual_display_scope'),trim(_reason));
END $$;
CREATE FUNCTION public.wf_document_scope_decide(_actor uuid,_org uuid,_connection uuid,_resource text,_external text,_approve boolean,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; old public.wf_document_scopes; r public.wf_reference; actor uuid:=_actor; BEGIN
 c:=_wf_doc_context(actor,_org,_connection);
 IF NOT _wf_owner(_org,actor) AND perm_scope(_org,actor,'wafeq','branch_approve') IS DISTINCT FROM 'org' THEN RAISE EXCEPTION 'document_approval_denied' USING errcode='42501'; END IF;
 SELECT * INTO old FROM wf_document_scopes WHERE connection_id=_connection AND resource=_resource AND external_id=_external FOR UPDATE;
 SELECT * INTO r FROM wf_reference WHERE connection_id=_connection AND resource=_resource AND external_id=_external AND removed_at IS NULL;
 IF old.state IS DISTINCT FROM 'proposed' OR coalesce(length(trim(_reason)),0) NOT BETWEEN 3 AND 1000 OR old.revision<>c.revision OR old.organization<>c.wafeq_organization_id OR old.contact_id IS DISTINCT FROM coalesce(r.payload->'contact'->>'id',r.payload->>'contact') OR NOT EXISTS(SELECT 1 FROM wf_school_links sl JOIN schools h ON h.id=sl.school_id WHERE sl.connection_id=_connection AND sl.school_id=old.school_id AND sl.branch_id=old.branch_id AND sl.approved AND h.org_id=_org AND h.is_active) THEN RAISE EXCEPTION 'document_review_stale'; END IF;
 UPDATE wf_document_scopes SET state=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,decided_by=actor,reason=trim(_reason),updated_at=now() WHERE connection_id=_connection AND resource=_resource AND external_id=_external;
 PERFORM _wf_audit(_org,_connection,actor,CASE WHEN _approve THEN 'document.scope.approved' ELSE 'document.scope.rejected' END,to_jsonb(old),jsonb_build_object('resource',_resource,'external_id',_external,'school_id',old.school_id,'branch_id',old.branch_id,'source','manual_display_scope'),trim(_reason));
END $$;
REVOKE ALL ON FUNCTION public.wf_document_scope_propose(uuid,uuid,text,text,uuid,text),public.wf_document_scope_decide(uuid,uuid,text,text,boolean,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wf_document_scope_propose(uuid,uuid,uuid,text,text,uuid,text),public.wf_document_scope_decide(uuid,uuid,uuid,text,text,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wf_document_scope_propose(uuid,uuid,uuid,text,text,uuid,text),public.wf_document_scope_decide(uuid,uuid,uuid,text,text,boolean,text) TO service_role;
ALTER POLICY wf_document_scopes_read ON public.wf_document_scopes USING(public._wf_owner(org_id,(SELECT auth.uid())));