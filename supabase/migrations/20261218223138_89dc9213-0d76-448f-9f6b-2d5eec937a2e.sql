DO $migration$
DECLARE body text;
BEGIN
  SELECT pg_get_functiondef('public._wf_sync_claim()'::regprocedure) INTO body;
  IF position('exception when others then' in body)=0 THEN RAISE EXCEPTION 'sync_claim_guard_not_found'; END IF;
  body:=replace(body,'exception when others then','exception when others then
      if SQLSTATE <> ''42501'' and not (SQLSTATE = ''P0001'' and SQLERRM in (''read_connection_missing'',''read_approval_required'',''organization_read_unapproved'',''organization_read_changed'')) then
        raise;
      end if;');
  EXECUTE body;
END
$migration$;
REVOKE ALL ON FUNCTION public._wf_sync_claim() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._wf_sync_claim() TO service_role;