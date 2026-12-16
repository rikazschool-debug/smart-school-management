DO $setup$
DECLARE
  school constant uuid := 'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
  org constant uuid := 'a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074';
  source_structure constant uuid := '9a4eaf31-1e3e-4043-b255-5ece87aeac9c';
  source_prices constant uuid := 'ea65dcb3-2aa6-43a0-987e-89c585ec0aaf';
  target uuid;
  first_term uuid;
  new_stage uuid;
  r record;
  n integer;
  placed integer := 0;
  result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'd3e704be-32b4-4cce-9b8b-7e459d143783', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', 'd3e704be-32b4-4cce-9b8b-7e459d143783', 'role', 'authenticated')::text, true);
  IF EXISTS (SELECT 1 FROM public.academic_years y JOIN public.schools s ON s.id=y.school_id WHERE s.org_id=org AND y.name='2027/2028') THEN
    RAISE EXCEPTION '2027/2028 already exists; refusing duplicate setup';
  END IF;
  PERFORM public.org_year_save(org, null, '2027/2028', DATE '2027-08-01', DATE '2028-06-30', false, '[{"name":"الفصل الدراسي الأول","start_date":"2027-08-01","end_date":"2028-01-17"},{"name":"الفصل الدراسي الثاني","start_date":"2028-01-18","end_date":"2028-06-30"}]'::jsonb);
  SELECT id INTO target FROM public.academic_years WHERE school_id=school AND name='2027/2028' AND start_date=DATE '2027-08-01' AND end_date=DATE '2028-06-30';
  IF target IS NULL THEN RAISE EXCEPTION 'Target year was not created'; END IF;
  SELECT id INTO first_term FROM public.terms WHERE school_id=school AND year_id=target AND name='الفصل الدراسي الأول' AND available;
  IF first_term IS NULL THEN RAISE EXCEPTION 'Target first term was not created'; END IF;

  CREATE TEMP TABLE _setup_stage_map(old_stage uuid PRIMARY KEY, new_stage uuid NOT NULL) ON COMMIT DROP;
  FOR r IN
    SELECT st.id,st.name,st.sort_order FROM public.school_year_stages sy
    JOIN public.stages st ON st.id=sy.stage_id
    WHERE sy.school_id=school AND sy.year_id=source_structure
      AND EXISTS (SELECT 1 FROM public.school_year_grades gy JOIN public.grades g ON g.id=gy.grade_id WHERE gy.school_id=school AND gy.year_id=source_structure AND g.stage_id=st.id)
    ORDER BY st.sort_order,st.name
  LOOP
    new_stage := public.school_year_structure_add(school,target,'stage',r.name,null,coalesce(r.sort_order,0));
    INSERT INTO _setup_stage_map VALUES(r.id,new_stage);
  END LOOP;
  FOR r IN
    SELECT g.id,g.name,g.sort_order,g.stage_id FROM public.school_year_grades gy
    JOIN public.grades g ON g.id=gy.grade_id
    WHERE gy.school_id=school AND gy.year_id=source_structure
    ORDER BY g.sort_order,g.name
  LOOP
    SELECT m.new_stage INTO new_stage FROM _setup_stage_map m WHERE m.old_stage=r.stage_id;
    PERFORM public.school_year_structure_add(school,target,'grade',r.name,new_stage,coalesce(r.sort_order,0));
  END LOOP;
  IF (SELECT count(*) FROM public.school_year_grades WHERE school_id=school AND year_id=target)<>9 THEN
    RAISE EXCEPTION 'Target grade structure mismatch';
  END IF;

  INSERT INTO public.sections(school_id,grade_id,year_id,name,capacity,term_id)
  SELECT school,gy.grade_id,target,'1',30,first_term FROM public.school_year_grades gy
  WHERE gy.school_id=school AND gy.year_id=target;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>9 THEN RAISE EXCEPTION 'Target section count mismatch'; END IF;

  FOR r IN
    SELECT * FROM public.sf_prices WHERE school_id=school AND year_id=source_prices AND kind='tuition' AND status='approved'
  LOOP
    PERFORM public.sf_setup_save(school,'price',jsonb_build_object('year_id',target,'kind','tuition','grade_id',r.grade_id,'transport_type','','term1',r.term1,'term2',r.term2,'status','approved','notes',r.notes));
  END LOOP;
  IF (SELECT count(*) FROM public.sf_prices WHERE school_id=school AND year_id=target AND kind='tuition' AND status='approved')<>9 THEN
    RAISE EXCEPTION 'Target tuition price count mismatch';
  END IF;

  CREATE TEMP TABLE _setup_assign ON COMMIT DROP AS
  WITH grade_seq AS (
    SELECT g.id,lead(g.id) OVER (ORDER BY st.sort_order NULLS LAST,st.name,g.sort_order NULLS LAST,g.name) AS next_id
    FROM public.grades g JOIN public.stages st ON st.id=g.stage_id
    WHERE g.school_id=school AND g.available AND st.available
  ), ranked AS (
    SELECT e.student_id,e.year_id,sec.grade_id,
      row_number() OVER (PARTITION BY e.student_id ORDER BY CASE e.year_id
        WHEN '9a4eaf31-1e3e-4043-b255-5ece87aeac9c' THEN 1
        WHEN '59b4d685-e7eb-4005-a695-476ae790bed6' THEN 2
        WHEN 'ea65dcb3-2aa6-43a0-987e-89c585ec0aaf' THEN 3 ELSE 4 END,
        (e.status='active') DESC,e.start_date DESC,e.created_at DESC) rn
    FROM public.enrollments e
    JOIN public.students s ON s.id=e.student_id
    JOIN public.sections sec ON sec.id=e.section_id
    WHERE e.school_id=school AND s.status='active' AND NOT s.is_synthetic
      AND e.year_id IN ('9a4eaf31-1e3e-4043-b255-5ece87aeac9c','59b4d685-e7eb-4005-a695-476ae790bed6','ea65dcb3-2aa6-43a0-987e-89c585ec0aaf')
  )
  SELECT ranked.student_id,ranked.year_id AS from_year,gs.next_id AS to_grade,sec.id AS to_section
  FROM ranked ranked JOIN grade_seq gs ON gs.id=ranked.grade_id
  JOIN public.school_year_grades gy ON gy.school_id=school AND gy.year_id=target AND gy.grade_id=gs.next_id
  JOIN public.sections sec ON sec.school_id=school AND sec.year_id=target AND sec.grade_id=gs.next_id AND sec.name='1'
  WHERE ranked.rn=1;
  IF (SELECT count(*) FROM _setup_assign)<>51 THEN RAISE EXCEPTION 'Promotion source count mismatch'; END IF;

  FOR r IN SELECT * FROM _setup_assign ORDER BY from_year,student_id LOOP
    result := public.promo_apply(school,r.from_year,target,jsonb_build_array(jsonb_build_object('student',r.student_id,'action','promote','section',r.to_section)));
    IF (result->>'done')::integer<>1 THEN RAISE EXCEPTION 'Promotion failed for student %',r.student_id; END IF;
    placed := placed+1;
  END LOOP;
  IF placed<>51 OR (SELECT count(*) FROM public.enrollments WHERE school_id=school AND year_id=target AND status='active')<>51 THEN
    RAISE EXCEPTION 'Target placement count mismatch';
  END IF;
  IF (SELECT count(*) FROM public.students WHERE school_id=school AND NOT is_synthetic)<>258 THEN
    RAISE EXCEPTION 'Original student count changed';
  END IF;
END
$setup$;