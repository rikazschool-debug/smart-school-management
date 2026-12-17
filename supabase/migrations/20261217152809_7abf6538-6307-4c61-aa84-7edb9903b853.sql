CREATE OR REPLACE FUNCTION public._student_no_assign_trg()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_org uuid;
  chosen integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.student_no IS DISTINCT FROM OLD.student_no THEN
      RAISE EXCEPTION 'student_no_immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  SELECT org_id INTO target_org FROM public.schools WHERE id = NEW.school_id;
  IF target_org IS NULL THEN
    RAISE EXCEPTION 'student_school_group_missing' USING ERRCODE = '23503';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target_org::text, 0));

  SELECT n INTO chosen
  FROM generate_series(1, 9999) AS n
  WHERE NOT EXISTS (
    SELECT 1 FROM public.student_number_registry r
    WHERE r.org_id = target_org AND r.student_no = lpad(n::text, 4, '0')
  )
  ORDER BY n
  LIMIT 1;

  IF chosen IS NULL THEN
    RAISE EXCEPTION 'student_number_exhausted' USING ERRCODE = '22023';
  END IF;

  NEW.student_no := lpad(chosen::text, 4, '0');
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public._student_no_register_trg()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_org uuid;
BEGIN
  SELECT org_id INTO target_org FROM public.schools WHERE id = NEW.school_id;
  IF target_org IS NULL OR NEW.student_no IS NULL THEN
    RAISE EXCEPTION 'student_number_registration_failed' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.student_number_registry(org_id, student_no, student_id, reservation_kind)
  VALUES (target_org, NEW.student_no, NEW.id, 'assigned');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._student_no_register_trg() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._student_no_register_trg() TO service_role;
CREATE TRIGGER students_student_no_register AFTER INSERT ON public.students FOR EACH ROW EXECUTE FUNCTION public._student_no_register_trg();