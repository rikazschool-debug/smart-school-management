CREATE OR REPLACE FUNCTION public._au_version_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _org uuid;
BEGIN
  -- Narrow permanent exception (approved 28 Nov 2026): only _purge_test_org sets rikaz.au_purge, only for
  -- the org it is deleting; protected orgs never qualify; UPDATE is always refused.
  IF TG_OP = 'DELETE' THEN
    BEGIN _org := nullif(current_setting('rikaz.au_purge', true), '')::uuid; EXCEPTION WHEN others THEN _org := null; END;
    IF _org IS NOT NULL
       AND _org NOT IN ('a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074'::uuid, '916b6457-526a-48d0-b854-85547fb72305'::uuid)
       AND EXISTS (SELECT 1 FROM public.au_rules r WHERE r.id = OLD.rule_id AND r.org_id = _org) THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'au_rule_versions is immutable';
END $$;

DO $$
DECLARE definition text;
BEGIN
  SELECT pg_get_functiondef('public._purge_test_org(uuid,text)'::regprocedure) INTO definition;
  IF position('rikaz.au_purge' in definition) = 0 THEN
    definition := replace(definition,
      'perform set_config(''rikaz.hr_purge'', _org::text, true);',
      'perform set_config(''rikaz.hr_purge'', _org::text, true);
  perform set_config(''rikaz.au_purge'', _org::text, true);
  delete from au_rule_versions where rule_id in (select id from au_rules where org_id = _org);');
    definition := replace(definition,
      'perform set_config(''rikaz.hr_purge'', '''', true);',
      'perform set_config(''rikaz.hr_purge'', '''', true);
  perform set_config(''rikaz.au_purge'', '''', true);');
    IF position('rikaz.au_purge' in definition) = 0 THEN RAISE EXCEPTION 'purge function patch did not apply'; END IF;
    EXECUTE definition;
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public._au_version_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._au_version_guard() TO service_role;
REVOKE EXECUTE ON FUNCTION public._purge_test_org(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._purge_test_org(uuid,text) TO service_role;