DO $m$
DECLARE d text := pg_get_functiondef('public.sf_channels_setup(uuid)'::regprocedure);
BEGIN
 d := replace(d, '''accounts'', coalesce(', '''ledger'', coalesce((SELECT jsonb_agg(jsonb_build_object(''id'',r.external_id,''name'',coalesce(nullif(r.payload->>''name_ar'',''''),r.payload->>''name_en'',r.external_id),''code'',r.payload->>''account_code'',''connection'',c.name) ORDER BY r.payload->>''account_code'')
     FROM wf_reference r JOIN wf_connections c ON c.id=r.connection_id WHERE c.org_id=_org AND c.status=''connected'' AND r.resource=''accounts'' AND r.removed_at IS NULL),''[]''),
  ''accounts'', coalesce(');
 IF d NOT LIKE '%''ledger''%' THEN RAISE EXCEPTION 'patch did not apply'; END IF;
 EXECUTE d;
END $m$;