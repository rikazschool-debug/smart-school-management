DO $d$ DECLARE s text; BEGIN
 s := pg_get_functiondef('public.sf_outlet_readiness(uuid)'::regprocedure);
 s := replace(s, 'public.sf_outlet_readiness(', 'public._sf_outlet_readiness_core(');
 s := replace(s, 'PERFORM _sf_channel_owner(_org);', '');
 EXECUTE s; END $d$;
REVOKE ALL ON FUNCTION public._sf_outlet_readiness_core(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sf_outlet_readiness_core(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.sf_outlet_readiness(_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN PERFORM _sf_channel_owner(_org); RETURN _sf_outlet_readiness_core(_org); END $f$;
DO $d$ DECLARE s text; BEGIN
 s := pg_get_functiondef('public.sf_post_gate(uuid)'::regprocedure);
 s := replace(s, 'SELECT sf_outlet_readiness(c.org_id)', 'SELECT _sf_outlet_readiness_core(c.org_id)');
 EXECUTE s; END $d$;