DO $synthetic_academic_plan$
DECLARE
  school constant uuid := 'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
  target_year constant uuid := '7c8b1afe-ed01-46a8-b9c5-ce1d1ac79c05';
  owner constant uuid := 'd3e704be-32b4-4cce-9b8b-7e459d143783';
  english_teacher constant uuid := '4315ac23-448e-4989-bcbf-7af82bf15b05';
  r record;
  seq integer := 0;
  new_teacher uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', owner::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner::text, 'role', 'authenticated')::text, true);
  IF NOT EXISTS (SELECT 1 FROM public.academic_years WHERE id=target_year AND school_id=school AND status='preparing') THEN RAISE EXCEPTION 'Target year is not preparing'; END IF;
  IF (SELECT count(*) FROM public.sections WHERE school_id=school AND year_id=target_year)<>18
     OR (SELECT count(*) FROM public.enrollments WHERE school_id=school AND year_id=target_year AND status='active')<>246
     OR (SELECT count(*) FROM public.courses WHERE school_id=school AND year_id=target_year)<>3
     OR EXISTS (SELECT 1 FROM public.teachers WHERE school_id=school AND full_name LIKE 'معلمة تجريبية 2027/2028 - %') THEN
    RAISE EXCEPTION 'Unexpected baseline; refusing duplicate synthetic plan';
  END IF;

  CREATE TEMP TABLE _plan(stage_name text NOT NULL,subject_name text NOT NULL,weekly integer NOT NULL,sort integer NOT NULL,PRIMARY KEY(stage_name,subject_name)) ON COMMIT DROP;
  INSERT INTO _plan VALUES
    ('المرحلة الابتدائية','التربية الإسلامية',5,1),('المرحلة الابتدائية','اللغة العربية',7,2),('المرحلة الابتدائية','الرياضيات',5,3),('المرحلة الابتدائية','العلوم',3,4),('المرحلة الابتدائية','الاجتماعيات',2,5),('المرحلة الابتدائية','اللغة الانجليزية',3,6),('المرحلة الابتدائية','المهارات الرقمية',2,7),('المرحلة الابتدائية','التربية الفنية',2,8),('المرحلة الابتدائية','التربية البدنية',2,9),('المرحلة الابتدائية','النشاط المدرسي',4,10),
    ('المرحلة المتوسطة','التربية الإسلامية',4,1),('المرحلة المتوسطة','اللغة العربية',5,2),('المرحلة المتوسطة','الرياضيات',5,3),('المرحلة المتوسطة','العلوم',4,4),('المرحلة المتوسطة','الاجتماعيات',3,5),('المرحلة المتوسطة','اللغة الانجليزية',4,6),('المرحلة المتوسطة','المهارات الرقمية',2,7),('المرحلة المتوسطة','التربية الفنية',2,8),('المرحلة المتوسطة','التربية البدنية',2,9),('المرحلة المتوسطة','التفكير الناقد',2,10),('المرحلة المتوسطة','النشاط المدرسي',2,11);

  INSERT INTO public.subjects(school_id,name,code)
  SELECT DISTINCT ON (p.subject_name) school,p.subject_name,'SIM2027-'||upper(substr(md5(p.subject_name),1,10)) FROM _plan p
  WHERE NOT EXISTS (SELECT 1 FROM public.subjects s WHERE s.school_id=school AND s.name=p.subject_name)
  ORDER BY p.subject_name,p.stage_name;
  IF (SELECT count(*) FROM public.subjects WHERE school_id=school)<>11 THEN RAISE EXCEPTION 'Expected eleven school subjects'; END IF;

  INSERT INTO public.courses(school_id,year_id,term_id,subject_id,section_id,weekly_periods,daily_max,needs_double,room_kind,day_prefs)
  SELECT school,target_year,NULL,sub.id,sec.id,p.weekly,CASE WHEN p.weekly>5 THEN 2 ELSE 1 END,false,NULL,NULL
  FROM public.sections sec JOIN public.grades g ON g.id=sec.grade_id JOIN public.stages st ON st.id=g.stage_id
  JOIN _plan p ON p.stage_name=st.name JOIN public.subjects sub ON sub.school_id=school AND sub.name=p.subject_name
  WHERE sec.school_id=school AND sec.year_id=target_year
    AND NOT EXISTS (SELECT 1 FROM public.courses c WHERE c.school_id=school AND c.year_id=target_year AND c.section_id=sec.id AND c.subject_id=sub.id);
  IF (SELECT count(*) FROM public.courses WHERE school_id=school AND year_id=target_year)<>186 THEN RAISE EXCEPTION 'Expected 186 courses'; END IF;
  IF EXISTS (SELECT 1 FROM public.sections sec LEFT JOIN public.courses c ON c.section_id=sec.id WHERE sec.school_id=school AND sec.year_id=target_year GROUP BY sec.id HAVING coalesce(sum(c.weekly_periods),0)<>35) THEN RAISE EXCEPTION 'Every section must have 35 weekly periods'; END IF;

  CREATE TEMP TABLE _teacher_pool(stage_name text NOT NULL,subject_name text NOT NULL,seq integer NOT NULL,teacher_id uuid NOT NULL,PRIMARY KEY(stage_name,subject_name,seq)) ON COMMIT DROP;
  FOR r IN
    SELECT p.stage_name,p.subject_name,p.weekly,p.sort,gs.seq,
      (SELECT count(*) FROM public.sections sec JOIN public.grades g ON g.id=sec.grade_id JOIN public.stages st ON st.id=g.stage_id WHERE sec.school_id=school AND sec.year_id=target_year AND st.name=p.stage_name) AS section_count
    FROM _plan p CROSS JOIN LATERAL generate_series(1,greatest(1,ceil(((SELECT count(*) FROM public.sections sec JOIN public.grades g ON g.id=sec.grade_id JOIN public.stages st ON st.id=g.stage_id WHERE sec.school_id=school AND sec.year_id=target_year AND st.name=p.stage_name)*p.weekly)::numeric/30)::integer)) gs(seq)
    WHERE NOT (p.stage_name='المرحلة المتوسطة' AND p.subject_name='اللغة الانجليزية')
    ORDER BY p.stage_name,p.sort,gs.seq
  LOOP
    seq := seq+1;
    INSERT INTO public.teachers(school_id,full_name,specialization,status) VALUES(school,'معلمة تجريبية 2027/2028 - '||lpad(seq::text,2,'0'),r.subject_name||' — '||r.stage_name,'active') RETURNING id INTO new_teacher;
    INSERT INTO _teacher_pool VALUES(r.stage_name,r.subject_name,r.seq,new_teacher);
    INSERT INTO public.teacher_loads(school_id,teacher_id,year_id,term_id,weekly_max,daily_max,note) VALUES(school,new_teacher,target_year,NULL,30,7,'نصاب تجريبي لخطة 2027/2028');
  END LOOP;
  IF seq<>27 THEN RAISE EXCEPTION 'Expected 27 synthetic teachers, got %',seq; END IF;

  UPDATE public.teacher_loads SET weekly_max=24,daily_max=5,note=coalesce(nullif(note,'')||' — ','')||'خطة تجريبية: 24 حصة إنجليزية للمرحلة المتوسطة' WHERE school_id=school AND year_id=target_year AND teacher_id=english_teacher AND term_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Documented English teacher target load missing'; END IF;

  CREATE TEMP TABLE _assignment_plan(course_id uuid PRIMARY KEY,teacher_id uuid NOT NULL) ON COMMIT DROP;
  INSERT INTO _assignment_plan(course_id,teacher_id)
  SELECT c.id,english_teacher FROM public.courses c JOIN public.subjects sub ON sub.id=c.subject_id JOIN public.sections sec ON sec.id=c.section_id JOIN public.grades g ON g.id=sec.grade_id JOIN public.stages st ON st.id=g.stage_id
  WHERE c.school_id=school AND c.year_id=target_year AND st.name='المرحلة المتوسطة' AND sub.name='اللغة الانجليزية';
  WITH ranked AS (
    SELECT c.id,c.weekly_periods,p.stage_name,p.subject_name,
      row_number() OVER (PARTITION BY p.stage_name,p.subject_name ORDER BY g.sort_order,sec.name,sec.id) AS rn
    FROM public.courses c JOIN public.sections sec ON sec.id=c.section_id JOIN public.grades g ON g.id=sec.grade_id JOIN public.stages st ON st.id=g.stage_id
    JOIN public.subjects sub ON sub.id=c.subject_id JOIN _plan p ON p.stage_name=st.name AND p.subject_name=sub.name
    WHERE c.school_id=school AND c.year_id=target_year AND NOT (st.name='المرحلة المتوسطة' AND sub.name='اللغة الانجليزية')
  )
  INSERT INTO _assignment_plan(course_id,teacher_id)
  SELECT ranked.id,tp.teacher_id FROM ranked JOIN _teacher_pool tp ON tp.stage_name=ranked.stage_name AND tp.subject_name=ranked.subject_name AND tp.seq=floor((ranked.rn-1)/floor(30.0/ranked.weekly_periods))::integer+1;
  IF (SELECT count(*) FROM _assignment_plan)<>186 THEN RAISE EXCEPTION 'Assignment plan does not cover every course'; END IF;

  INSERT INTO public.teacher_assignments(school_id,course_id,teacher_id,start_date,status,note)
  SELECT school,ap.course_id,ap.teacher_id,DATE '2027-08-01','pending','تكليف تجريبي لخطة 2027/2028'
  FROM _assignment_plan ap WHERE NOT EXISTS (SELECT 1 FROM public.teacher_assignments ta WHERE ta.course_id=ap.course_id AND ta.status='approved');
  FOR r IN SELECT ta.id FROM public.teacher_assignments ta JOIN public.courses c ON c.id=ta.course_id WHERE c.school_id=school AND c.year_id=target_year AND ta.status='pending' LOOP
    PERFORM public.decide_assignment(r.id,true,'اعتماد خطة تجريبية للعام 2027/2028');
  END LOOP;
  IF (SELECT count(*) FROM public.courses c WHERE c.school_id=school AND c.year_id=target_year AND NOT EXISTS (SELECT 1 FROM public.teacher_assignments ta WHERE ta.course_id=c.id AND ta.status='approved'))<>0 THEN RAISE EXCEPTION 'A course lacks an approved assignment'; END IF;
  FOR r IN
    SELECT loads.teacher_id,loads.assigned,tl.weekly_max FROM (
      SELECT ta.teacher_id,sum(c.weekly_periods) AS assigned FROM public.teacher_assignments ta JOIN public.courses c ON c.id=ta.course_id WHERE c.school_id=school AND c.year_id=target_year AND ta.status='approved' GROUP BY ta.teacher_id
    ) loads JOIN public.teacher_loads tl ON tl.school_id=school AND tl.year_id=target_year AND tl.teacher_id=loads.teacher_id AND tl.term_id IS NULL
    WHERE loads.assigned>tl.weekly_max
  LOOP
    RAISE EXCEPTION 'Teacher % has assigned % above weekly max %',r.teacher_id,r.assigned,r.weekly_max;
  END LOOP;
  IF (SELECT count(*) FROM public.enrollments WHERE school_id=school AND year_id=target_year AND status='active')<>246
     OR (SELECT count(*) FROM public.sf_obligations WHERE school_id=school AND year_id=target_year)<>246
     OR (SELECT sum(amount) FROM public.sf_obligations WHERE school_id=school AND year_id=target_year)<>604500 THEN
    RAISE EXCEPTION 'Placements or obligations changed during academic planning';
  END IF;
END
$synthetic_academic_plan$;