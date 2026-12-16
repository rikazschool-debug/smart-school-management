CREATE OR REPLACE FUNCTION public._wf_p2_contact_claim(_actor uuid,_org uuid,_connection uuid,_student uuid,_revision integer,_organization text,_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE r public.wf_phase2_contact_runs; BEGIN
PERFORM public._wf_connection_authorize(_actor,_org,_connection,'manage'); IF NOT public._wf_owner(_org,_actor) THEN RAISE EXCEPTION 'owner_required'; END IF;
PERFORM 1 FROM public.wf_connections WHERE id=_connection AND org_id=_org AND environment='demo' AND status='connected' AND revision=_revision AND wafeq_organization_id=_organization AND id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'contact_test_scope_changed'; END IF;
PERFORM public._wf_p2_csmart_sync(_org,_student);
IF NOT EXISTS(SELECT 1 FROM public.wf_student_refs ref JOIN public.students s ON s.id=ref.student_id WHERE ref.org_id=_org AND ref.student_id=_student AND ref.student_number=s.csmart_no AND coalesce(s.full_name,'')<>'' AND s.national_id ~ '^[12][0-9]{9}$' AND EXISTS(SELECT 1 FROM public.student_guardians sg JOIN public.guardians g ON g.id=sg.guardian_id WHERE sg.student_id=s.id AND length(btrim(g.full_name))>0 AND g.national_id ~ '^[12][0-9]{9}$' AND length(btrim(g.phone))>0)) THEN RAISE EXCEPTION 'student_contact_incomplete'; END IF;
SELECT * INTO r FROM public.wf_phase2_contact_runs WHERE connection_id=_connection AND student_id=_student FOR UPDATE;
IF r.id IS NOT NULL THEN IF r.request_hash IS DISTINCT FROM _hash OR r.revision<>_revision OR r.organization<>_organization THEN RAISE EXCEPTION 'contact_replay_conflict'; END IF; RETURN jsonb_build_object('id',r.id,'dispatch',false,'state',r.state); END IF;
INSERT INTO public.wf_phase2_contact_runs(org_id,connection_id,student_id,revision,organization,request_hash,state) VALUES(_org,_connection,_student,_revision,_organization,_hash,'sending') RETURNING * INTO r;
PERFORM public._wf_audit(_org,_connection,_actor,'student.contact.claim',NULL,jsonb_build_object('student_id',_student,'run_id',r.id),NULL);
RETURN jsonb_build_object('id',r.id,'dispatch',true,'state',r.state); END$$;

CREATE TABLE public.wf_phase2_contact_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid NOT NULL REFERENCES public.organizations(id),connection_id uuid NOT NULL REFERENCES public.wf_connections(id),student_id uuid NOT NULL REFERENCES public.students(id),actor uuid NOT NULL,state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','processing','succeeded','review')),lease uuid,lease_until timestamptz,reason text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(connection_id,student_id));
GRANT ALL ON public.wf_phase2_contact_outbox TO service_role; REVOKE ALL ON public.wf_phase2_contact_outbox FROM anon,authenticated;
ALTER TABLE public.wf_phase2_contact_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY no_direct_access ON public.wf_phase2_contact_outbox FOR ALL TO authenticated USING(false) WITH CHECK(false);
CREATE INDEX wf_p2_contact_outbox_due ON public.wf_phase2_contact_outbox(state,lease_until,created_at);
CREATE TRIGGER wf_p2_contact_outbox_updated BEFORE UPDATE ON public.wf_phase2_contact_outbox FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE FUNCTION public._wf_p2_contact_auto() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE og uuid; c record; BEGIN
SELECT org_id INTO og FROM public.schools WHERE id=NEW.school_id; IF og IS NULL THEN RETURN NEW; END IF;
FOR c IN SELECT id,org_id,(read_approval->>'approvedBy')::uuid actor FROM public.wf_connections WHERE org_id=og AND environment='demo' AND status='connected' AND read_approval->>'approvedBy' IS NOT NULL LOOP
INSERT INTO public.wf_phase2_contact_outbox(org_id,connection_id,student_id,actor) VALUES(og,c.id,NEW.id,c.actor)
ON CONFLICT(connection_id,student_id) DO UPDATE SET state='pending',reason='',updated_at=now() WHERE wf_phase2_contact_outbox.state IN('pending','review') AND NOT EXISTS(SELECT 1 FROM public.wf_customer_links l WHERE l.connection_id=wf_phase2_contact_outbox.connection_id AND l.party_id=wf_phase2_contact_outbox.student_id AND l.party_kind='student' AND l.ended_at IS NULL AND l.verified_at IS NOT NULL);
END LOOP; RETURN NEW; END$$;
REVOKE ALL ON FUNCTION public._wf_p2_contact_auto() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_contact_auto() TO service_role;
CREATE TRIGGER wf_p2_contact_auto AFTER INSERT OR UPDATE OF csmart_no,full_name,national_id,school_id ON public.students FOR EACH ROW EXECUTE FUNCTION public._wf_p2_contact_auto();

CREATE FUNCTION public._wf_p2_contact_auto_claim() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE r public.wf_phase2_contact_outbox; l uuid:=gen_random_uuid(); BEGIN
SELECT * INTO r FROM public.wf_phase2_contact_outbox o JOIN public.wf_connections c ON c.id=o.connection_id WHERE (o.state='pending' OR o.state='processing' AND o.lease_until<now()) AND c.environment='demo' AND c.status='connected' ORDER BY o.created_at FOR UPDATE OF o SKIP LOCKED LIMIT 1;
IF r.id IS NULL THEN RETURN NULL; END IF;
UPDATE public.wf_phase2_contact_outbox SET state='processing',lease=l,lease_until=now()+interval '2 minutes',reason='' WHERE id=r.id RETURNING * INTO r;
RETURN jsonb_build_object('id',r.id,'lease',l,'actor',r.actor,'org',r.org_id,'connection',r.connection_id,'student',r.student_id); END$$;
CREATE FUNCTION public._wf_p2_contact_auto_finish(_id uuid,_lease uuid,_state text,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$BEGIN
IF _state NOT IN('succeeded','review') THEN RAISE EXCEPTION 'invalid_auto_state'; END IF;
UPDATE public.wf_phase2_contact_outbox SET state=_state,reason=left(coalesce(_reason,''),250),lease=NULL,lease_until=NULL WHERE id=_id AND lease=_lease AND state='processing'; IF NOT FOUND THEN RAISE EXCEPTION 'auto_lease_changed'; END IF; END$$;
REVOKE ALL ON FUNCTION public._wf_p2_contact_auto_claim(),public._wf_p2_contact_auto_finish(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_contact_auto_claim(),public._wf_p2_contact_auto_finish(uuid,uuid,text,text) TO service_role;

CREATE TABLE public.wf_phase2_item_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid NOT NULL REFERENCES public.organizations(id),connection_id uuid NOT NULL REFERENCES public.wf_connections(id),sku text NOT NULL CHECK(sku IN('DHB-COURSE-ACH','DHB-COURSE-APT')),revision integer NOT NULL,organization text NOT NULL,request_hash text NOT NULL,state text NOT NULL CHECK(state IN('sending','unknown','rejected','succeeded')),item_id text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(connection_id,sku));
GRANT ALL ON public.wf_phase2_item_runs TO service_role; REVOKE ALL ON public.wf_phase2_item_runs FROM anon,authenticated;
ALTER TABLE public.wf_phase2_item_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY no_direct_access ON public.wf_phase2_item_runs FOR ALL TO authenticated USING(false) WITH CHECK(false);
CREATE TRIGGER wf_p2_item_updated BEFORE UPDATE ON public.wf_phase2_item_runs FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE FUNCTION public._wf_p2_item_claim(_actor uuid,_org uuid,_connection uuid,_sku text,_revision integer,_organization text,_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE r public.wf_phase2_item_runs; BEGIN
PERFORM public._wf_connection_authorize(_actor,_org,_connection,'manage'); IF NOT public._wf_owner(_org,_actor) THEN RAISE EXCEPTION 'owner_required'; END IF;
PERFORM 1 FROM public.wf_connections WHERE id=_connection AND org_id=_org AND environment='demo' AND status='connected' AND revision=_revision AND wafeq_organization_id=_organization AND id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' AND wafeq_organization_id='org_jCBmR86vFM3esU' FOR UPDATE; IF NOT FOUND OR _sku NOT IN('DHB-COURSE-ACH','DHB-COURSE-APT') THEN RAISE EXCEPTION 'item_test_scope_changed'; END IF;
SELECT * INTO r FROM public.wf_phase2_item_runs WHERE connection_id=_connection AND sku=_sku FOR UPDATE;
IF r.id IS NOT NULL THEN IF r.request_hash IS DISTINCT FROM _hash OR r.revision<>_revision OR r.organization<>_organization THEN RAISE EXCEPTION 'item_replay_conflict'; END IF; RETURN jsonb_build_object('id',r.id,'dispatch',false,'state',r.state); END IF;
INSERT INTO public.wf_phase2_item_runs(org_id,connection_id,sku,revision,organization,request_hash,state) VALUES(_org,_connection,_sku,_revision,_organization,_hash,'sending') RETURNING * INTO r;
PERFORM public._wf_audit(_org,_connection,_actor,'phase2.item.claim',NULL,jsonb_build_object('sku',_sku,'run_id',r.id),NULL);
RETURN jsonb_build_object('id',r.id,'dispatch',true,'state',r.state); END$$;
CREATE FUNCTION public._wf_p2_item_finish(_actor uuid,_run uuid,_state text,_item text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE r public.wf_phase2_item_runs; BEGIN
SELECT * INTO r FROM public.wf_phase2_item_runs WHERE id=_run FOR UPDATE; IF r.id IS NULL OR NOT public._wf_owner(r.org_id,_actor) THEN RAISE EXCEPTION 'owner_required'; END IF;
PERFORM public._wf_connection_authorize(_actor,r.org_id,r.connection_id,'manage'); IF r.state='succeeded' THEN RETURN; END IF;
IF _state NOT IN('unknown','rejected','succeeded') OR _state='succeeded' AND coalesce(_item,'')!~ '^itm_[A-Za-z0-9_]+$' THEN RAISE EXCEPTION 'invalid_item_state'; END IF;
UPDATE public.wf_phase2_item_runs SET state=_state,item_id=_item WHERE id=_run;
PERFORM public._wf_audit(r.org_id,r.connection_id,_actor,'phase2.item.'||_state,NULL,jsonb_build_object('sku',r.sku,'run_id',r.id,'item_id',_item),NULL); END$$;
REVOKE ALL ON FUNCTION public._wf_p2_item_claim(uuid,uuid,uuid,text,integer,text,text),public._wf_p2_item_finish(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_item_claim(uuid,uuid,uuid,text,integer,text,text),public._wf_p2_item_finish(uuid,uuid,text,text) TO service_role;