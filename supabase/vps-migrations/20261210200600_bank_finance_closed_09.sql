BEGIN;
DO $$ DECLARE src text; needle text := 't.direction<>''in'' OR t.status<>''confirmed'' OR t.source<>''mock'' THEN RAISE EXCEPTION ''Group is not returnable'''; BEGIN
IF current_database()<>'postgres' OR to_regprocedure('public._bank_fin_gate()') IS NULL OR EXISTS(SELECT 1 FROM private.bank_test_environment WHERE ready) OR EXISTS(SELECT 1 FROM public.bank_connections WHERE environment='production' AND enabled) THEN RAISE EXCEPTION 'Closed bank schema installation required'; END IF;
SELECT pg_get_functiondef('public.bank_finance_return(uuid,uuid,jsonb)'::regprocedure) INTO src;
IF position(needle IN src)=0 THEN RAISE EXCEPTION 'Unexpected finance return definition'; END IF;
EXECUTE replace(src,needle,'t.direction<>''in'' OR t.status NOT IN(''confirmed'',''returned'',''reversed'') OR t.source<>''mock'' THEN RAISE EXCEPTION ''Group is not returnable''');
END $$;
COMMENT ON FUNCTION public.bank_finance_return(uuid,uuid,jsonb) IS 'Guarded exact MOCK test scope; accepts transport-marked returned/reversed original, still requires confirmed same-account/currency unconsumed return evidence; immutable receipts, atomic allocations and replay protection retained.';
COMMIT;