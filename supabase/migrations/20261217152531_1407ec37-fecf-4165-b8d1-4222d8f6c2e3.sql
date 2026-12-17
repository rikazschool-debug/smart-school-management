ALTER TABLE public.students ADD COLUMN student_no text;

CREATE TABLE public.student_number_registry (
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  student_no text NOT NULL CHECK (student_no ~ '^[0-9]{4}$'),
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
  reservation_kind text NOT NULL CHECK (reservation_kind IN ('legacy_reserved','assigned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, student_no),
  CHECK ((reservation_kind = 'assigned' AND student_id IS NOT NULL) OR (reservation_kind = 'legacy_reserved' AND student_id IS NULL))
);
GRANT ALL ON public.student_number_registry TO service_role;
ALTER TABLE public.student_number_registry ENABLE ROW LEVEL SECURITY;
CREATE POLICY student_number_registry_service_only ON public.student_number_registry FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE UNIQUE INDEX student_number_registry_student_uq ON public.student_number_registry(student_id) WHERE student_id IS NOT NULL;

INSERT INTO public.student_number_registry(org_id, student_no, student_id, reservation_kind)
SELECT DISTINCT sc.org_id, st.csmart_no, NULL::uuid, 'legacy_reserved'
FROM public.students st
JOIN public.schools sc ON sc.id = st.school_id
WHERE st.csmart_no ~ '^[0-9]{4}$'
ON CONFLICT (org_id, student_no) DO NOTHING;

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
  INSERT INTO public.student_number_registry(org_id, student_no, student_id, reservation_kind)
  VALUES (target_org, NEW.student_no, NEW.id, 'assigned');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._student_no_assign_trg() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._student_no_assign_trg() TO service_role;
CREATE TRIGGER students_student_no_assign BEFORE INSERT OR UPDATE OF student_no ON public.students FOR EACH ROW EXECUTE FUNCTION public._student_no_assign_trg();