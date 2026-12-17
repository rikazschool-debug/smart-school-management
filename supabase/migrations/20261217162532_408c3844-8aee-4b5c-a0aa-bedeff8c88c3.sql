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