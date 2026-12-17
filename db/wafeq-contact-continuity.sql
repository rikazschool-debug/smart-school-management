CREATE OR REPLACE FUNCTION public._au_worker_kick() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u text; s text; BEGIN
  PERFORM public._wf_sync_schedule();
  IF NOT EXISTS(SELECT 1 FROM public.au_files x WHERE x.status='pending' OR (x.status='rendering' AND x.claimed_at<now()-interval '10 minutes'))
    AND NOT EXISTS(SELECT 1 FROM public.wf_sync_queue WHERE next_attempt_at<=now() AND attempts<8 AND (lease_until IS NULL OR lease_until<now()))
    AND NOT EXISTS(SELECT 1 FROM public.wf_phase2_contact_outbox o JOIN public.wf_connections c ON c.id=o.connection_id WHERE (o.state='pending' OR (o.state='processing' AND o.lease_until<now())) AND c.environment='demo' AND c.status='connected') THEN RETURN; END IF;
  SELECT decrypted_secret INTO u FROM vault.decrypted_secrets WHERE name='rikaz_au_worker_url';
  SELECT decrypted_secret INTO s FROM vault.decrypted_secrets WHERE name='rikaz_au_worker_secret';
  IF u IS NULL OR s IS NULL OR u!~'^https://[a-zA-Z0-9.-]+/api/(internal|public)/automation/worker$' THEN RETURN; END IF;
  PERFORM net.http_post(url:=u,headers:=jsonb_build_object('Authorization','Bearer '||s,'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=120000);
EXCEPTION WHEN others THEN NULL; END$$;
REVOKE ALL ON FUNCTION public._au_worker_kick() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._au_worker_kick() TO service_role;

DROP TRIGGER wf_p2_contact_auto ON public.students;
CREATE TRIGGER wf_p2_contact_auto AFTER INSERT OR UPDATE OF csmart_no,student_no,full_name,national_id,school_id,birth_date,gender ON public.students FOR EACH ROW EXECUTE FUNCTION public._wf_p2_contact_auto();
DROP TRIGGER wf_p2_contact_auto_link ON public.student_guardians;
CREATE TRIGGER wf_p2_contact_auto_link AFTER INSERT OR UPDATE OF guardian_id,relationship,verified,can_follow ON public.student_guardians FOR EACH ROW EXECUTE FUNCTION public._wf_p2_contact_auto_link();
DROP TRIGGER wf_p2_contact_auto_guardian ON public.guardians;
CREATE TRIGGER wf_p2_contact_auto_guardian AFTER UPDATE OF full_name,national_id,phone,email ON public.guardians FOR EACH ROW EXECUTE FUNCTION public._wf_p2_contact_auto_guardian();

CREATE OR REPLACE FUNCTION public._wf_p2_contact_auto_enrollment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public._wf_p2_contact_auto_enqueue(NEW.student_id); RETURN NEW; END$$;
REVOKE ALL ON FUNCTION public._wf_p2_contact_auto_enrollment() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_p2_contact_auto_enrollment() TO service_role;
DROP TRIGGER IF EXISTS wf_p2_contact_auto_enrollment ON public.enrollments;
CREATE TRIGGER wf_p2_contact_auto_enrollment AFTER INSERT OR UPDATE OF school_id,year_id,section_id,status ON public.enrollments FOR EACH ROW EXECUTE FUNCTION public._wf_p2_contact_auto_enrollment();

CREATE OR REPLACE FUNCTION public.wf_p2_student_sync_status(_student uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.students; o public.wf_phase2_contact_outbox; linked boolean; BEGIN
  SELECT * INTO s FROM public.students WHERE id=_student;
  IF s.id IS NULL OR auth.uid() IS NULL OR NOT (public.can_view_student(s.id,s.school_id) OR public.is_supervised_student(s.id)) THEN RAISE EXCEPTION 'not_authorized'; END IF;
  SELECT EXISTS(SELECT 1 FROM public.wf_customer_links l JOIN public.wf_connections c ON c.id=l.connection_id WHERE l.party_id=s.id AND l.party_kind='student' AND l.ended_at IS NULL AND l.verified_at IS NOT NULL AND c.environment='demo' AND c.status='connected') INTO linked;
  SELECT o0.* INTO o FROM public.wf_phase2_contact_outbox o0 JOIN public.wf_connections c ON c.id=o0.connection_id WHERE o0.student_id=s.id AND c.environment='demo' AND c.status='connected' ORDER BY o0.updated_at DESC LIMIT 1;
  RETURN jsonb_build_object('state',CASE WHEN o.id IS NOT NULL AND o.state IN('pending','processing','review') THEN o.state WHEN linked THEN 'succeeded' WHEN o.id IS NULL THEN 'not_started' ELSE o.state END,'reason',CASE WHEN o.id IS NOT NULL AND o.state IN('pending','processing','review') THEN coalesce(o.reason,'') WHEN linked THEN '' ELSE coalesce(o.reason,'') END,'updated_at',coalesce(o.updated_at,s.updated_at),'hasVerifiedLink',linked);
END$$;
REVOKE ALL ON FUNCTION public.wf_p2_student_sync_status(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wf_p2_student_sync_status(uuid) TO service_role;
