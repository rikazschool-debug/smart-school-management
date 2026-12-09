-- Isolated experiment: reuse the availability already computed by the authoritative scorer.
-- Candidate selection, scoring, evidence, conflicts, writes and ACLs are unchanged.
BEGIN;
DO $$ BEGIN IF current_database()<>'p7_synthetic' THEN RAISE EXCEPTION 'Local synthetic database required'; END IF; END $$;
DO $patch$
DECLARE definition text;
 old text := $old$      continue when public._bank_claim_available(c.id)<=0;
      ev:=public._bank_score_claim(t,c,s); sc:=(ev->>'score')::int;
      continue when not coalesce((ev->>'eligible')::boolean,false) or sc<s.weak_min;$old$;
 replacement text := $new$      ev:=public._bank_score_claim(t,c,s); sc:=(ev->>'score')::int;
      continue when coalesce((ev->>'claim_available')::numeric,0)<=0
        or not coalesce((ev->>'eligible')::boolean,false) or sc<s.weak_min;$new$;
BEGIN
 SELECT pg_get_functiondef('public._bank_match_engine(uuid,uuid,jsonb,text,uuid)'::regprocedure) INTO definition;
 IF position(old in definition)=0 THEN RAISE EXCEPTION 'Authoritative engine source changed; refusing availability patch'; END IF;
 EXECUTE replace(definition,old,replacement);
END $patch$;
COMMIT;
