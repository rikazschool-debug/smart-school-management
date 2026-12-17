-- Isolated external-document display scope. No economic records or provider payloads are changed.
CREATE TABLE public.wf_document_scopes (
 connection_id uuid NOT NULL REFERENCES public.wf_connections(id), resource text NOT NULL CHECK(resource IN ('invoices','payments','credit_notes','debit_notes')), external_id text NOT NULL,
 org_id uuid NOT NULL REFERENCES public.organizations(id), revision integer NOT NULL, organization text NOT NULL, contact_id text NOT NULL,
 school_id uuid NOT NULL REFERENCES public.schools(id), branch_id text NOT NULL, state text NOT NULL CHECK(state IN ('proposed','approved','rejected')),
 proposed_by uuid NOT NULL, decided_by uuid, reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 1000), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(connection_id,resource,external_id)
);
GRANT SELECT ON public.wf_document_scopes TO authenticated;
GRANT ALL ON public.wf_document_scopes TO service_role;
ALTER TABLE public.wf_document_scopes ENABLE ROW LEVEL SECURITY;
CREATE POLICY wf_document_scopes_read ON public.wf_document_scopes FOR SELECT TO authenticated USING(public._wf_owner(org_id,auth.uid()));
CREATE INDEX wf_document_scopes_org_idx ON public.wf_document_scopes(org_id);
CREATE INDEX wf_document_scopes_school_idx ON public.wf_document_scopes(school_id);

CREATE FUNCTION public._wf_doc_context(_actor uuid,_org uuid,_connection uuid) RETURNS public.wf_connections LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; BEGIN
 SELECT * INTO c FROM wf_connections WHERE id=_connection AND org_id=_org;
 IF _actor IS NULL OR c.id IS NULL OR c.id<>'b95a27b8-6adc-4f04-b752-1b8e1d7850f5' OR c.environment<>'demo' OR c.status<>'connected' OR c.wafeq_organization_id IS DISTINCT FROM 'org_jCBmR86vFM3esU' OR c.financial_posting_enabled IS TRUE OR NOT EXISTS(SELECT 1 FROM organizations WHERE id=_org AND is_active) OR NOT section_enabled(_org,'wafeq') THEN RAISE EXCEPTION 'document_test_scope_required' USING errcode='42501'; END IF;
 RETURN c;
END $$;

CREATE FUNCTION public.wf_document_scope_propose(_org uuid,_connection uuid,_resource text,_external text,_school uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; r public.wf_reference; l public.wf_school_links; old public.wf_document_scopes; actor uuid:=auth.uid(); contact text; BEGIN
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

CREATE FUNCTION public.wf_document_scope_decide(_org uuid,_connection uuid,_resource text,_external text,_approve boolean,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; old public.wf_document_scopes; r public.wf_reference; actor uuid:=auth.uid(); BEGIN
 c:=_wf_doc_context(actor,_org,_connection);
 IF NOT _wf_owner(_org,actor) AND perm_scope(_org,actor,'wafeq','branch_approve') IS DISTINCT FROM 'org' THEN RAISE EXCEPTION 'document_approval_denied' USING errcode='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_connection::text||_resource||_external,0));
 SELECT * INTO old FROM wf_document_scopes WHERE connection_id=_connection AND resource=_resource AND external_id=_external FOR UPDATE;
 SELECT * INTO r FROM wf_reference WHERE connection_id=_connection AND resource=_resource AND external_id=_external AND removed_at IS NULL;
 IF old.state IS DISTINCT FROM 'proposed' OR coalesce(length(trim(_reason)),0) NOT BETWEEN 3 AND 1000 OR old.revision<>c.revision OR old.organization<>c.wafeq_organization_id OR old.contact_id IS DISTINCT FROM coalesce(r.payload->'contact'->>'id',r.payload->>'contact') OR NOT EXISTS(SELECT 1 FROM wf_school_links sl JOIN schools h ON h.id=sl.school_id WHERE sl.connection_id=_connection AND sl.school_id=old.school_id AND sl.branch_id=old.branch_id AND sl.approved AND h.org_id=_org AND h.is_active) THEN RAISE EXCEPTION 'document_review_stale'; END IF;
 UPDATE wf_document_scopes SET state=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,decided_by=actor,reason=trim(_reason),updated_at=now() WHERE connection_id=_connection AND resource=_resource AND external_id=_external;
 PERFORM _wf_audit(_org,_connection,actor,CASE WHEN _approve THEN 'document.scope.approved' ELSE 'document.scope.rejected' END,to_jsonb(old),jsonb_build_object('resource',_resource,'external_id',_external,'school_id',old.school_id,'branch_id',old.branch_id,'source','manual_display_scope'),trim(_reason));
END $$;

-- Service projection is fenced by actor/student, current identity and the independently approved school link.
CREATE FUNCTION public._wf_document_scopes(_actor uuid,_org uuid,_connection uuid,_student uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.wf_connections; caps jsonb; result jsonb; BEGIN
 c:=_wf_doc_context(_actor,_org,_connection);
 IF _student IS NOT NULL THEN caps:=_wf_p2_authorize(_actor,_org,_connection,_student,'read'); ELSE PERFORM _wf_connection_authorize(_actor,_org,_connection,'view'); END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') INTO result FROM wf_document_scopes d JOIN wf_reference r ON r.connection_id=d.connection_id AND r.resource=d.resource AND r.external_id=d.external_id AND r.removed_at IS NULL
 JOIN wf_school_links sl ON sl.connection_id=d.connection_id AND sl.school_id=d.school_id AND sl.branch_id=d.branch_id AND sl.approved JOIN schools h ON h.id=d.school_id AND h.org_id=_org AND h.is_active
 WHERE d.connection_id=_connection AND d.org_id=_org AND d.revision=c.revision AND d.organization=c.wafeq_organization_id AND d.contact_id=coalesce(r.payload->'contact'->>'id',r.payload->>'contact')
 AND (_wf_owner(_org,_actor) OR perm_scope(_org,_actor,'wafeq','branch_approve')='org' OR d.proposed_by=_actor AND d.state='proposed' AND _perm_allows_user(d.school_id,_actor,'wafeq','branch_propose') OR d.state='approved' AND (_perm_allows_user(d.school_id,_actor,'student_finance','view') OR _student IS NOT NULL AND coalesce((caps->>'family')::boolean,false)))
 AND (_student IS NULL OR EXISTS(SELECT 1 FROM wf_customer_links cl WHERE cl.connection_id=_connection AND cl.org_id=_org AND cl.party_kind='student' AND cl.party_id=_student AND cl.wafeq_contact_id=d.contact_id AND cl.wafeq_organization_id=c.wafeq_organization_id AND cl.verified_at IS NOT NULL AND cl.ended_at IS NULL));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public._wf_doc_context(uuid,uuid,uuid),public._wf_document_scopes(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_doc_context(uuid,uuid,uuid),public._wf_document_scopes(uuid,uuid,uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.wf_document_scope_propose(uuid,uuid,text,text,uuid,text),public.wf_document_scope_decide(uuid,uuid,text,text,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.wf_document_scope_propose(uuid,uuid,text,text,uuid,text),public.wf_document_scope_decide(uuid,uuid,text,text,boolean,text) TO authenticated,service_role;

ALTER FUNCTION public.perm_catalog() RENAME TO _wf_perm_catalog_before_document_review;
CREATE FUNCTION public.perm_catalog() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_set(c,'{sections}',(SELECT jsonb_agg(CASE WHEN s->>'key'='wafeq' THEN s||jsonb_build_object('actions',(s->'actions')||'["branch_propose","branch_approve"]'::jsonb,'labels',coalesce(s->'labels','{}')||jsonb_build_object('branch_propose','اقتراح نطاق عرض مستند وافق','branch_approve','اعتماد نطاق عرض مستند وافق')) ELSE s END) FROM jsonb_array_elements(c->'sections') s)) FROM (SELECT _wf_perm_catalog_before_document_review() c) x
$$;
REVOKE ALL ON FUNCTION public._wf_perm_catalog_before_document_review() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_perm_catalog_before_document_review() TO service_role;
REVOKE ALL ON FUNCTION public.perm_catalog() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.perm_catalog() TO authenticated,service_role;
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
 PERFORM pg_advisory_xact_lock(hashtextextended(_connection::text||_resource||_external,0));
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
