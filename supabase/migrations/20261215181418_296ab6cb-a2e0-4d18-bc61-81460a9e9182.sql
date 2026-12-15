CREATE TABLE public.wf_phase2_supplier_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid NOT NULL REFERENCES public.organizations(id),connection_id uuid NOT NULL REFERENCES public.wf_connections(id),supplier_id uuid NOT NULL REFERENCES public.pc_suppliers(id),organization text NOT NULL,contact_id text NOT NULL,connection_revision integer NOT NULL,verified_at timestamptz NOT NULL DEFAULT now(),created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(org_id,organization,supplier_id),UNIQUE(org_id,organization,contact_id));
GRANT ALL ON public.wf_phase2_supplier_links TO service_role;
ALTER TABLE public.wf_phase2_supplier_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY wf_phase2_supplier_links_no_direct_access ON public.wf_phase2_supplier_links FOR ALL TO authenticated USING(false) WITH CHECK(false);
CREATE INDEX wf_phase2_supplier_links_connection ON public.wf_phase2_supplier_links(connection_id);
CREATE INDEX wf_phase2_supplier_links_supplier ON public.wf_phase2_supplier_links(supplier_id);
CREATE FUNCTION public._wf_p2_supplier_link(_actor uuid,_org uuid,_connection uuid,_supplier uuid,_organization text,_revision integer,_contact text,_proof jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE c public.wf_connections;s public.pc_suppliers;old public.wf_phase2_supplier_links;result uuid;BEGIN
PERFORM public._wf_connection_authorize(_actor,_org,_connection,'manage');IF NOT public._wf_owner(_org,_actor) THEN RAISE EXCEPTION 'owner_required';END IF;
SELECT * INTO c FROM public.wf_connections WHERE id=_connection AND org_id=_org FOR UPDATE;
IF c.id IS NULL OR c.environment<>'demo' OR c.status<>'connected' OR c.wafeq_organization_id IS DISTINCT FROM _organization OR c.revision IS DISTINCT FROM _revision THEN RAISE EXCEPTION 'test_scope_changed';END IF;
SELECT * INTO s FROM public.pc_suppliers WHERE id=_supplier AND org_id=_org AND active=true FOR UPDATE;
IF s.id IS NULL THEN RAISE EXCEPTION 'supplier_scope';END IF;
IF _contact IS NULL OR _proof->>'id' IS DISTINCT FROM _contact OR _proof->>'is_supplier' IS DISTINCT FROM 'true' OR _proof->>'external_id' IS DISTINCT FROM 'rikaz:supplier:'||_supplier::text OR _proof->>'name' IS DISTINCT FROM s.name THEN RAISE EXCEPTION 'supplier_proof_required';END IF;
SELECT * INTO old FROM public.wf_phase2_supplier_links WHERE org_id=_org AND organization=_organization AND supplier_id=_supplier FOR UPDATE;
IF old.id IS NOT NULL AND old.contact_id IS DISTINCT FROM _contact THEN RAISE EXCEPTION 'supplier_link_conflict';END IF;
IF old.id IS NULL THEN INSERT INTO public.wf_phase2_supplier_links(org_id,connection_id,supplier_id,organization,contact_id,connection_revision,created_by) VALUES(_org,_connection,_supplier,_organization,_contact,_revision,_actor) RETURNING id INTO result;
ELSE UPDATE public.wf_phase2_supplier_links SET connection_id=_connection,connection_revision=_revision,verified_at=now(),updated_at=now() WHERE id=old.id RETURNING id INTO result;END IF;
PERFORM public._wf_audit(_org,_connection,_actor,'phase2.supplier.verified',NULL,jsonb_build_object('link_id',result,'supplier_id',_supplier),NULL);RETURN result;END$$;
REVOKE ALL ON FUNCTION public._wf_p2_supplier_link(uuid,uuid,uuid,uuid,text,integer,text,jsonb) FROM PUBLIC,anon,authenticated;GRANT EXECUTE ON FUNCTION public._wf_p2_supplier_link(uuid,uuid,uuid,uuid,text,integer,text,jsonb) TO service_role;