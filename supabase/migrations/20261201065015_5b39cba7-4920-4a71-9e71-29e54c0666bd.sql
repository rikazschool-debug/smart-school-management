ALTER TABLE public.promo_items ADD COLUMN receiving_school_id uuid REFERENCES public.schools(id), ADD COLUMN receiving_year_id uuid REFERENCES public.academic_years(id);
CREATE FUNCTION public.promo_receiving_options(_school uuid,_from_year uuid,_to_year uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid:=school_org(_school); yn text;
BEGIN
 IF auth.uid() IS NULL OR NOT can_place_students(_school) OR NOT year_allowed(_from_year) OR NOT year_writable(_to_year) THEN RAISE EXCEPTION 'ليست لديك صلاحية التسكين' USING ERRCODE='42501'; END IF;
 SELECT name INTO yn FROM academic_years WHERE id=_to_year AND school_id=_school AND status<>'closed';
 IF yn IS NULL OR NOT EXISTS(SELECT 1 FROM academic_years WHERE id=_from_year AND school_id=_school) THEN RAISE EXCEPTION 'عام غير صالح'; END IF;
 RETURN coalesce((WITH source AS (
  SELECT DISTINCT sec.grade_id,g.name grade_name,g.sort_order grade_order,st.name stage_name,st.sort_order stage_order FROM enrollments e JOIN sections sec ON sec.id=e.section_id JOIN grades g ON g.id=sec.grade_id JOIN stages st ON st.id=g.stage_id WHERE e.year_id=_from_year AND e.school_id=_school
 ), catalog AS (
  SELECT DISTINCT st.name stage_name,g.name grade_name,coalesce(st.sort_order,0) stage_order,coalesce(g.sort_order,0) grade_order FROM grades g JOIN stages st ON st.id=g.stage_id JOIN schools s ON s.id=g.school_id WHERE s.org_id=o AND s.kind='school' AND s.is_active AND g.available AND st.available
 ), nexts AS (
  SELECT src.grade_id source_grade_id,n.* FROM source src CROSS JOIN LATERAL (SELECT c.* FROM catalog c WHERE (c.stage_order,c.grade_order,c.stage_name,c.grade_name)>(coalesce(src.stage_order,0),coalesce(src.grade_order,0),src.stage_name,src.grade_name) ORDER BY c.stage_order,c.grade_order,c.stage_name,c.grade_name LIMIT 1) n
 ) SELECT jsonb_agg(jsonb_build_object('source_grade_id',n.source_grade_id,'school',s.id,'school_name',s.name,'year',y.id,'grade',g.id,'grade_name',st.name||' / '||g.name,'sections',coalesce((SELECT jsonb_agg(jsonb_build_object('id',se.id,'name',se.name,'capacity',se.capacity,'count',(SELECT count(*) FROM enrollments en WHERE en.section_id=se.id AND en.status='active'))) FROM sections se WHERE se.year_id=y.id AND se.grade_id=g.id),'[]'::jsonb))) FROM nexts n JOIN stages st ON st.name=n.stage_name JOIN grades g ON g.stage_id=st.id AND g.name=n.grade_name JOIN schools s ON s.id=g.school_id JOIN academic_years y ON y.school_id=s.id AND y.name=yn WHERE s.org_id=o AND s.id<>_school AND s.kind='school' AND s.is_active AND g.available AND st.available AND y.status<>'closed' AND can_place_students(s.id) AND year_writable(y.id) AND _grade_offered(y.id,g.id)), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.promo_receiving_options(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.promo_receiving_options(uuid,uuid,uuid) TO authenticated,service_role;
CREATE FUNCTION public._promo_receiving_finalize(_year uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pi promo_items; st students; y academic_years; sec sections;
BEGIN
 FOR pi IN SELECT * FROM promo_items WHERE to_year_id=_year AND receiving_school_id IS NOT NULL AND to_enrollment_id IS NULL FOR UPDATE LOOP
  SELECT * INTO st FROM students WHERE id=pi.student_id FOR UPDATE;
  SELECT * INTO y FROM academic_years WHERE id=pi.receiving_year_id;
  IF st.status IN ('withdrawn','graduated','transferred') OR EXISTS(SELECT 1 FROM student_withdrawals WHERE enrollment_id=pi.from_enrollment_id) THEN RAISE EXCEPTION 'الطالب لم يعد متاحًا للنقل'; END IF;
  IF NOT can_place_students(pi.school_id) OR NOT can_place_students(pi.receiving_school_id) OR NOT year_writable(y.id) OR y.status='closed' OR NOT _grade_offered(y.id,pi.to_grade_id) OR NOT EXISTS(SELECT 1 FROM schools WHERE id=pi.receiving_school_id AND is_active AND kind='school' AND org_id=school_org(pi.school_id)) THEN RAISE EXCEPTION 'المدرسة المستقبلة أو الصلاحية لم تعد متاحة' USING ERRCODE='42501'; END IF;
  SELECT * INTO sec FROM sections WHERE id=pi.to_section_id AND school_id=pi.receiving_school_id AND year_id=y.id AND grade_id=pi.to_grade_id;
  IF sec.id IS NULL THEN RAISE EXCEPTION 'شعبة الاستقبال غير متاحة'; END IF;
  UPDATE enrollments SET status='ended',end_date=greatest(start_date,school_today()) WHERE id=pi.from_enrollment_id AND status='active';
  UPDATE students SET school_id=pi.receiving_school_id WHERE id=st.id;
  INSERT INTO enrollments(school_id,student_id,section_id,year_id,start_date,status) VALUES(pi.receiving_school_id,st.id,sec.id,y.id,greatest(school_today(),y.start_date),'active') RETURNING id INTO pi.to_enrollment_id;
  UPDATE promo_items SET to_enrollment_id=pi.to_enrollment_id WHERE id=pi.id;
  PERFORM _access_audit(school_org(pi.school_id),pi.school_id,'promo_transfer_complete',st.user_id,null,null,jsonb_build_object('school',pi.school_id),jsonb_build_object('student',st.id,'school',pi.receiving_school_id,'year',y.id,'enrollment',pi.to_enrollment_id),'اعتماد انتقال العام');
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._promo_receiving_finalize(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._promo_receiving_finalize(uuid) TO service_role;
CREATE FUNCTION public._promo_receiving_approve_trg() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NEW.is_current AND NOT OLD.is_current THEN PERFORM _promo_receiving_finalize(NEW.id); END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public._promo_receiving_approve_trg() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._promo_receiving_approve_trg() TO service_role;
CREATE TRIGGER promo_receiving_approve AFTER UPDATE OF is_current ON public.academic_years FOR EACH ROW EXECUTE FUNCTION public._promo_receiving_approve_trg();
CREATE FUNCTION public.promo_apply_with_transfers(_school uuid,_from_year uuid,_to_year uuid,_items jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE opts jsonb; it jsonb; opt jsonb; st students; en enrollments; regular jsonb; result jsonb; n integer:=0; skipped jsonb:='[]';
BEGIN
 opts:=promo_receiving_options(_school,_from_year,_to_year);
 IF jsonb_typeof(_items)<>'array' OR jsonb_array_length(_items)>1000 THEN RAISE EXCEPTION 'دفعة غير صالحة'; END IF;
 SELECT coalesce(jsonb_agg(x),'[]') INTO regular FROM jsonb_array_elements(_items) x WHERE nullif(x->>'receiving_school','') IS NULL;
 result:=promo_apply(_school,_from_year,_to_year,regular);
 FOR it IN SELECT x FROM jsonb_array_elements(_items) x WHERE nullif(x->>'receiving_school','') IS NOT NULL LOOP
  SELECT * INTO st FROM students WHERE id=(it->>'student')::uuid AND school_id=_school FOR UPDATE;
  IF st.id IS NULL THEN RAISE EXCEPTION 'طالب خارج المدرسة'; END IF;
  SELECT * INTO en FROM enrollments WHERE student_id=st.id AND year_id=_from_year ORDER BY (status='active') DESC,created_at DESC LIMIT 1 FOR UPDATE;
  IF en.id IS NULL THEN RAISE EXCEPTION 'لا يوجد قيد مصدر'; END IF;
  IF st.status IN ('withdrawn','graduated','transferred') OR EXISTS(SELECT 1 FROM student_withdrawals WHERE enrollment_id=en.id) OR EXISTS(SELECT 1 FROM promo_items WHERE student_id=st.id AND to_year_id=_to_year) THEN skipped:=skipped||jsonb_build_object('student',st.id,'reason','unavailable'); CONTINUE; END IF;
  IF it->>'action'<>'promote' THEN RAISE EXCEPTION 'النقل للصف ال��ال�� فقط'; END IF;
  IF EXISTS(SELECT 1 FROM sections se WHERE se.id=en.section_id AND _grade_offered(_to_year,_promo_next_grade(_school,se.grade_id))) THEN RAISE EXCEPTION 'الصف التالي متاح في المدرسة الحالية'; END IF;
  SELECT x INTO opt FROM jsonb_array_elements(opts) x WHERE (x->>'school')::uuid=(it->>'receiving_school')::uuid AND (x->>'source_grade_id')::uuid=(SELECT grade_id FROM sections WHERE id=en.section_id) LIMIT 1;
  IF opt IS NULL OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(opt->'sections') x WHERE x->>'id'=it->>'section') THEN RAISE EXCEPTION 'اختر مدرسة وشعبة استقبال متاحتين'; END IF;
  INSERT INTO promo_items(school_id,student_id,from_year_id,to_year_id,from_enrollment_id,action,to_grade_id,to_section_id,decided_by,receiving_school_id,receiving_year_id) VALUES(_school,st.id,_from_year,_to_year,en.id,'promote',(opt->>'grade')::uuid,(it->>'section')::uuid,auth.uid(),(opt->>'school')::uuid,(opt->>'year')::uuid);
  n:=n+1;
  PERFORM _access_audit(school_org(_school),_school,'promo_transfer_prepare',st.user_id,null,null,null,jsonb_build_object('student',st.id,'school',opt->>'school','year',opt->>'year'),'تجهيز انتقال العام');
 END LOOP;
 IF EXISTS(SELECT 1 FROM academic_years WHERE id=_to_year AND is_current) THEN PERFORM _promo_receiving_finalize(_to_year); END IF;
 RETURN jsonb_build_object('done',coalesce((result->>'done')::integer,0)+n,'skipped',coalesce(result->'skipped','[]')||skipped);
END $$;
REVOKE ALL ON FUNCTION public.promo_apply_with_transfers(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.promo_apply_with_transfers(uuid,uuid,uuid,jsonb) TO authenticated,service_role;