DELETE FROM public.perm_overrides WHERE section='intelligence';
DROP FUNCTION public.perm_catalog();
ALTER FUNCTION public._perm_catalog_pre_ie2() RENAME TO perm_catalog;
REVOKE ALL ON FUNCTION public.perm_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perm_catalog() TO authenticated, service_role;
DROP FUNCTION public._perm_valid(text, text, text);
ALTER FUNCTION public._perm_valid_pre_ie2(text, text, text) RENAME TO _perm_valid;
REVOKE ALL ON FUNCTION public._perm_valid(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._perm_valid(text, text, text) TO service_role;
DROP FUNCTION public._ie_algorithm_command(uuid, text, text, jsonb);
DROP FUNCTION public._ie_decision(jsonb);
DROP FUNCTION public._ie_heavy_slot(uuid, jsonb);
DROP FUNCTION public.ie_algorithm_version(uuid, text, text, boolean, jsonb);
DROP FUNCTION public.ie_control(uuid, boolean, text);
DROP FUNCTION public.ie_list(uuid, uuid, uuid, text);
DROP FUNCTION public.ie_me(uuid, uuid, uuid);
DROP FUNCTION public.ie_run_begin(uuid, uuid, uuid, text, uuid, jsonb);
DROP FUNCTION public.ie_run_cancel(uuid, text);
DROP FUNCTION public.ie_run_execute(uuid);
DROP FUNCTION public.ie_run_execute_guarded(uuid);
DROP FUNCTION public.ie_run_get(uuid, boolean);
DROP FUNCTION public.ie_scenario_get(uuid);
DROP FUNCTION public.ie_scenario_list(uuid, uuid, uuid);
DROP FUNCTION public.ie_scenario_save(uuid, uuid, uuid, text, uuid, uuid[]);
DROP FUNCTION public.ie_study_act(uuid, integer, text, text);
DROP FUNCTION public.ie_study_evaluate(uuid, integer, jsonb);
DROP FUNCTION public.ie_study_get(uuid);
DROP FUNCTION public.ie_study_save(uuid, uuid, uuid, uuid, integer, jsonb, uuid[]);
DROP FUNCTION public._ie_run_execute_bounded(uuid);
DROP FUNCTION public._ie_run_execute_core(uuid);
DROP FUNCTION public._ie_run_get_core(uuid, boolean);
DROP FUNCTION public._ie_source_fingerprint(uuid, uuid, text);
DROP TABLE public.ie_algorithm_lifecycle;
DROP TABLE public.ie_algorithm_controls;
DROP TABLE public.ie_scenarios;
DROP TABLE public.ie_study_versions;
DROP TABLE public.ie_events;
DROP TABLE public.ie_runs;
DROP TABLE public.ie_studies;
DROP TABLE public.ie_algorithm_versions;
DROP TABLE public.ie_indicator_versions;
DROP TABLE public.ie_controls;
DROP FUNCTION public._ie_source_ok(uuid, uuid, uuid, text);
DROP FUNCTION public._ie_ok(uuid, uuid, uuid, text);
DROP FUNCTION public._ie_immutable();
DO $verify$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND (c.relname LIKE 'ie\_%' OR c.relname LIKE '\_ie\_%')) THEN
    RAISE EXCEPTION 'intelligence relation removal incomplete';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (p.proname LIKE 'ie\_%' OR p.proname LIKE '\_ie\_%')) THEN
    RAISE EXCEPTION 'intelligence function removal incomplete';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.perm_catalog()->'sections') s WHERE s->>'key'='intelligence') THEN
    RAISE EXCEPTION 'intelligence permission catalog removal incomplete';
  END IF;
  IF EXISTS (SELECT 1 FROM public.perm_overrides WHERE section='intelligence') THEN
    RAISE EXCEPTION 'intelligence grants remain';
  END IF;
END
$verify$;