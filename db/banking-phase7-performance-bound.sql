-- Local experiment only: skip an amount/name candidate only when its maximum
-- possible non-reference/non-payer score cannot reach the configured threshold.
-- Reference, verified-payer and extra-reference branches remain untouched.
BEGIN;
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Local synthetic database required'; END IF; END $$;
DO $patch$
DECLARE definition text;
 needle text := '(c4.amount=t.amount and c4.payer_name is not null and t.payer_name is not null)';
 replacement text := '(c4.amount=t.amount and c4.payer_name is not null and t.payer_name is not null
   and s.w_amount+s.w_date+s.w_name+case when public._bank_norm_name(t.raw->>''sender_bank'') is not null then s.w_bank else 0 end>=s.weak_min)';
BEGIN
 SELECT pg_get_functiondef('public._bank_match_engine(uuid,uuid,jsonb,text,uuid)'::regprocedure) INTO definition;
 IF position(needle in definition)=0 THEN RAISE EXCEPTION 'Authoritative candidate source changed; refusing bound patch'; END IF;
 EXECUTE replace(definition,needle,replacement);
END $patch$;
COMMIT;