CREATE OR REPLACE FUNCTION public._workspace_attendance_write_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb; s uuid; d date; y uuid; parent jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
  FOR r IN SELECT to_jsonb(NEW) WHERE TG_OP <> 'DELETE' UNION ALL SELECT to_jsonb(OLD) WHERE TG_OP <> 'INSERT' LOOP
    IF TG_TABLE_NAME='attendance_corrections' THEN
      SELECT to_jsonb(a) INTO parent FROM attendance_days a WHERE a.id=(r->>'day_id')::uuid;
      s := (parent->>'school_id')::uuid; d := (parent->>'date')::date;
    ELSIF TG_TABLE_NAME='lesson_attendance_marks' THEN
      SELECT to_jsonb(a) INTO parent FROM lesson_attendance a WHERE a.id=(r->>'session_id')::uuid;
      s := (parent->>'school_id')::uuid; d := (parent->>'date')::date;
      SELECT year_id INTO y FROM sections WHERE id=(parent->>'section_id')::uuid;
      IF NOT year_writable(y) THEN RAISE EXCEPTION 'العام الدراسي مغلق: لديك صلاحية العرض فقط' USING ERRCODE='42501'; END IF;
    ELSE
      s := (r->>'school_id')::uuid; d := (r->>'date')::date;
      IF TG_TABLE_NAME='lesson_attendance' THEN
        SELECT year_id INTO y FROM sections WHERE id=(r->>'section_id')::uuid;
        IF NOT year_writable(y) THEN RAISE EXCEPTION 'العام الدراسي ��غل��: لديك صلاحية العرض فقط' USING ERRCODE='42501'; END IF;
      END IF;
    END IF;
    IF EXISTS(SELECT 1 FROM academic_years a WHERE a.school_id=s AND d BETWEEN a.start_date AND a.end_date AND NOT year_writable(a.id)) THEN
      RAISE EXCEPTION 'العام الدراسي مغلق: لا يمكن تعديل الحضور بصلاحية العرض فقط' USING ERRCODE='42501';
    END IF;
  END LOOP;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public._workspace_attendance_write_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._workspace_attendance_write_guard() TO service_role;
CREATE TRIGGER workspace_year_write BEFORE INSERT OR UPDATE OR DELETE ON public.attendance_days FOR EACH ROW EXECUTE FUNCTION public._workspace_attendance_write_guard();
CREATE TRIGGER workspace_year_write BEFORE INSERT OR UPDATE OR DELETE ON public.attendance_corrections FOR EACH ROW EXECUTE FUNCTION public._workspace_attendance_write_guard();
CREATE TRIGGER workspace_year_write BEFORE INSERT OR UPDATE OR DELETE ON public.lesson_attendance FOR EACH ROW EXECUTE FUNCTION public._workspace_attendance_write_guard();
CREATE TRIGGER workspace_year_write BEFORE INSERT OR UPDATE OR DELETE ON public.lesson_attendance_marks FOR EACH ROW EXECUTE FUNCTION public._workspace_attendance_write_guard();
CREATE TRIGGER workspace_year_write BEFORE INSERT OR UPDATE OR DELETE ON public.sf_obligations FOR EACH ROW EXECUTE FUNCTION public._year_write_guard();