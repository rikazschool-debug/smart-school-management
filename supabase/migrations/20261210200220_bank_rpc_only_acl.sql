-- Bank tables are RPC-only. Remove inherited non-row powers; no business-row changes.
REVOKE ALL ON TABLE public.bank_iban_conflicts,public.bank_match_runs,public.bank_match_settings,public.bank_payer_accounts FROM PUBLIC,anon,authenticated;
DO $acl$ DECLARE s record; BEGIN
 FOR s IN SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='S' AND (c.relname LIKE 'bank\_%' ESCAPE '\' OR c.relname LIKE 'verified_payer\_%' ESCAPE '\') LOOP
  EXECUTE format('REVOKE ALL ON SEQUENCE %I.%I FROM PUBLIC,anon,authenticated',s.nspname,s.relname);
 END LOOP;
END $acl$;
