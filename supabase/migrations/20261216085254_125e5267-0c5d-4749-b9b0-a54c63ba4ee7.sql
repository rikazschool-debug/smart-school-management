DO $synthetic_placements$
DECLARE
  school constant uuid := 'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
  target_year constant uuid := '7c8b1afe-ed01-46a8-b9c5-ce1d1ac79c05';
  owner constant uuid := 'd3e704be-32b4-4cce-9b8b-7e459d143783';
  st record;
  chosen uuid;
  result_id uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', owner::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner::text, 'role', 'authenticated')::text, true);
  IF NOT EXISTS (SELECT 1 FROM public.academic_years WHERE id=target_year AND school_id=school AND status='preparing') THEN RAISE EXCEPTION 'Target year is not preparing'; END IF;
  IF (SELECT count(*) FROM public.sections WHERE school_id=school AND year_id=target_year)<>18 THEN RAISE EXCEPTION 'Expected eighteen target sections'; END IF;
  IF (SELECT count(*) FROM public.students s WHERE s.school_id=school AND coalesce(s.is_synthetic,false)=false AND s.status='active' AND NOT EXISTS (SELECT 1 FROM public.enrollments e WHERE e.student_id=s.id AND e.year_id=target_year AND e.status='active'))<>195 THEN
    RAISE EXCEPTION 'Unplaced student count differs from 195';
  END IF;
  CREATE TEMP TABLE _existing_placements ON COMMIT DROP AS
    SELECT id,student_id,section_id FROM public.enrollments WHERE school_id=school AND year_id=target_year AND status='active';
  IF (SELECT count(*) FROM _existing_placements)<>51 THEN RAISE EXCEPTION 'Existing placement baseline mismatch'; END IF;

  FOR st IN
    SELECT s.id FROM public.students s
    WHERE s.school_id=school AND coalesce(s.is_synthetic,false)=false AND s.status='active'
      AND NOT EXISTS (SELECT 1 FROM public.enrollments e WHERE e.student_id=s.id AND e.year_id=target_year AND e.status='active')
    ORDER BY nullif(regexp_replace(coalesce(s.csmart_no,''),'[^0-9]','','g'),'')::bigint NULLS LAST,s.csmart_no,s.id
  LOOP
    SELECT sec.id INTO chosen
    FROM public.sections sec
    JOIN public.grades g ON g.id=sec.grade_id JOIN public.stages stage ON stage.id=g.stage_id
    LEFT JOIN public.enrollments e ON e.section_id=sec.id AND e.status='active'
    WHERE sec.school_id=school AND sec.year_id=target_year
    GROUP BY sec.id,sec.capacity,stage.sort_order,stage.name,g.sort_order,g.name,sec.name
    HAVING count(e.id)<sec.capacity
    ORDER BY count(e.id),stage.sort_order NULLS LAST,stage.name,g.sort_order NULLS LAST,g.name,sec.name,sec.id
    LIMIT 1;
    IF chosen IS NULL THEN RAISE EXCEPTION 'No section capacity remains'; END IF;
    result_id := public.student_place(st.id,chosen);
    IF result_id IS NULL THEN RAISE EXCEPTION 'Placement failed for student %',st.id; END IF;
  END LOOP;

  IF (SELECT count(*) FROM public.enrollments WHERE school_id=school AND year_id=target_year AND status='active')<>246 THEN RAISE EXCEPTION 'Expected 246 active target placements'; END IF;
  IF (SELECT count(*) FROM _existing_placements b JOIN public.enrollments e ON e.id=b.id AND e.section_id=b.section_id AND e.status='active')<>51 THEN RAISE EXCEPTION 'An existing placement was moved'; END IF;
  IF EXISTS (SELECT 1 FROM public.sections sec LEFT JOIN public.enrollments e ON e.section_id=sec.id AND e.status='active' WHERE sec.school_id=school AND sec.year_id=target_year GROUP BY sec.id,sec.capacity HAVING count(e.id)>sec.capacity) THEN RAISE EXCEPTION 'Section capacity exceeded'; END IF;
  IF (SELECT count(*) FROM public.students s WHERE s.school_id=school AND coalesce(s.is_synthetic,false)=false AND s.status='active' AND NOT EXISTS (SELECT 1 FROM public.enrollments e WHERE e.student_id=s.id AND e.year_id=target_year AND e.status='active'))<>0 THEN RAISE EXCEPTION 'Active original students remain unplaced'; END IF;
  IF (SELECT count(*) FROM public.sf_obligations WHERE school_id=school AND year_id=target_year)<>246 THEN RAISE EXCEPTION 'Expected one target obligation per placed student'; END IF;
  IF (SELECT count(*) FROM public.sf_obligations o JOIN _existing_placements b ON b.student_id=o.student_id WHERE o.school_id=school AND o.year_id=target_year)<>51
     OR (SELECT sum(o.amount) FROM public.sf_obligations o JOIN _existing_placements b ON b.student_id=o.student_id WHERE o.school_id=school AND o.year_id=target_year)<>397500 THEN
    RAISE EXCEPTION 'Existing obligations changed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.enrollments e
    JOIN public.sections sec ON sec.id=e.section_id JOIN public.grades g ON g.id=sec.grade_id JOIN public.stages stage ON stage.id=g.stage_id
    LEFT JOIN public.sf_obligations o ON o.student_id=e.student_id AND o.school_id=school AND o.year_id=target_year AND o.kind='tuition' AND o.term=1
    WHERE e.school_id=school AND e.year_id=target_year AND e.status='active'
      AND NOT EXISTS (SELECT 1 FROM _existing_placements b WHERE b.student_id=e.student_id)
      AND (o.id IS NULL OR o.amount<>CASE WHEN stage.name='المرحلة الابتدائية' THEN 1000 ELSE 1200 END)
  ) THEN RAISE EXCEPTION 'New fictional tuition obligations are missing or inconsistent'; END IF;
END
$synthetic_placements$;