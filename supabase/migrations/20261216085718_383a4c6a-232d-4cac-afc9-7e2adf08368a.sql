DO $start_verified_generation$
DECLARE result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'd3e704be-32b4-4cce-9b8b-7e459d143783', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', 'd3e704be-32b4-4cce-9b8b-7e459d143783', 'role', 'authenticated')::text, true);
  result := public.tt_gen_start('c096e432-f345-4800-b185-ade5738df1c2','fill');
  IF nullif(result->>'run_id','') IS NULL THEN RAISE EXCEPTION 'Generation run was not created'; END IF;
END
$start_verified_generation$;