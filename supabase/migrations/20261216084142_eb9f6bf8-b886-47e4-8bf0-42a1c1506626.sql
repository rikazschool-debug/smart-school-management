DO $verified_setup$
DECLARE
  school constant uuid := 'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
  source_year constant uuid := 'ea65dcb3-2aa6-43a0-987e-89c585ec0aaf';
  target_year constant uuid := '7c8b1afe-ed01-46a8-b9c5-ce1d1ac79c05';
  source_tt constant uuid := 'b01d76b4-d2b2-4c12-b0cc-2a30aab72319';
  owner constant uuid := 'd3e704be-32b4-4cce-9b8b-7e459d143783';
  target_term uuid;
  new_tt uuid := gen_random_uuid();
  r record;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', owner::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner::text, 'role', 'authenticated')::text, true);

  IF NOT EXISTS (SELECT 1 FROM public.academic_years WHERE id=target_year AND school_id=school AND name='2027/2028' AND status='preparing') THEN
    RAISE EXCEPTION 'Verified target year is missing or not preparing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.timetables WHERE id=source_tt AND school_id=school AND year_id=source_year AND status='published' AND is_active) THEN
    RAISE EXCEPTION 'Verified source timetable is missing';
  END IF;
  IF EXISTS (SELECT 1 FROM public.courses WHERE school_id=school AND year_id=target_year)
     OR EXISTS (SELECT 1 FROM public.teacher_loads WHERE school_id=school AND year_id=target_year)
     OR EXISTS (SELECT 1 FROM public.timetables WHERE school_id=school AND year_id=target_year) THEN
    RAISE EXCEPTION 'Target academic setup already exists; refusing duplicate copy';
  END IF;
  SELECT id INTO target_term FROM public.terms WHERE school_id=school AND year_id=target_year AND name='الفصل الدراسي الأول' AND available;
  IF target_term IS NULL THEN RAISE EXCEPTION 'Target first term missing'; END IF;

  CREATE TEMP TABLE _verified_course_map(source_course uuid PRIMARY KEY, new_course uuid NOT NULL, target_section uuid NOT NULL) ON COMMIT DROP;
  INSERT INTO _verified_course_map(source_course,new_course,target_section)
  SELECT c.id,gen_random_uuid(),dst.id
  FROM public.courses c
  JOIN public.sections src ON src.id=c.section_id AND src.name='1'
  JOIN public.grades g ON g.id=src.grade_id
  JOIN public.subjects sub ON sub.id=c.subject_id AND sub.name='اللغة الانجليزية'
  JOIN public.sections dst ON dst.school_id=school AND dst.year_id=target_year AND dst.grade_id=g.id AND dst.name=src.name
  WHERE c.school_id=school AND c.year_id=source_year
    AND EXISTS (SELECT 1 FROM public.timetable_slots ts WHERE ts.timetable_id=source_tt AND ts.course_id=c.id);
  IF (SELECT count(*) FROM _verified_course_map)<>3 THEN RAISE EXCEPTION 'Expected three verified source courses'; END IF;

  INSERT INTO public.courses(id,school_id,year_id,term_id,subject_id,section_id,weekly_periods,daily_max,needs_double,room_kind,day_prefs)
  SELECT m.new_course,school,target_year,c.term_id,c.subject_id,m.target_section,c.weekly_periods,c.daily_max,c.needs_double,c.room_kind,c.day_prefs
  FROM _verified_course_map m JOIN public.courses c ON c.id=m.source_course;
  IF (SELECT count(*) FROM public.courses WHERE school_id=school AND year_id=target_year)<>3 THEN RAISE EXCEPTION 'Target course copy failed'; END IF;

  INSERT INTO public.teacher_loads(school_id,teacher_id,year_id,term_id,weekly_max,daily_max,note)
  SELECT school,teacher_id,target_year,NULL,weekly_max,daily_max,note FROM public.teacher_loads WHERE school_id=school AND year_id=source_year;
  IF (SELECT count(*) FROM public.teacher_loads WHERE school_id=school AND year_id=target_year)<>2 THEN RAISE EXCEPTION 'Expected two verified teacher loads'; END IF;

  CREATE TEMP TABLE _verified_assignments(new_id uuid PRIMARY KEY, course_id uuid NOT NULL, teacher_id uuid NOT NULL) ON COMMIT DROP;
  INSERT INTO _verified_assignments(new_id,course_id,teacher_id)
  SELECT gen_random_uuid(),m.new_course,a.teacher_id
  FROM _verified_course_map m
  JOIN LATERAL (
    SELECT ta.teacher_id FROM public.teacher_assignments ta
    WHERE ta.course_id=m.source_course AND ta.status='approved' AND ta.end_date IS NULL
    ORDER BY ta.created_at DESC LIMIT 1
  ) a ON true;
  IF (SELECT count(*) FROM _verified_assignments)<>3 THEN RAISE EXCEPTION 'Expected three live source assignments'; END IF;

  INSERT INTO public.teacher_assignments(id,school_id,course_id,teacher_id,start_date,status,note)
  SELECT new_id,school,course_id,teacher_id,DATE '2027-08-01','pending','نسخ تكليف موثق من العام الدراسي 1448/1449 إلى 2027/2028' FROM _verified_assignments;
  FOR r IN SELECT new_id FROM _verified_assignments LOOP
    PERFORM public.decide_assignment(r.new_id,true,'اعتماد مطابق لسجل المدرسة الفعلي للعام الجديد');
  END LOOP;
  IF (SELECT count(*) FROM public.teacher_assignments ta JOIN public.courses c ON c.id=ta.course_id WHERE c.school_id=school AND c.year_id=target_year AND ta.status='approved')<>3 THEN
    RAISE EXCEPTION 'Target assignment approval failed';
  END IF;

  INSERT INTO public.timetables(id,school_id,year_id,term_id,name,status,version,effective_from,created_by,kind,lineage,is_active)
  VALUES(new_tt,school,target_year,target_term,'الجدول الأساسي','draft',1,DATE '2027-08-01',owner,'basic',new_tt,false);

  INSERT INTO public.timetable_slots(school_id,timetable_id,day,period_id,course_id,section_id,teacher_id,room_id,pinned)
  SELECT school,new_tt,ts.day,ts.period_id,m.new_course,m.target_section,ts.teacher_id,ts.room_id,ts.pinned
  FROM public.timetable_slots ts JOIN _verified_course_map m ON m.source_course=ts.course_id
  WHERE ts.timetable_id=source_tt;
  IF (SELECT count(*) FROM public.timetable_slots WHERE timetable_id=new_tt)<>12 THEN RAISE EXCEPTION 'Expected twelve copied slots'; END IF;

  FOR r IN SELECT * FROM public.tt_validate(new_tt) LOOP
    RAISE EXCEPTION 'Copied timetable validation failed: % — %',r.code,r.message;
  END LOOP;

  IF (SELECT count(*) FROM public.timetable_slots WHERE timetable_id=source_tt)<>16
     OR (SELECT count(*) FROM public.courses WHERE school_id=school AND year_id=source_year)<>4 THEN
    RAISE EXCEPTION 'Source academic records changed';
  END IF;
  IF (SELECT count(*) FROM public.students WHERE school_id=school AND NOT is_synthetic)<>258
     OR (SELECT count(*) FROM public.enrollments WHERE school_id=school AND year_id=target_year AND status='active')<>51 THEN
    RAISE EXCEPTION 'Student or placement counts changed unexpectedly';
  END IF;
END
$verified_setup$;