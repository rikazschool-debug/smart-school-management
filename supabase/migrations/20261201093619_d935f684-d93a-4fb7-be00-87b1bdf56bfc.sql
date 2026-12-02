ALTER TABLE public.school_year_stages ADD COLUMN IF NOT EXISTS label text;
ALTER TABLE public.school_year_grades ADD COLUMN IF NOT EXISTS label text;
COMMENT ON COLUMN public.school_year_stages.label IS 'Name correction confined to this school/year when the stage definition is shared with other years.';
COMMENT ON COLUMN public.school_year_grades.label IS 'Name correction confined to this school/year when the grade definition is shared with other years.';

CREATE OR REPLACE FUNCTION public._academic_name_key(_n text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT translate(regexp_replace(trim(regexp_replace(trim(coalesce(_n,'')),'^المرحلة\s+','')),'\s+',' ','g'),'أإآ','ااا') $$;
REVOKE ALL ON FUNCTION public._academic_name_key(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._academic_name_key(text) TO service_role;

CREATE OR REPLACE FUNCTION public._ar_count(_n integer,_one text,_two text,_few text,_many text,_pre text DEFAULT '') RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE WHEN _n=1 THEN _one WHEN _n=2 THEN _two WHEN _n BETWEEN 3 AND 10 THEN _pre||_n||' '||_few ELSE _pre||_n||' '||_many END $$;
REVOKE ALL ON FUNCTION public._ar_count(integer,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._ar_count(integer,text,text,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.school_year_structure(_school uuid,_year uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM academic_years WHERE id=_year AND school_id=_school AND available) OR NOT year_allowed(_year) THEN RAISE EXCEPTION 'العام غير متاح لهذه المدرسة' USING errcode='42501'; END IF;
 RETURN jsonb_build_object(
  'stages',coalesce((SELECT jsonb_agg(to_jsonb(s)||jsonb_build_object('name',coalesce(x.label,s.name),'base_name',s.name) ORDER BY s.sort_order,coalesce(x.label,s.name)) FROM stages s JOIN school_year_stages x ON x.stage_id=s.id WHERE x.school_id=_school AND x.year_id=_year AND s.school_id=_school),'[]'::jsonb),
  'grades',coalesce((SELECT jsonb_agg(to_jsonb(g)||jsonb_build_object('name',coalesce(x.label,g.name),'base_name',g.name) ORDER BY s.sort_order,g.sort_order,coalesce(x.label,g.name)) FROM grades g JOIN stages s ON s.id=g.stage_id JOIN school_year_grades x ON x.grade_id=g.id JOIN school_year_stages ys ON ys.stage_id=s.id AND ys.year_id=x.year_id WHERE x.school_id=_school AND x.year_id=_year AND g.school_id=_school),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.school_year_structure(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_year_structure(uuid,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.school_year_structure_add(_school uuid,_year uuid,_kind text,_name text,_stage uuid DEFAULT NULL,_order integer DEFAULT 0) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid:=school_org(_school); n text:=regexp_replace(trim(_name),'\s+',' ','g'); sn text; i uuid; k integer; existing boolean; dup text;
BEGIN
 IF o IS NULL OR NOT is_org_owner(o) THEN RAISE EXCEPTION 'هذا الإجراء لمدير النظام فقط' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM schools WHERE id=_school AND kind='school') THEN RAISE EXCEPTION 'الفرع غير التعليمي لا يقبل هيكلًا أكاديميًا'; END IF;
 IF NOT EXISTS(SELECT 1 FROM academic_years WHERE id=_year AND school_id=_school AND available AND status<>'closed') THEN RAISE EXCEPTION 'اختر عامًا مفتوحًا لهذه المدرسة'; END IF;
 IF _kind NOT IN ('stage','grade') OR n IS NULL OR n='' OR length(n)>100 OR _order<0 THEN RAISE EXCEPTION 'بيانات الإضافة غير صالحة'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_year::text,0));
 IF _kind='grade' THEN SELECT s.name INTO sn FROM stages s JOIN school_year_stages x ON x.stage_id=s.id WHERE s.id=_stage AND x.school_id=_school AND x.year_id=_year; IF sn IS NULL THEN RAISE EXCEPTION 'المرحلة غير مهيأة في المدرسة والعام المحددين'; END IF; END IF;
 IF _kind='stage' THEN
  SELECT coalesce(x.label,s.name) INTO dup FROM school_year_stages x JOIN stages s ON s.id=x.stage_id WHERE x.year_id=_year AND x.school_id=_school AND _academic_name_key(coalesce(x.label,s.name))=_academic_name_key(n) LIMIT 1;
  IF dup IS NOT NULL THEN RAISE EXCEPTION 'المرحلة «%» مهيأة بالفعل في هذه المدرسة وهذا العام', dup USING errcode='23505'; END IF;
 ELSE
  SELECT coalesce(x.label,g.name) INTO dup FROM school_year_grades x JOIN grades g ON g.id=x.grade_id WHERE x.year_id=_year AND x.school_id=_school AND g.stage_id=_stage AND _academic_name_key(coalesce(x.label,g.name))=_academic_name_key(n) LIMIT 1;
  IF dup IS NOT NULL THEN RAISE EXCEPTION 'الصف «%» مهيأ بالفعل في هذه المرحلة وهذا العام', dup USING errcode='23505'; END IF;
 END IF;
 SELECT sort_order INTO k FROM (SELECT sort_order FROM academic_catalog WHERE kind=_kind AND name=n AND (_kind<>'grade' OR _academic_stage_key(stage)=_academic_stage_key(sn)) UNION ALL SELECT sort_order FROM org_academic_catalog WHERE org_id=o AND kind=_kind AND name=n AND (_kind<>'grade' OR _academic_stage_key(stage)=_academic_stage_key(sn))) c LIMIT 1;
 IF _kind='stage' THEN
  SELECT id INTO i FROM stages WHERE school_id=_school AND _academic_name_key(name)=_academic_name_key(n) ORDER BY (name=n) DESC, created_at LIMIT 1;
 ELSE
  SELECT id INTO i FROM grades WHERE stage_id=_stage AND school_id=_school AND _academic_name_key(name)=_academic_name_key(n) ORDER BY (name=n) DESC, created_at LIMIT 1;
 END IF;
 existing:=i IS NOT NULL;
 IF k IS NULL AND NOT existing THEN INSERT INTO org_academic_catalog(org_id,kind,name,stage,sort_order) VALUES(o,_kind,n,sn,_order); k:=_order; END IF;
 IF _kind='stage' THEN
  IF i IS NULL THEN INSERT INTO stages(school_id,name,sort_order) VALUES(_school,n,k) RETURNING id INTO i; END IF;
  INSERT INTO school_year_stages(school_id,year_id,stage_id,created_by) VALUES(_school,_year,i,auth.uid());
 ELSE
  IF i IS NULL THEN INSERT INTO grades(school_id,stage_id,name,sort_order) VALUES(_school,_stage,n,k) RETURNING id INTO i; END IF;
  INSERT INTO school_year_grades(school_id,year_id,grade_id,created_by) VALUES(_school,_year,i,auth.uid());
 END IF;
 PERFORM _access_audit(o,_school,'school_year_structure_add',auth.uid(),NULL,NULL,NULL,jsonb_build_object('year',_year,'kind',_kind,'id',i,'reused',existing),NULL);
 RETURN i;
END $$;
REVOKE ALL ON FUNCTION public.school_year_structure_add(uuid,uuid,text,text,uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_year_structure_add(uuid,uuid,text,text,uuid,integer) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.school_year_structure_rename(_school uuid,_year uuid,_kind text,_id uuid,_name text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid:=school_org(_school); n text:=regexp_replace(trim(coalesce(_name,'')),'\s+',' ','g'); old_name text; base text; st uuid; sn text; shared boolean; mode text;
BEGIN
 IF o IS NULL OR NOT is_org_owner(o) THEN RAISE EXCEPTION 'هذا الإجراء لمدير النظام فقط' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM academic_years y JOIN schools s ON s.id=y.school_id WHERE y.id=_year AND y.school_id=_school AND y.available AND y.status<>'closed' AND s.kind='school') THEN RAISE EXCEPTION 'اختر عامًا مفتوحًا لهذه المدرسة'; END IF;
 IF _kind NOT IN ('stage','grade') OR n='' OR length(n)>100 THEN RAISE EXCEPTION 'اكتب اسمًا صالحًا (حتى 100 حرف)'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_year::text,0));
 IF _kind='stage' THEN
  SELECT coalesce(x.label,s.name),s.name INTO old_name,base FROM school_year_stages x JOIN stages s ON s.id=x.stage_id WHERE x.school_id=_school AND x.year_id=_year AND x.stage_id=_id AND s.school_id=_school;
  IF base IS NULL THEN RAISE EXCEPTION 'المرحلة غير مهيأة في المدرسة والعام المحددين'; END IF;
  IF n=old_name THEN RETURN jsonb_build_object('mode','unchanged'); END IF;
  IF EXISTS(SELECT 1 FROM school_year_stages x JOIN stages s ON s.id=x.stage_id WHERE x.year_id=_year AND x.school_id=_school AND x.stage_id<>_id AND _academic_name_key(coalesce(x.label,s.name))=_academic_name_key(n)) THEN RAISE EXCEPTION 'توجد مرحلة بهذا الاسم في هذه المدرسة وهذا العام' USING errcode='23505'; END IF;
  shared:=EXISTS(SELECT 1 FROM school_year_stages WHERE stage_id=_id AND year_id<>_year)
   OR EXISTS(SELECT 1 FROM sections sc JOIN grades g ON g.id=sc.grade_id WHERE g.stage_id=_id AND sc.year_id<>_year)
   OR EXISTS(SELECT 1 FROM sf_prices p JOIN grades g ON g.id=p.grade_id WHERE g.stage_id=_id AND p.year_id<>_year);
  IF shared OR EXISTS(SELECT 1 FROM stages WHERE school_id=_school AND name=n AND id<>_id) THEN
   UPDATE school_year_stages SET label=NULLIF(n,base) WHERE year_id=_year AND stage_id=_id; mode:='year';
  ELSE
   INSERT INTO org_academic_catalog(org_id,kind,name,stage,sort_order) SELECT o,'grade',g.name,n,g.sort_order FROM grades g WHERE g.stage_id=_id AND NOT EXISTS(SELECT 1 FROM org_academic_catalog c WHERE c.org_id=o AND c.kind='grade' AND c.name=g.name AND _academic_stage_key(c.stage)=_academic_stage_key(n)) AND NOT EXISTS(SELECT 1 FROM academic_catalog c WHERE c.kind='grade' AND c.name=g.name AND _academic_stage_key(c.stage)=_academic_stage_key(n));
   UPDATE stages SET name=n WHERE id=_id; UPDATE school_year_stages SET label=NULL WHERE year_id=_year AND stage_id=_id; mode:='definition';
  END IF;
 ELSE
  SELECT coalesce(x.label,g.name),g.name,g.stage_id,s.name INTO old_name,base,st,sn FROM school_year_grades x JOIN grades g ON g.id=x.grade_id JOIN stages s ON s.id=g.stage_id JOIN school_year_stages ys ON ys.stage_id=s.id AND ys.year_id=x.year_id WHERE x.school_id=_school AND x.year_id=_year AND x.grade_id=_id AND g.school_id=_school;
  IF base IS NULL THEN RAISE EXCEPTION 'الصف غير مهيأ في المدرسة والعام المحددين'; END IF;
  IF n=old_name THEN RETURN jsonb_build_object('mode','unchanged'); END IF;
  IF EXISTS(SELECT 1 FROM school_year_grades x JOIN grades g ON g.id=x.grade_id WHERE x.year_id=_year AND x.school_id=_school AND g.stage_id=st AND x.grade_id<>_id AND _academic_name_key(coalesce(x.label,g.name))=_academic_name_key(n)) THEN RAISE EXCEPTION 'يوجد صف بهذا الاسم في هذه المرحلة وهذا العام' USING errcode='23505'; END IF;
  shared:=EXISTS(SELECT 1 FROM school_year_grades WHERE grade_id=_id AND year_id<>_year)
   OR EXISTS(SELECT 1 FROM sections WHERE grade_id=_id AND year_id<>_year)
   OR EXISTS(SELECT 1 FROM sf_prices WHERE grade_id=_id AND year_id<>_year)
   OR EXISTS(SELECT 1 FROM grade_plans WHERE grade_id=_id AND year_id<>_year);
  IF shared OR EXISTS(SELECT 1 FROM grades WHERE stage_id=st AND name=n AND id<>_id) THEN
   UPDATE school_year_grades SET label=NULLIF(n,base) WHERE year_id=_year AND grade_id=_id; mode:='year';
  ELSE
   IF NOT EXISTS(SELECT 1 FROM academic_catalog WHERE kind='grade' AND name=n AND _academic_stage_key(stage)=_academic_stage_key(sn)) AND NOT EXISTS(SELECT 1 FROM org_academic_catalog WHERE org_id=o AND kind='grade' AND name=n AND _academic_stage_key(stage)=_academic_stage_key(sn)) THEN
    INSERT INTO org_academic_catalog(org_id,kind,name,stage,sort_order) SELECT o,'grade',n,sn,g.sort_order FROM grades g WHERE g.id=_id;
   END IF;
   UPDATE grades SET name=n WHERE id=_id; UPDATE school_year_grades SET label=NULL WHERE year_id=_year AND grade_id=_id; mode:='definition';
  END IF;
 END IF;
 PERFORM _access_audit(o,_school,'school_year_structure_rename',auth.uid(),NULL,NULL,jsonb_build_object('year',_year,'kind',_kind,'id',_id,'name',old_name),jsonb_build_object('year',_year,'kind',_kind,'id',_id,'name',n,'mode',mode),NULL);
 RETURN jsonb_build_object('mode',mode);
END $$;
REVOKE ALL ON FUNCTION public.school_year_structure_rename(uuid,uuid,text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_year_structure_rename(uuid,uuid,text,uuid,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.school_year_structure_remove(_school uuid,_year uuid,_kind text,_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid:=school_org(_school); nm text; c integer;
BEGIN
 IF o IS NULL OR NOT is_org_owner(o) THEN RAISE EXCEPTION 'هذا الإجراء لمدير النظام فقط' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM academic_years y JOIN schools s ON s.id=y.school_id WHERE y.id=_year AND y.school_id=_school AND y.available AND y.status<>'closed' AND s.kind='school') THEN RAISE EXCEPTION 'اختر عامًا مفتوحًا لهذه المدرسة'; END IF;
 IF _kind NOT IN ('stage','grade') THEN RAISE EXCEPTION 'بيانات الإزالة غير صالحة'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_year::text,0));
 IF _kind='stage' THEN
  SELECT coalesce(x.label,s.name) INTO nm FROM school_year_stages x JOIN stages s ON s.id=x.stage_id WHERE x.school_id=_school AND x.year_id=_year AND x.stage_id=_id;
  IF nm IS NULL THEN RAISE EXCEPTION 'المرحلة غير مهيأة في المدرسة والعام المحددين'; END IF;
  SELECT count(*) INTO c FROM school_year_grades x JOIN grades g ON g.id=x.grade_id WHERE x.year_id=_year AND g.stage_id=_id;
  IF c>0 THEN RAISE EXCEPTION '%', 'هذه المرحلة تضم '||_ar_count(c,'صفًا واحدًا','صفّين','صفوف','صفًا') USING errcode='23503'; END IF;
  SELECT count(*) INTO c FROM sections sc JOIN grades g ON g.id=sc.grade_id WHERE sc.year_id=_year AND g.stage_id=_id;
  IF c>0 THEN RAISE EXCEPTION '%', 'هذه المرحلة مرتبطة '||_ar_count(c,'بشعبة واحدة','بشعبتين','شعب','شعبة','بـ') USING errcode='23503'; END IF;
  IF EXISTS(SELECT 1 FROM sv5_measures WHERE year_id=_year AND stage_id=_id) THEN RAISE EXCEPTION 'هذه المرحلة مرتبطة بمقاييس إشرافية في هذا العام' USING errcode='23503'; END IF;
  DELETE FROM school_year_stages WHERE year_id=_year AND stage_id=_id AND school_id=_school;
 ELSE
  SELECT coalesce(x.label,g.name) INTO nm FROM school_year_grades x JOIN grades g ON g.id=x.grade_id WHERE x.school_id=_school AND x.year_id=_year AND x.grade_id=_id;
  IF nm IS NULL THEN RAISE EXCEPTION 'الصف غير مهيأ في المدرسة والعام المحددين'; END IF;
  SELECT count(*) INTO c FROM sections WHERE year_id=_year AND grade_id=_id;
  IF c>0 THEN RAISE EXCEPTION '%', 'هذا الصف مرتبط '||_ar_count(c,'بشعبة واحدة','بشعبتين','شعب','شعبة','بـ') USING errcode='23503'; END IF;
  SELECT count(*) INTO c FROM sf_prices WHERE year_id=_year AND grade_id=_id;
  IF c>0 THEN RAISE EXCEPTION '%', 'هذا الصف ��رت��ط '||_ar_count(c,'بسعر رسوم واحد','بسعرَي رسوم','أسعار رسوم','سعر رسوم','بـ')||' في هذا العام' USING errcode='23503'; END IF;
  IF EXISTS(SELECT 1 FROM grade_plans WHERE year_id=_year AND grade_id=_id) THEN RAISE EXCEPTION 'هذا الصف مرتبط بخطط تقويم في هذا العام' USING errcode='23503'; END IF;
  IF EXISTS(SELECT 1 FROM sv5_measures WHERE year_id=_year AND grade_id=_id) THEN RAISE EXCEPTION 'هذا الصف مرتبط بمقاييس إشرافية في هذا العام' USING errcode='23503'; END IF;
  DELETE FROM school_year_grades WHERE year_id=_year AND grade_id=_id AND school_id=_school;
 END IF;
 PERFORM _access_audit(o,_school,'school_year_structure_remove',auth.uid(),NULL,NULL,jsonb_build_object('year',_year,'kind',_kind,'id',_id,'name',nm),NULL,NULL);
END $$;
REVOKE ALL ON FUNCTION public.school_year_structure_remove(uuid,uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_year_structure_remove(uuid,uuid,text,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.subject_save(_school uuid,_year uuid,_stage uuid,_grade uuid,_id uuid,_name text,_code text,_department uuid) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$
DECLARE i uuid; n text:=regexp_replace(trim(coalesce(_name,'')),'\s+',' ','g');
BEGIN
 IF n='' OR length(n)>150 THEN RAISE EXCEPTION 'اسم المقرر مطلوب'; END IF;
 IF NOT EXISTS(SELECT 1 FROM academic_years WHERE id=_year AND school_id=_school AND available) OR NOT year_allowed(_year) THEN RAISE EXCEPTION 'العام غير متاح لهذه المدرسة' USING errcode='42501'; END IF;
 IF _id IS NULL AND (_stage IS NULL OR _grade IS NULL) THEN RAISE EXCEPTION 'اختر المرحلة والصف من تهيئة المدرسة والعام'; END IF;
 IF _grade IS NOT NULL AND _stage IS NULL THEN RAISE EXCEPTION 'اختر المرحلة قبل الصف'; END IF;
 IF _stage IS NOT NULL AND NOT EXISTS(SELECT 1 FROM school_year_stages x JOIN stages s ON s.id=x.stage_id WHERE x.school_id=_school AND x.year_id=_year AND x.stage_id=_stage AND s.school_id=_school) THEN RAISE EXCEPTION 'المرحلة غير مهيأة في المدرسة والعام المحددين'; END IF;
 IF _grade IS NOT NULL AND NOT EXISTS(SELECT 1 FROM school_year_grades x JOIN grades g ON g.id=x.grade_id WHERE x.school_id=_school AND x.year_id=_year AND x.grade_id=_grade AND g.stage_id=_stage AND g.school_id=_school) THEN RAISE EXCEPTION 'الصف لا يتبع المرحلة المختارة في المدرسة والعام المحددين'; END IF;
 IF _department IS NOT NULL AND NOT EXISTS(SELECT 1 FROM departments WHERE id=_department AND school_id=_school) THEN RAISE EXCEPTION 'القسم لا يتبع هذه المدرسة'; END IF;
 IF _id IS NULL THEN
  INSERT INTO subjects(school_id,name,code,department_id) VALUES(_school,n,nullif(trim(coalesce(_code,'')),''),_department) RETURNING id INTO i;
 ELSE
  UPDATE subjects SET name=n,code=nullif(trim(coalesce(_code,'')),''),department_id=_department WHERE id=_id AND school_id=_school RETURNING id INTO i;
  IF i IS NULL THEN RAISE EXCEPTION 'المقرر غير موجود أو لا تملك صلاحية تعديله' USING errcode='42501'; END IF;
 END IF;
 RETURN i;
END $$;
COMMENT ON FUNCTION public.subject_save(uuid,uuid,uuid,uuid,uuid,text,text,uuid) IS 'SECURITY INVOKER: subjects RLS still decides who may write; validates the chosen stage/grade against the open school/year allocation. Stage/grade are not persisted.';
REVOKE ALL ON FUNCTION public.subject_save(uuid,uuid,uuid,uuid,uuid,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.subject_save(uuid,uuid,uuid,uuid,uuid,text,text,uuid) TO authenticated,service_role;