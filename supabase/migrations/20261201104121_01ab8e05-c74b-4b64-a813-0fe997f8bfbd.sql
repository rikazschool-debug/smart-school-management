CREATE OR REPLACE FUNCTION public._sf_discount_setup_guard(d public.sf_discounts) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE yr academic_years;
BEGIN
 FOR yr IN SELECT y.* FROM academic_years y JOIN schools s ON s.id=y.school_id
 WHERE s.org_id=d.org_id AND y.name=d.year_key
 AND (cardinality(d.school_ids)=0 OR y.school_id=ANY(d.school_ids))
 AND (cardinality(d.stage_ids)=0 OR EXISTS(SELECT 1 FROM stages st WHERE st.school_id=y.school_id AND st.id=ANY(d.stage_ids)))
 AND (cardinality(d.grade_ids)=0 OR EXISTS(SELECT 1 FROM grades g WHERE g.school_id=y.school_id AND g.id=ANY(d.grade_ids)))
 ORDER BY y.id FOR SHARE OF y
 LOOP
  IF yr.status='closed' THEN RAISE EXCEPTION 'العام مغلق في مدرسة ضمن نطاق الخصم — الته��ئة المالية للقراءة فقط' USING ERRCODE='42501'; END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._sf_discount_setup_guard(public.sf_discounts) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sf_discount_setup_guard(public.sf_discounts) TO service_role;