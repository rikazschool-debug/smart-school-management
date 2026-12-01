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
  IF EXISTS(SELECT 1 FROM school_year_stages x JOIN stages s ON s.id=x.stage_id WHERE x.year_id=_year AND x.school_id=_school AND x.stage_id<>_id AND _academic_name_key(coalesce(x.label,s.name))=_academic_name_key(n)) THEN RAISE EXCEPTION 'توجد مرحلة بهذا الاسم في هذه المدرسة وهذا الع��م' USING errcode='23505'; END IF;
  shared:=EXISTS(SELECT 1 FROM school_year_stages WHERE stage_id=_id AND year_id<>_year)
   OR EXISTS(SELECT 1 FROM sections sc JOIN grades g ON g.id=sc.grade_id WHERE g.stage_id=_id AND sc.year_id<>_year)
   OR EXISTS(SELECT 1 FROM sf_prices p JOIN grades g ON g.id=p.grade_id WHERE g.stage_id=_id AND p.year_id<>_year);
  IF shared OR EXISTS(SELECT 1 FROM stages WHERE school_id=_school AND name=n AND id<>_id) THEN
   UPDATE school_year_stages SET label=NULLIF(n,base) WHERE year_id=_year AND stage_id=_id; mode:='year';
  ELSE
   IF NOT EXISTS(SELECT 1 FROM academic_catalog WHERE kind='stage' AND name=n) AND NOT EXISTS(SELECT 1 FROM org_academic_catalog WHERE org_id=o AND kind='stage' AND name=n) THEN INSERT INTO org_academic_catalog(org_id,kind,name,stage,sort_order) SELECT o,'stage',n,NULL,sort_order FROM stages WHERE id=_id; END IF;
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
    IF NOT EXISTS(SELECT 1 FROM academic_catalog WHERE kind='stage' AND name=sn) AND NOT EXISTS(SELECT 1 FROM org_academic_catalog WHERE org_id=o AND kind='stage' AND name=sn) THEN INSERT INTO org_academic_catalog(org_id,kind,name,stage,sort_order) SELECT o,'stage',sn,NULL,sort_order FROM stages WHERE id=st; END IF;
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