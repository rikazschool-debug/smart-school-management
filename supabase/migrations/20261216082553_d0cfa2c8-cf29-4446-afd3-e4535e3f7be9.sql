DO $cleanup$
DECLARE
  n integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'd3e704be-32b4-4cce-9b8b-7e459d143783', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', 'd3e704be-32b4-4cce-9b8b-7e459d143783', 'role', 'authenticated')::text, true);
  CREATE TEMP TABLE _ay2728_students ON COMMIT DROP AS
    SELECT id FROM public.students
    WHERE school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'
      AND is_synthetic
      AND full_name LIKE 'طالبة تجريبية AY2728 - KG%-__';
  CREATE TEMP TABLE _ay2728_sections ON COMMIT DROP AS
    SELECT id FROM public.sections
    WHERE id IN ('2ae45e15-7e80-4183-850a-9719c0efbac5','b1d60717-b322-4e3d-9a30-7a117f11f7e2','d1c545d0-2a3d-4bca-af22-991af478ceac')
      AND school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'
      AND year_id='59b4d685-e7eb-4005-a695-476ae790bed6'
      AND name IN ('تجريبي KG1','تجريبي KG2','تجريبي KG3');
  CREATE TEMP TABLE _ay2728_courses ON COMMIT DROP AS
    SELECT c.id FROM public.courses c
    JOIN _ay2728_sections s ON s.id=c.section_id
    JOIN public.subjects sub ON sub.id=c.subject_id AND sub.code LIKE 'AY2728-KG-%';
  CREATE TEMP TABLE _ay2728_obligations ON COMMIT DROP AS
    SELECT o.id FROM public.sf_obligations o JOIN _ay2728_students s ON s.id=o.student_id;

  IF (SELECT count(*) FROM _ay2728_students)<>18 THEN RAISE EXCEPTION 'AY2728 student scope mismatch'; END IF;
  IF (SELECT count(*) FROM _ay2728_sections)<>3 THEN RAISE EXCEPTION 'AY2728 section scope mismatch'; END IF;
  IF (SELECT count(*) FROM _ay2728_courses)<>21 THEN RAISE EXCEPTION 'AY2728 course scope mismatch'; END IF;
  IF (SELECT count(*) FROM _ay2728_obligations)<>18 THEN RAISE EXCEPTION 'AY2728 obligation scope mismatch'; END IF;
  IF EXISTS (SELECT 1 FROM public.students s JOIN _ay2728_students x ON x.id=s.id WHERE s.csmart_no IS NOT NULL OR s.national_id IS NOT NULL OR s.user_id IS NOT NULL) THEN RAISE EXCEPTION 'AY2728 identity scope is not isolated'; END IF;
  IF EXISTS (SELECT 1 FROM public.enrollments e JOIN _ay2728_sections s ON s.id=e.section_id LEFT JOIN _ay2728_students x ON x.id=e.student_id WHERE x.id IS NULL) THEN RAISE EXCEPTION 'Non-AY2728 enrollment found'; END IF;
  IF (SELECT count(*) FROM public.enrollments e JOIN _ay2728_students s ON s.id=e.student_id)<>18 THEN RAISE EXCEPTION 'AY2728 enrollment scope mismatch'; END IF;
  IF (SELECT count(*) FROM public.teacher_assignments ta JOIN _ay2728_courses c ON c.id=ta.course_id)<>21 THEN RAISE EXCEPTION 'AY2728 assignment scope mismatch'; END IF;
  IF (SELECT count(*) FROM public.timetable_slots ts JOIN _ay2728_courses c ON c.id=ts.course_id)<>105 THEN RAISE EXCEPTION 'AY2728 slot scope mismatch'; END IF;
  IF EXISTS (SELECT 1 FROM public.timetable_slots ts JOIN _ay2728_courses c ON c.id=ts.course_id WHERE ts.timetable_id<>'2b065373-8d9c-46cc-85c4-9fea66bb8d38') THEN RAISE EXCEPTION 'AY2728 course used outside isolated timetable'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.timetables WHERE id='2b065373-8d9c-46cc-85c4-9fea66bb8d38' AND school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' AND year_id='59b4d685-e7eb-4005-a695-476ae790bed6' AND name='جدول رياض الأطفال التجريبي 2027/2028' AND status='draft') THEN RAISE EXCEPTION 'AY2728 timetable scope mismatch'; END IF;
  IF (SELECT count(*) FROM public.sf_events ev JOIN _ay2728_students s ON s.id=ev.student_id)<>18 THEN RAISE EXCEPTION 'AY2728 event scope mismatch'; END IF;
  IF EXISTS (SELECT 1 FROM public.sf_obligations o JOIN _ay2728_students s ON s.id=o.student_id WHERE o.status<>'pending' OR o.wafeq_id IS NOT NULL OR o.accounting_confirmed) THEN RAISE EXCEPTION 'AY2728 financial obligation is not isolated'; END IF;
  IF EXISTS (SELECT 1 FROM public.wf_student_refs w JOIN _ay2728_students s ON s.id=w.student_id) THEN RAISE EXCEPTION 'AY2728 Wafeq link found'; END IF;
  IF EXISTS (SELECT 1 FROM public.sf_collections c JOIN _ay2728_students s ON s.id=c.student_id) THEN RAISE EXCEPTION 'AY2728 collection found'; END IF;
  IF EXISTS (SELECT 1 FROM public.sf_allocations a JOIN _ay2728_obligations o ON o.id=a.obligation_id) OR EXISTS (SELECT 1 FROM public.sf_applied a JOIN _ay2728_obligations o ON o.id=a.obligation_id) OR EXISTS (SELECT 1 FROM public.sf_carries a JOIN _ay2728_obligations o ON o.id=a.obligation_id) OR EXISTS (SELECT 1 FROM public.sf_collection_return_lines a JOIN _ay2728_obligations o ON o.id=a.obligation_id) OR EXISTS (SELECT 1 FROM public.sf_credit_moves a JOIN _ay2728_obligations o ON o.id=a.source_obligation_id OR o.id=a.target_obligation_id) OR EXISTS (SELECT 1 FROM public.bank_receipt_allocations a JOIN _ay2728_obligations o ON o.id=a.obligation_id) OR EXISTS (SELECT 1 FROM public.bank_transfer_claim_allocations a JOIN _ay2728_obligations o ON o.id=a.obligation_id) OR EXISTS (SELECT 1 FROM public.pg_requests a JOIN _ay2728_obligations o ON o.id=a.obligation_id) THEN RAISE EXCEPTION 'AY2728 financial dependency found'; END IF;

  ALTER TABLE public.sf_events DISABLE TRIGGER sf_events_immutable;
  DELETE FROM public.sf_events ev USING _ay2728_students s WHERE s.id=ev.student_id;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>18 THEN RAISE EXCEPTION 'AY2728 event delete mismatch'; END IF;
  ALTER TABLE public.sf_events ENABLE TRIGGER sf_events_immutable;

  DELETE FROM public.timetable_slots ts USING _ay2728_courses c WHERE c.id=ts.course_id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>105 THEN RAISE EXCEPTION 'AY2728 slot delete mismatch'; END IF;
  DELETE FROM public.teacher_assignments ta USING _ay2728_courses c WHERE c.id=ta.course_id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>21 THEN RAISE EXCEPTION 'AY2728 assignment delete mismatch'; END IF;
  DELETE FROM public.courses c USING _ay2728_courses x WHERE x.id=c.id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>21 THEN RAISE EXCEPTION 'AY2728 course delete mismatch'; END IF;
  DELETE FROM public.subjects WHERE school_id='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427' AND code LIKE 'AY2728-KG-%';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>7 THEN RAISE EXCEPTION 'AY2728 subject delete mismatch'; END IF;
  DELETE FROM public.timetables WHERE id='2b065373-8d9c-46cc-85c4-9fea66bb8d38';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'AY2728 timetable delete mismatch'; END IF;
  DELETE FROM public.section_rooms sr USING _ay2728_sections s WHERE s.id=sr.section_id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>3 THEN RAISE EXCEPTION 'AY2728 section room delete mismatch'; END IF;
  DELETE FROM public.rooms WHERE id IN ('5c9869a3-84e4-45ed-91eb-20bc352fee7f','d6d778a0-9215-41ff-baa6-fe6224e7072a','6b1a7438-be11-439e-8a0f-746054a8c69f') AND name LIKE 'قاعة تجريبية AY2728 - KG_';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>3 THEN RAISE EXCEPTION 'AY2728 room delete mismatch'; END IF;
  DELETE FROM public.sf_obligations o USING _ay2728_obligations x WHERE x.id=o.id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>18 THEN RAISE EXCEPTION 'AY2728 obligation delete mismatch'; END IF;
  DELETE FROM public.enrollments e USING _ay2728_students s WHERE s.id=e.student_id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>18 THEN RAISE EXCEPTION 'AY2728 enrollment delete mismatch'; END IF;
  DELETE FROM public.students s USING _ay2728_students x WHERE x.id=s.id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>18 THEN RAISE EXCEPTION 'AY2728 student delete mismatch'; END IF;
  IF (SELECT count(*) FROM public.sf_price_versions WHERE price_id IN ('286386f3-397f-474c-9bd9-f4ce257b75e7','2e0025f6-fb0b-4c31-87fb-9d3145a723a6','bc22bc47-2b36-40c7-8515-d1fd4b629eb0') AND data->>'notes'='بيانات اختبار AY2728 لرياض الأطفال')<>3 THEN RAISE EXCEPTION 'AY2728 price version scope mismatch'; END IF;
  ALTER TABLE public.sf_price_versions DISABLE TRIGGER sf_price_versions_immutable;
  DELETE FROM public.sf_price_versions WHERE price_id IN ('286386f3-397f-474c-9bd9-f4ce257b75e7','2e0025f6-fb0b-4c31-87fb-9d3145a723a6','bc22bc47-2b36-40c7-8515-d1fd4b629eb0') AND data->>'notes'='بيانات اختبار AY2728 لرياض الأطفال';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>3 THEN RAISE EXCEPTION 'AY2728 price version delete mismatch'; END IF;
  ALTER TABLE public.sf_price_versions ENABLE TRIGGER sf_price_versions_immutable;
  DELETE FROM public.sf_prices WHERE id IN ('286386f3-397f-474c-9bd9-f4ce257b75e7','2e0025f6-fb0b-4c31-87fb-9d3145a723a6','bc22bc47-2b36-40c7-8515-d1fd4b629eb0') AND notes='بيانات اختبار AY2728 لرياض الأطفال';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>3 THEN RAISE EXCEPTION 'AY2728 price delete mismatch'; END IF;
  DELETE FROM public.sections s USING _ay2728_sections x WHERE x.id=s.id;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>3 THEN RAISE EXCEPTION 'AY2728 section delete mismatch'; END IF;
END
$cleanup$;