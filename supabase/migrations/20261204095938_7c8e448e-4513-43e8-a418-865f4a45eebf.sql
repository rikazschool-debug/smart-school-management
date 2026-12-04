-- Guardian national ID stays bound to ONE phone across all schools and groups.
-- REVIEW ONLY. Not applied. Rollback: 20261204120001_guardian_phone_binding_rollback.sql.
-- Same phone stays allowed. Rows linked to the same login (user_id) are exempt, so the existing
-- login-phone change flow (_preserve_login_phone) keeps working. Existing rows are not touched.

-- 1. Helper: returns the Arabic error text, or NULL when the write is allowed.
--    Same group: names the school. Other group: no school name. The phone is never shown.
CREATE OR REPLACE FUNCTION public._guardian_phone_bind(_nid text, _phone text, _self uuid, _user uuid, _school uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE n text := nullif(regexp_replace(coalesce(_nid,''), '\D', '', 'g'), ''); p text := public._idl_phone(_phone); r record;
BEGIN
  IF n IS NULL OR p IS NULL THEN RETURN NULL; END IF;
  -- another record already uses this phone: nothing to bind against (also lets legacy conflicts be fixed row by row)
  IF EXISTS (SELECT 1 FROM guardians x WHERE x.national_id = n AND x.id IS DISTINCT FROM _self AND public._idl_phone(x.phone) = p) THEN RETURN NULL; END IF;
  SELECT s.name AS school_name, (s.org_id = public.school_org(_school)) AS same_org INTO r
    FROM guardians x JOIN schools s ON s.id = x.school_id
   WHERE x.national_id = n AND x.id IS DISTINCT FROM _self
     AND public._idl_phone(x.phone) IS NOT NULL AND public._idl_phone(x.phone) <> p
     AND (_user IS NULL OR x.user_id IS DISTINCT FROM _user)
   ORDER BY (s.org_id = public.school_org(_school)) DESC, x.created_at LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF r.same_org THEN
    RETURN 'رقم الهوية هذا مرتبط بجوال آخر في «' || r.school_name || '». استخدم نفس الجوال المسجل، أو راجع إدارة تلك المدرسة لتحديثه.';
  END IF;
  RETURN 'رقم الهوية هذا مرتبط بجوال آخر في مجموعة أخرى. اطلب من ولي الأمر استخدام جواله الأول، أو راجع الدعم.';
END $$;
REVOKE ALL ON FUNCTION public._guardian_phone_bind(text, text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._guardian_phone_bind(text, text, uuid, uuid, uuid) TO service_role;

-- 2. Trigger: covers every path (RPCs, imports, direct RLS writes). Runs after guardians_norm / guardians_norm_phone
--    (alphabetical order), so national_id and phone are already normalized.
CREATE OR REPLACE FUNCTION public._guardian_phone_bind_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m text;
BEGIN
  -- nested update from _preserve_login_phone (propagating a login-phone change to sibling rows): allowed
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF NEW.national_id IS NULL OR NEW.phone IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.phone IS NOT DISTINCT FROM OLD.phone AND NEW.national_id IS NOT DISTINCT FROM OLD.national_id THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('gnid:' || NEW.national_id, 0));
  m := public._guardian_phone_bind(NEW.national_id, NEW.phone, NEW.id, NEW.user_id, NEW.school_id);
  IF m IS NOT NULL THEN RAISE EXCEPTION '%', m USING ERRCODE = '22023'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._guardian_phone_bind_trg() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guardians_phone_bind ON public.guardians;
CREATE TRIGGER guardians_phone_bind BEFORE INSERT OR UPDATE OF phone, national_id ON public.guardians
  FOR EACH ROW EXECUTE FUNCTION public._guardian_phone_bind_trg();

-- 3. import_guardian_row: same check in the dry-run preview (a trigger alone would only fire on the real run).
--    The live body was patched by earlier migrations through pg_get_functiondef, so patch the LIVE body the same way.
--    Fails loudly if the anchor is missing or appears more than once.
DO $patch$
DECLARE
  d text := pg_get_functiondef('public.import_guardian_row(uuid,jsonb,boolean)'::regprocedure);
  anchor constant text := 'IF _dry THEN RETURN jsonb_build_object(''action'',act,';
  blk constant text := $b$IF public._guardian_phone_bind(nid, ph, g.id, g.user_id, _school) IS NOT NULL THEN RETURN jsonb_build_object('action','conflict','reason', public._guardian_phone_bind(nid, ph, g.id, g.user_id, _school)); END IF;
  $b$;
BEGIN
  IF position(blk IN d) > 0 THEN RAISE NOTICE 'import_guardian_row already patched'; RETURN; END IF;
  IF (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 THEN RAISE EXCEPTION 'import_guardian_row anchor not found exactly once; stop'; END IF;
  d := replace(d, anchor, blk || anchor);
  EXECUTE d;
END $patch$;