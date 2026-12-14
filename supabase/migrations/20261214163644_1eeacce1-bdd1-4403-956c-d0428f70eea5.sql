DO $d$ DECLARE s text; BEGIN
 s := pg_get_functiondef('public.sf_outlet_readiness(uuid)'::regprocedure);
 s := replace(s, 'o.kind=''cash''', 'o.kind=''cash_box''');
 EXECUTE s; END $d$;