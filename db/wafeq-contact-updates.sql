ALTER TABLE public.wf_phase2_contact_runs DROP CONSTRAINT wf_phase2_contact_runs_connection_id_student_id_key;
CREATE INDEX wf_phase2_contact_runs_student_history ON public.wf_phase2_contact_runs(connection_id,student_id,created_at DESC);

CREATE OR REPLACE FUNCTION public._wf_p2_contact_auto_enqueue(_student uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE og uuid; c record; BEGIN
SELECT h.org_id INTO og FROM public.students s JOIN public.schools h ON h.id=s.school_id WHERE s.id=_student; IF og IS NULL THEN RETURN; END IF;
FOR c IN SELECT id,org_id,(read_approval->>'approvedBy')::uuid actor FROM public.wf_connections WHERE org_id=og AND environment='demo' AND status='connected' AND read_approval->>'approvedBy' IS NOT NULL LOOP
INSERT INTO public.wf_phase2_contact_outbox(org_id,connection_id,student_id,actor) VALUES(og,c.id,_student,c.actor)
ON CONFLICT(connection_id,student_id) DO UPDATE SET state='pending',reason='',updated_at=now(),lease=NULL,lease_until=NULL WHERE wf_phase2_contact_outbox.state IN('pending','review','succeeded');
END LOOP; END$$;
REVOKE ALL ON FUNCTION public._wf_p2_contact_auto_enqueue(uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_contact_auto_enqueue(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public._wf_p2_contact_claim(_actor uuid,_org uuid,_connection uuid,_student uuid,_revision integer,_organization text,_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$DECLARE r public.wf_phase2_contact_runs; BEGIN
PERFORM public._wf_connection_authorize(_actor,_org,_connection,'manage'); IF NOT public._wf_owner(_org,_actor) THEN RAISE EXCEPTION 'owner_required'; END IF;
PERFORM 1 FROM public.wf_connections WHERE id=_connection AND org_id=_org AND environment='demo' AND status='connected' AND revision=_revision AND wafeq_organization_id=_organization AND id='b95a27b8-6adc-4f04-b752-1b8e1d7850f5' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'contact_test_scope_changed'; END IF;
PERFORM public._wf_p2_csmart_sync(_org,_student);
IF NOT EXISTS(SELECT 1 FROM public.wf_student_refs ref JOIN public.students s ON s.id=ref.student_id WHERE ref.org_id=_org AND ref.student_id=_student AND ref.student_number=s.csmart_no AND coalesce(s.full_name,'')<>'' AND s.national_id ~ '^[12][0-9]{9}$' AND EXISTS(SELECT 1 FROM public.student_guardians sg JOIN public.guardians g ON g.id=sg.guardian_id WHERE sg.student_id=s.id AND length(btrim(g.full_name))>0 AND g.national_id ~ '^[12][0-9]{9}$' AND length(btrim(g.phone))>0)) THEN RAISE EXCEPTION 'student_contact_incomplete'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(_connection::text||':'||_student::text,0));
SELECT * INTO r FROM public.wf_phase2_contact_runs WHERE connection_id=_connection AND student_id=_student AND state IN('sending','unknown','rejected') ORDER BY created_at DESC LIMIT 1;
IF r.id IS NOT NULL THEN IF r.request_hash IS DISTINCT FROM _hash OR r.revision<>_revision OR r.organization<>_organization THEN RAISE EXCEPTION 'contact_replay_conflict'; END IF; RETURN jsonb_build_object('id',r.id,'dispatch',false,'state',r.state); END IF;
SELECT * INTO r FROM public.wf_phase2_contact_runs WHERE connection_id=_connection AND student_id=_student ORDER BY created_at DESC LIMIT 1;
IF r.id IS NOT NULL THEN IF r.revision<>_revision OR r.organization<>_organization THEN RAISE EXCEPTION 'contact_replay_conflict'; END IF; IF r.request_hash=_hash THEN RETURN jsonb_build_object('id',r.id,'dispatch',false,'state',r.state); END IF; END IF;
INSERT INTO public.wf_phase2_contact_runs(org_id,connection_id,student_id,revision,organization,request_hash,state) VALUES(_org,_connection,_student,_revision,_organization,_hash,'sending') RETURNING * INTO r;
PERFORM public._wf_audit(_org,_connection,_actor,'student.contact.claim',NULL,jsonb_build_object('student_id',_student,'run_id',r.id),NULL);
RETURN jsonb_build_object('id',r.id,'dispatch',true,'state',r.state); END$$;
REVOKE ALL ON FUNCTION public._wf_p2_contact_claim(uuid,uuid,uuid,uuid,integer,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public._wf_p2_contact_claim(uuid,uuid,uuid,uuid,integer,text,text) TO service_role;
