DO $migration$
DECLARE body text;
BEGIN
  SELECT pg_get_functiondef('public._au_worker_kick()'::regprocedure) INTO body;
  IF position('WHERE c.financial_posting_enabled AND c.status=''connected'' AND c.environment=''demo''' in body)=0 THEN RAISE EXCEPTION 'financial_wake_guard_not_found'; END IF;
  body:=replace(body,'WHERE c.financial_posting_enabled AND c.status=''connected'' AND c.environment=''demo''','WHERE c.financial_posting_enabled AND c.status=''connected'' AND c.environment=''demo'' AND c.posting_year_ids IS NOT NULL AND cardinality(c.posting_year_ids)>0');
  EXECUTE body;
END
$migration$;
REVOKE ALL ON FUNCTION public._au_worker_kick() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._au_worker_kick() TO service_role;