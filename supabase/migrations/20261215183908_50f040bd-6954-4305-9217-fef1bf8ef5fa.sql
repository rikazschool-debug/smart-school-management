ALTER TABLE public.wf_student_refs DROP CONSTRAINT wf_student_refs_student_number_check;
ALTER TABLE public.wf_student_refs ADD CONSTRAINT wf_student_refs_student_number_check CHECK(student_number ~ '^[A-Za-z0-9-]{1,40}$');
CREATE FUNCTION public._wf_p2_csmart_sync(_org uuid,_student uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE n text; old text; BEGIN
PERFORM 1 FROM public.organizations WHERE id=_org FOR UPDATE;
SELECT s.csmart_no INTO n FROM public.students s JOIN public.schools h ON h.id=s.school_id WHERE s.id=_student AND h.org_id=_org FOR UPDATE OF s;
IF NOT FOUND THEN RAISE EXCEPTION 'student_scope'; END IF;
SELECT student_number INTO old FROM public.wf_student_refs WHERE org_id=_org AND student_id=_student;
IF old IS NOT NULL AND old IS DISTINCT FROM n THEN RAISE EXCEPTION 'student_number_immutable'; END IF;
IF n IS NULL OR n='' THEN RETURN NULL; END IF;
IF n !~ '^[A-Za-z0-9-]{1,40}$' THEN RAISE EXCEPTION 'invalid_csmart_reference'; END IF;
IF EXISTS(SELECT 1 FROM public.students s JOIN public.schools h ON h.id=s.school_id WHERE h.org_id=_org AND s.id<>_student AND lower(s.csmart_no)=lower(n)) OR EXISTS(SELECT 1 FROM public.wf_student_refs WHERE org_id=_org AND student_id<>_student AND lower(student_number)=lower(n)) THEN RAISE EXCEPTION 'csmart_group_conflict'; END IF;
INSERT INTO public.wf_student_refs(org_id,student_id,student_number) VALUES(_org,_student,n) ON CONFLICT(org_id,student_id) DO NOTHING;
RETURN n; END$$;
REVOKE ALL ON FUNCTION public._wf_p2_csmart_sync(uuid,uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_csmart_sync(uuid,uuid) TO service_role;
CREATE FUNCTION public._wf_p2_csmart_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$BEGIN
IF EXISTS(SELECT 1 FROM public.wf_student_refs WHERE student_id=OLD.id AND student_number IS DISTINCT FROM NEW.csmart_no) THEN RAISE EXCEPTION 'student_number_immutable'; END IF; RETURN NEW; END$$;
REVOKE ALL ON FUNCTION public._wf_p2_csmart_guard() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_csmart_guard() TO service_role;
CREATE TRIGGER zz_wf_csmart_guard BEFORE UPDATE OF csmart_no ON public.students FOR EACH ROW EXECUTE FUNCTION public._wf_p2_csmart_guard();
CREATE FUNCTION public._wf_p2_ref_save_canonical(_actor uuid,_org uuid,_connection uuid,_student uuid,_number text,_address text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE n text; BEGIN
PERFORM public._wf_p2_authorize(_actor,_org,_connection,_student,'reference');
PERFORM 1 FROM public.wf_connections WHERE id=_connection AND org_id=_org AND environment='demo' AND status='connected' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'test_connection_required'; END IF;
n:=public._wf_p2_csmart_sync(_org,_student);
IF n IS NULL OR n IS DISTINCT FROM _number OR length(coalesce(_address,''))>1000 THEN RAISE EXCEPTION 'canonical_reference_required'; END IF;
UPDATE public.wf_student_refs SET address=coalesce(_address,'') WHERE org_id=_org AND student_id=_student;
PERFORM public._wf_audit(_org,_connection,_actor,'student.reference.save',NULL,jsonb_build_object('student_id',_student,'canonical_csmart',true,'address_saved',length(btrim(coalesce(_address,'')))>0),NULL); END$$;
REVOKE ALL ON FUNCTION public._wf_p2_ref_save_canonical(uuid,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_ref_save_canonical(uuid,uuid,uuid,uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public._wf_p2_ref_save(_actor uuid,_org uuid,_connection uuid,_student uuid,_number text,_address text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$BEGIN PERFORM public._wf_p2_ref_save_canonical(_actor,_org,_connection,_student,_number,_address); END$$;
CREATE OR REPLACE FUNCTION public._wf_phase2_ref_save(_actor uuid,_org uuid,_connection uuid,_student uuid,_number text,_address text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$BEGIN PERFORM public._wf_connection_authorize(_actor,_org,_connection,'manage'); IF NOT public._wf_owner(_org,_actor) THEN RAISE EXCEPTION 'owner_required'; END IF; PERFORM public._wf_p2_ref_save_canonical(_actor,_org,_connection,_student,_number,_address); END$$;
CREATE FUNCTION public._wf_p2_ref_sync_batch(_actor uuid,_org uuid,_connection uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE s record; saved integer:=0; missing integer:=0; conflicts integer:=0; BEGIN
PERFORM public._wf_connection_authorize(_actor,_org,_connection,'manage'); IF NOT public._wf_owner(_org,_actor) THEN RAISE EXCEPTION 'owner_required'; END IF;
PERFORM 1 FROM public.wf_connections WHERE id=_connection AND org_id=_org AND environment='demo' AND status='connected' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'test_connection_required'; END IF;
FOR s IN SELECT st.id FROM public.students st JOIN public.schools h ON h.id=st.school_id WHERE h.org_id=_org ORDER BY st.id LIMIT 10001 LOOP
IF saved+missing+conflicts>=10000 THEN RAISE EXCEPTION 'reference_batch_limit'; END IF;
BEGIN IF public._wf_p2_csmart_sync(_org,s.id) IS NULL THEN missing:=missing+1; ELSE saved:=saved+1; END IF; EXCEPTION WHEN raise_exception OR unique_violation THEN conflicts:=conflicts+1; END;
END LOOP;
PERFORM public._wf_audit(_org,_connection,_actor,'student.reference.sync',NULL,jsonb_build_object('saved',saved,'missing',missing,'conflicts',conflicts),NULL);
RETURN jsonb_build_object('saved',saved,'missing',missing,'conflicts',conflicts); END$$;
REVOKE ALL ON FUNCTION public._wf_p2_ref_sync_batch(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_ref_sync_batch(uuid,uuid,uuid) TO service_role;
CREATE TABLE public.wf_phase2_contact_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid NOT NULL REFERENCES public.organizations(id),connection_id uuid NOT NULL REFERENCES public.wf_connections(id),student_id uuid NOT NULL REFERENCES public.students(id),revision integer NOT NULL,organization text NOT NULL,request_hash text NOT NULL,state text NOT NULL CHECK(state IN ('sending','unknown','rejected','succeeded')),contact_id text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(connection_id,student_id));
GRANT ALL ON public.wf_phase2_contact_runs TO service_role; REVOKE ALL ON public.wf_phase2_contact_runs FROM anon,authenticated;
ALTER TABLE public.wf_phase2_contact_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY no_direct_access ON public.wf_phase2_contact_runs FOR ALL TO authenticated USING(false) WITH CHECK(false);
CREATE INDEX wf_p2_contact_org ON public.wf_phase2_contact_runs(org_id); CREATE INDEX wf_p2_contact_student ON public.wf_phase2_contact_runs(student_id);
CREATE TRIGGER wf_p2_contact_updated BEFORE UPDATE ON public.wf_phase2_contact_runs FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE FUNCTION public._wf_p2_contact_claim(_actor uuid,_org uuid,_connection uuid,_student uuid,_revision integer,_organization text,_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE r public.wf_phase2_contact_runs; BEGIN
PERFORM public._wf_connection_authorize(_actor,_org,_connection,'manage'); IF NOT public._wf_owner(_org,_actor) THEN RAISE EXCEPTION 'owner_required'; END IF;
PERFORM 1 FROM public.wf_connections WHERE id=_connection AND org_id=_org AND environment='demo' AND status='connected' AND revision=_revision AND wafeq_organization_id=_organization AND id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'contact_test_scope_changed'; END IF;
PERFORM public._wf_p2_csmart_sync(_org,_student);
IF NOT EXISTS(SELECT 1 FROM public.wf_student_refs r JOIN public.students s ON s.id=r.student_id WHERE r.org_id=_org AND r.student_id=_student AND r.student_number=s.csmart_no AND length(btrim(r.address))>0 AND coalesce(s.full_name,'')<>'' AND s.national_id ~ '^[12][0-9]{9}$' AND EXISTS(SELECT 1 FROM public.student_guardians sg JOIN public.guardians g ON g.id=sg.guardian_id WHERE sg.student_id=s.id AND length(btrim(g.full_name))>0 AND g.national_id ~ '^[12][0-9]{9}$' AND length(btrim(g.phone))>0)) THEN RAISE EXCEPTION 'student_contact_incomplete'; END IF;
SELECT * INTO r FROM public.wf_phase2_contact_runs WHERE connection_id=_connection AND student_id=_student FOR UPDATE;
IF r.id IS NOT NULL THEN IF r.request_hash IS DISTINCT FROM _hash OR r.revision<>_revision OR r.organization<>_organization THEN RAISE EXCEPTION 'contact_replay_conflict'; END IF; RETURN jsonb_build_object('id',r.id,'dispatch',false,'state',r.state); END IF;
INSERT INTO public.wf_phase2_contact_runs(org_id,connection_id,student_id,revision,organization,request_hash,state) VALUES(_org,_connection,_student,_revision,_organization,_hash,'sending') RETURNING * INTO r;
PERFORM public._wf_audit(_org,_connection,_actor,'student.contact.claim',NULL,jsonb_build_object('student_id',_student,'run_id',r.id),NULL);
RETURN jsonb_build_object('id',r.id,'dispatch',true,'state',r.state); END$$;
REVOKE ALL ON FUNCTION public._wf_p2_contact_claim(uuid,uuid,uuid,uuid,integer,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_contact_claim(uuid,uuid,uuid,uuid,integer,text,text) TO service_role;
CREATE FUNCTION public._wf_p2_contact_finish(_actor uuid,_run uuid,_state text,_contact text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE r public.wf_phase2_contact_runs; BEGIN
SELECT * INTO r FROM public.wf_phase2_contact_runs WHERE id=_run FOR UPDATE; IF r.id IS NULL OR NOT public._wf_owner(r.org_id,_actor) THEN RAISE EXCEPTION 'owner_required'; END IF;
PERFORM public._wf_connection_authorize(_actor,r.org_id,r.connection_id,'manage');
IF r.state='succeeded' THEN RETURN; END IF;
IF _state NOT IN ('unknown','rejected','succeeded') THEN RAISE EXCEPTION 'invalid_contact_state'; END IF;
IF _state='succeeded' AND NOT EXISTS(SELECT 1 FROM public.wf_customer_links l JOIN public.wf_connections c ON c.id=l.connection_id WHERE l.connection_id=r.connection_id AND l.party_id=r.student_id AND l.party_kind='student' AND l.ended_at IS NULL AND l.verified_at IS NOT NULL AND l.wafeq_contact_id=_contact AND l.wafeq_organization_id=r.organization AND c.revision=r.revision AND c.wafeq_organization_id=r.organization) THEN RAISE EXCEPTION 'verified_contact_required'; END IF;
UPDATE public.wf_phase2_contact_runs SET state=_state,contact_id=_contact WHERE id=_run;
PERFORM public._wf_audit(r.org_id,r.connection_id,_actor,'student.contact.'||_state,NULL,jsonb_build_object('student_id',r.student_id,'run_id',r.id),NULL); END$$;
REVOKE ALL ON FUNCTION public._wf_p2_contact_finish(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_contact_finish(uuid,uuid,text,text) TO service_role;