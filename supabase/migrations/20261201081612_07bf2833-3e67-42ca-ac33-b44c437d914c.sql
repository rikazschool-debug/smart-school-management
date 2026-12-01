CREATE TABLE public.school_year_stages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
 year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE, stage_id uuid NOT NULL REFERENCES public.stages(id) ON DELETE CASCADE,
 created_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(year_id,stage_id)
);
GRANT SELECT ON public.school_year_stages TO authenticated;
GRANT ALL ON public.school_year_stages TO service_role;
ALTER TABLE public.school_year_stages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "School members read year stages" ON public.school_year_stages FOR SELECT TO authenticated USING (is_school_member(school_id) AND year_allowed(year_id));
CREATE INDEX school_year_stages_school_idx ON public.school_year_stages(school_id);
CREATE FUNCTION public._sys_updated() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public._sys_updated() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._sys_updated() TO service_role;
CREATE TRIGGER sys_updated BEFORE UPDATE ON public.school_year_stages FOR EACH ROW EXECUTE FUNCTION public._sys_updated();
-- Snapshot legacy implicit allocations once. Existing links and definition IDs remain unchanged.
INSERT INTO public.school_year_grades(school_id,year_id,grade_id)
SELECT y.school_id,y.id,g.id FROM public.academic_years y JOIN public.grades g ON g.school_id=y.school_id AND g.available
WHERE y.available AND NOT EXISTS(SELECT 1 FROM public.school_year_grades x WHERE x.year_id=y.id);
INSERT INTO public.school_year_grades(school_id,year_id,grade_id)
SELECT DISTINCT s.school_id,s.year_id,s.grade_id FROM public.sections s ON CONFLICT(year_id,grade_id) DO NOTHING;
INSERT INTO public.school_year_stages(school_id,year_id,stage_id)
SELECT DISTINCT x.school_id,x.year_id,g.stage_id FROM public.school_year_grades x JOIN public.grades g ON g.id=x.grade_id ON CONFLICT(year_id,stage_id) DO NOTHING;
INSERT INTO public.school_year_stages(school_id,year_id,stage_id)
SELECT y.school_id,y.id,s.id FROM public.academic_years y JOIN public.stages s ON s.school_id=y.school_id AND s.available WHERE y.available ON CONFLICT(year_id,stage_id) DO NOTHING;
CREATE OR REPLACE FUNCTION public._grade_offered(_year uuid,_grade uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM school_year_grades x JOIN grades g ON g.id=x.grade_id WHERE x.year_id=_year AND x.grade_id=_grade AND g.school_id=x.school_id AND EXISTS(SELECT 1 FROM academic_years y WHERE y.id=x.year_id AND y.school_id=x.school_id)) $$;
CREATE FUNCTION public.school_year_structure(_school uuid,_year uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM academic_years WHERE id=_year AND school_id=_school AND available) OR NOT year_allowed(_year) THEN RAISE EXCEPTION 'العام غير متاح لهذه المدرسة' USING errcode='42501'; END IF;
 RETURN jsonb_build_object('stages',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.sort_order,s.name) FROM stages s JOIN school_year_stages x ON x.stage_id=s.id WHERE x.school_id=_school AND x.year_id=_year AND s.school_id=_school),'[]'::jsonb),'grades',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY s.sort_order,g.sort_order,g.name) FROM grades g JOIN stages s ON s.id=g.stage_id JOIN school_year_grades x ON x.grade_id=g.id JOIN school_year_stages ys ON ys.stage_id=s.id AND ys.year_id=x.year_id WHERE x.school_id=_school AND x.year_id=_year AND g.school_id=_school),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.school_year_structure(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_year_structure(uuid,uuid) TO authenticated,service_role;
CREATE FUNCTION public.school_year_structure_add(_school uuid,_year uuid,_kind text,_name text,_stage uuid DEFAULT NULL,_order integer DEFAULT 0) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid:=school_org(_school); n text:=regexp_replace(trim(_name),'\s+',' ','g'); sn text; i uuid; k integer; existing boolean;
BEGIN
 IF o IS NULL OR NOT is_org_owner(o) THEN RAISE EXCEPTION 'هذا الإجراء لمدير النظام فقط' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM schools WHERE id=_school AND kind='school') THEN RAISE EXCEPTION 'الفرع غير التعليمي لا يقبل هيكلًا أكاديميًا'; END IF;
 IF NOT EXISTS(SELECT 1 FROM academic_years WHERE id=_year AND school_id=_school AND available AND status<>'closed') THEN RAISE EXCEPTION 'اختر عامًا مفتوحًا لهذه المدرسة'; END IF;
 IF _kind NOT IN ('stage','grade') OR n IS NULL OR n='' OR length(n)>100 OR _order<0 THEN RAISE EXCEPTION 'بيانات الإضافة غير صالحة'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_year::text,0));
 IF _kind='grade' THEN SELECT s.name INTO sn FROM stages s JOIN school_year_stages x ON x.stage_id=s.id WHERE s.id=_stage AND x.school_id=_school AND x.year_id=_year; IF sn IS NULL THEN RAISE EXCEPTION 'المرحلة غير مهيأة في المدرسة والعام المحددين'; END IF; END IF;
 SELECT sort_order INTO k FROM (SELECT sort_order FROM academic_catalog WHERE kind=_kind AND name=n AND (_kind<>'grade' OR _academic_stage_key(stage)=_academic_stage_key(sn)) UNION ALL SELECT sort_order FROM org_academic_catalog WHERE org_id=o AND kind=_kind AND name=n AND (_kind<>'grade' OR _academic_stage_key(stage)=_academic_stage_key(sn))) c LIMIT 1;
 IF k IS NULL THEN INSERT INTO org_academic_catalog(org_id,kind,name,stage,sort_order) VALUES(o,_kind,n,sn,_order); k:=_order; END IF;
 IF _kind='stage' THEN
  SELECT id INTO i FROM stages WHERE school_id=_school AND name=n;
  existing:=i IS NOT NULL;
  IF i IS NULL THEN INSERT INTO stages(school_id,name,sort_order) VALUES(_school,n,k) RETURNING id INTO i; END IF;
  IF EXISTS(SELECT 1 FROM school_year_stages WHERE year_id=_year AND stage_id=i) THEN RAISE EXCEPTION 'المرحلة موجودة في هذه الم��رس�� وهذا العام' USING errcode='23505'; END IF;
  INSERT INTO school_year_stages(school_id,year_id,stage_id,created_by) VALUES(_school,_year,i,auth.uid());
 ELSE
  SELECT id INTO i FROM grades WHERE stage_id=_stage AND name=n AND school_id=_school;
  existing:=i IS NOT NULL;
  IF i IS NULL THEN INSERT INTO grades(school_id,stage_id,name,sort_order) VALUES(_school,_stage,n,k) RETURNING id INTO i; END IF;
  IF EXISTS(SELECT 1 FROM school_year_grades WHERE year_id=_year AND grade_id=i) THEN RAISE EXCEPTION 'الصف موجود في هذه المدرسة وهذا العام' USING errcode='23505'; END IF;
  INSERT INTO school_year_grades(school_id,year_id,grade_id,created_by) VALUES(_school,_year,i,auth.uid());
 END IF;
 PERFORM _access_audit(o,_school,'school_year_structure_add',auth.uid(),NULL,NULL,NULL,jsonb_build_object('year',_year,'kind',_kind,'id',i,'reused',existing),NULL);
 RETURN i;
END $$;
REVOKE ALL ON FUNCTION public.school_year_structure_add(uuid,uuid,text,text,uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_year_structure_add(uuid,uuid,text,text,uuid,integer) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.school_year_grades_set(_school uuid,_year uuid,_grades uuid[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid:=school_org(_school); before_rows jsonb; n integer;
BEGIN
 IF o IS NULL OR NOT is_org_owner(o) THEN RAISE EXCEPTION 'هذا الإجراء لمدير النظام فقط' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM academic_years y JOIN schools s ON s.id=y.school_id WHERE y.id=_year AND y.school_id=_school AND y.available AND y.status<>'closed' AND s.kind='school') THEN RAISE EXCEPTION 'اختر عامًا مفتوحًا لهذه المدرسة'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_year::text,0));
 IF EXISTS(SELECT 1 FROM unnest(coalesce(_grades,'{}')) g WHERE NOT EXISTS(SELECT 1 FROM grades WHERE id=g AND school_id=_school)) THEN RAISE EXCEPTION 'صف لا يتبع هذه المدرسة'; END IF;
 IF EXISTS(SELECT 1 FROM sections WHERE year_id=_year AND NOT (grade_id=ANY(coalesce(_grades,'{}')))) THEN RAISE EXCEPTION 'لا يمكن إزالة صف مرتبط بشعبة'; END IF;
 SELECT coalesce(jsonb_agg(grade_id),'[]') INTO before_rows FROM school_year_grades WHERE year_id=_year;
 DELETE FROM school_year_grades WHERE year_id=_year;
 INSERT INTO school_year_stages(school_id,year_id,stage_id,created_by) SELECT DISTINCT _school,_year,g.stage_id,auth.uid() FROM grades g WHERE g.id=ANY(coalesce(_grades,'{}')) ON CONFLICT(year_id,stage_id) DO NOTHING;
 INSERT INTO school_year_grades(school_id,year_id,grade_id,created_by) SELECT _school,_year,g,auth.uid() FROM (SELECT DISTINCT unnest(coalesce(_grades,'{}')) g) x;
 GET DIAGNOSTICS n=ROW_COUNT;
 PERFORM _access_audit(o,_school,'school_year_grades',NULL,NULL,NULL,jsonb_build_object('year',_year,'grades',before_rows),jsonb_build_object('year',_year,'grades',to_jsonb(coalesce(_grades,'{}'))),NULL);
 RETURN n;
END $$;