-- ROLLBACK of 20261204120000_guardian_phone_binding.sql. REVIEW ONLY. Not applied.
-- Removes the trigger and both functions, and takes the check back out of import_guardian_row.
-- Rows are never changed by the migration, so there is no data to restore.
DROP TRIGGER IF EXISTS guardians_phone_bind ON public.guardians;

DO $unpatch$
DECLARE
  d text := pg_get_functiondef('public.import_guardian_row(uuid,jsonb,boolean)'::regprocedure);
  blk constant text := $b$IF public._guardian_phone_bind(nid, ph, g.id, g.user_id, _school) IS NOT NULL THEN RETURN jsonb_build_object('action','conflict','reason', public._guardian_phone_bind(nid, ph, g.id, g.user_id, _school)); END IF;
  $b$;
BEGIN
  IF position(blk IN d) = 0 THEN RAISE NOTICE 'import_guardian_row not patched; nothing to remove'; RETURN; END IF;
  d := replace(d, blk, '');
  IF position('_guardian_phone_bind' IN d) > 0 THEN RAISE EXCEPTION 'unpatch incomplete; stop'; END IF;
  EXECUTE d;
END $unpatch$;

DROP FUNCTION IF EXISTS public._guardian_phone_bind_trg();
DROP FUNCTION IF EXISTS public._guardian_phone_bind(text, text, uuid, uuid, uuid);