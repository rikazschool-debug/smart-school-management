DO $fix$
DECLARE def text; marker text := 'if k is not null then select * into done';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.bank_match_settings) THEN RAISE EXCEPTION 'Expected phase-six test schema missing'; END IF;
  SELECT pg_get_functiondef('public.bank_match_action(uuid,text,jsonb)'::regprocedure) INTO def;
  IF position(marker in def)=0 OR position('if perm is null then' in def)=0 THEN RAISE EXCEPTION 'Unexpected matching function; refusing overwrite'; END IF;
  def := replace(def, marker, $guard$
  select school_id into sch from public.bank_transactions where id=(select transaction_id from public.bank_transaction_matches where id=_match);
  if sch is null or not public._bank_match_ok(sch,perm) then raise exception 'not allowed' using errcode='42501'; end if;
  if k is not null then select * into done$guard$);
  EXECUTE def;
  SELECT pg_get_functiondef('public.bank_match_manual(uuid,uuid,jsonb)'::regprocedure) INTO def;
  IF position('if k is not null and exists' in def)=0 THEN RAISE EXCEPTION 'Unexpected manual matching function; refusing overwrite'; END IF;
  def := replace(def,'if k is not null and exists',$guard$
  if not public._bank_match_ok((select school_id from public.bank_transactions where id=_txn),'match_confirm') then raise exception 'not allowed' using errcode='42501'; end if;
  if k is not null and exists$guard$);
  EXECUTE def;
END $fix$;
REVOKE EXECUTE ON FUNCTION public.bank_match_action(uuid,text,jsonb),public.bank_match_manual(uuid,uuid,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.bank_match_action(uuid,text,jsonb),public.bank_match_manual(uuid,uuid,jsonb) TO authenticated,service_role;