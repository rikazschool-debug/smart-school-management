DO $fictional_setup$
DECLARE
  school constant uuid := 'aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427';
  target_year constant uuid := '7c8b1afe-ed01-46a8-b9c5-ce1d1ac79c05';
  owner constant uuid := 'd3e704be-32b4-4cce-9b8b-7e459d143783';
  first_term constant uuid := 'c13e9d6b-649b-4b0f-85d5-bd03864c54f7';
  r record;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', owner::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner::text, 'role', 'authenticated')::text, true);
  IF NOT EXISTS (SELECT 1 FROM public.academic_years WHERE id=target_year AND school_id=school AND status='preparing') THEN
    RAISE EXCEPTION 'Target year is not preparing';
  END IF;
  IF (SELECT count(*) FROM public.sections WHERE school_id=school AND year_id=target_year)<>9
     OR EXISTS (SELECT 1 FROM public.sections WHERE school_id=school AND year_id=target_year AND name='2') THEN
    RAISE EXCEPTION 'Unexpected section state; refusing duplicate setup';
  END IF;
  IF (SELECT count(*) FROM public.enrollments WHERE school_id=school AND year_id=target_year AND status='active')<>51
     OR (SELECT count(*) FROM public.sf_obligations WHERE school_id=school AND year_id=target_year)<>51
     OR (SELECT sum(amount) FROM public.sf_obligations WHERE school_id=school AND year_id=target_year)<>397500 THEN
    RAISE EXCEPTION 'Existing placements or obligations differ from the verified baseline';
  END IF;

  INSERT INTO public.sections(school_id,grade_id,year_id,name,capacity,term_id)
  SELECT school,grade_id,target_year,'2',30,first_term FROM public.school_year_grades WHERE school_id=school AND year_id=target_year;
  IF (SELECT count(*) FROM public.sections WHERE school_id=school AND year_id=target_year AND name='2')<>9 THEN
    RAISE EXCEPTION 'Nine second sections were not created';
  END IF;

  FOR r IN
    SELECT p.id,p.grade_id,p.transport_type,st.name AS stage_name,coalesce(p.notes,'') AS old_notes
    FROM public.sf_prices p JOIN public.grades g ON g.id=p.grade_id JOIN public.stages st ON st.id=g.stage_id
    WHERE p.school_id=school AND p.year_id=target_year AND p.kind='tuition' AND p.status='approved'
  LOOP
    PERFORM public.sf_setup_save(school,'price',jsonb_build_object(
      'id',r.id,'year_id',target_year,'kind','tuition','grade_id',r.grade_id,'transport_type',r.transport_type,
      'term1',CASE WHEN r.stage_name='المرحلة الابتدائية' THEN 1000 ELSE 1200 END,
      'term2',CASE WHEN r.stage_name='المرحلة الابتدائية' THEN 1000 ELSE 1200 END,
      'status','approved','notes',nullif(r.old_notes||' — ','')||'رسوم تجريبية وهمية بطلب مدير النظام للعام 2027/2028'
    ));
  END LOOP;
  IF (SELECT count(*) FROM public.sf_prices p JOIN public.grades g ON g.id=p.grade_id JOIN public.stages st ON st.id=g.stage_id
      WHERE p.school_id=school AND p.year_id=target_year AND p.kind='tuition' AND p.status='approved'
        AND ((st.name='المرحلة الابتدائية' AND (p.term1<>1000 OR p.term2<>1000)) OR (st.name='المرحلة المتوسطة' AND (p.term1<>1200 OR p.term2<>1200))))<>0 THEN
    RAISE EXCEPTION 'Fictional tuition amounts were not saved exactly';
  END IF;

  IF (SELECT count(*) FROM public.enrollments WHERE school_id=school AND year_id=target_year AND status='active')<>51
     OR (SELECT count(*) FROM public.sf_obligations WHERE school_id=school AND year_id=target_year)<>51
     OR (SELECT sum(amount) FROM public.sf_obligations WHERE school_id=school AND year_id=target_year)<>397500 THEN
    RAISE EXCEPTION 'Existing placements or obligations changed';
  END IF;
  IF (SELECT count(*) FROM public.students WHERE school_id=school AND NOT is_synthetic)<>258
     OR (SELECT count(*) FROM public.courses WHERE school_id=school AND year_id=target_year)<>3
     OR (SELECT count(*) FROM public.timetable_slots ts JOIN public.timetables tt ON tt.id=ts.timetable_id WHERE tt.school_id=school AND tt.year_id=target_year)<>12 THEN
    RAISE EXCEPTION 'Unrelated student or timetable data changed';
  END IF;
END
$fictional_setup$;