-- Extra (dynamic) fee types and fees. Obligations reuse sf_obligations with kind 'extra:<fee id>' so existing
-- collection, balance, receipt and uniqueness (student, year, term, kind) apply unchanged.
CREATE TABLE public.sf_extra_types(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES public.organizations(id),
 code text NOT NULL CHECK (code ~ '^[A-Za-z0-9_-]{2,30}$'),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120),
 description text,
 tax_treatment text NOT NULL DEFAULT 'standard' CHECK (tax_treatment IN ('standard','zero','exempt','out_of_scope')),
 price_includes_tax boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true,
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(org_id, code));
CREATE TABLE public.sf_extra_fees(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 type_id uuid NOT NULL REFERENCES public.sf_extra_types(id),
 school_id uuid NOT NULL REFERENCES public.schools(id),
 year_id uuid NOT NULL REFERENCES public.academic_years(id),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120),
 description text,
 amount numeric(12,2) NOT NULL CHECK (amount > 0),
 mandatory boolean NOT NULL DEFAULT true,
 recurrence text NOT NULL DEFAULT 'once' CHECK (recurrence IN ('once','per_term')),
 term integer CHECK (term IN (1,2)),
 due_date date,
 available_from date, available_to date,
 target_scope text NOT NULL DEFAULT 'school' CHECK (target_scope IN ('school','stage','grade','section','students')),
 target_ids uuid[] NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','disabled')),
 notes text,
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (recurrence = 'per_term' OR term IS NOT NULL),
 CHECK (available_to IS NULL OR available_from IS NULL OR available_to >= available_from),
 CHECK (target_scope = 'school' OR cardinality(target_ids) > 0));
CREATE INDEX sf_extra_fees_school_year_idx ON public.sf_extra_fees(school_id, year_id);
CREATE INDEX sf_extra_fees_type_idx ON public.sf_extra_fees(type_id);
CREATE INDEX sf_extra_types_org_idx ON public.sf_extra_types(org_id);
GRANT ALL ON public.sf_extra_types, public.sf_extra_fees TO service_role;
ALTER TABLE public.sf_extra_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_extra_fees ENABLE ROW LEVEL SECURITY;
-- No direct policies: all access goes through the guarded sf_extra_* RPCs below.

CREATE OR REPLACE FUNCTION public._sf_extra_fee_id(_kind text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT CASE WHEN _kind ~ '^extra:[0-9a-f-]{36}$' THEN substr(_kind,7)::uuid END $$;

CREATE OR REPLACE FUNCTION public._sf_year_closed(_year uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$$ SELECT coalesce((SELECT status='closed' FROM academic_years WHERE id=_year), true) $$;

CREATE OR REPLACE FUNCTION public.sf_extra_setup(_school uuid, _year uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o uuid;
BEGIN
 PERFORM _sf_guard(_school,'setup'); SELECT org_id INTO o FROM schools WHERE id=_school;
 RETURN jsonb_build_object(
  'types', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.name) FROM sf_extra_types t WHERE t.org_id=o),'[]'),
  'fees', coalesce((SELECT jsonb_agg(to_jsonb(f) || jsonb_build_object('type_name',t.name,
     'obligations',(SELECT count(*) FROM sf_obligations b WHERE b.kind='extra:'||f.id),
     'students',(SELECT count(DISTINCT b.student_id) FROM sf_obligations b WHERE b.kind='extra:'||f.id)) ORDER BY f.created_at)
    FROM sf_extra_fees f JOIN sf_extra_types t ON t.id=f.type_id WHERE f.school_id=_school AND f.year_id=_year),'[]'),
  'stages', coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY sort_order) FROM stages WHERE school_id=_school),'[]'),
  'grades', coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'stage_id',stage_id) ORDER BY sort_order) FROM grades WHERE school_id=_school),'[]'),
  'sections', coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'grade_id',s.grade_id) ORDER BY s.name) FROM sections s WHERE s.school_id=_school AND s.year_id=_year),'[]'),
  'year_closed', _sf_year_closed(_year));
END $$;

CREATE OR REPLACE FUNCTION public.sf_extra_type_save(_school uuid, _p jsonb) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o uuid; v uuid := nullif(_p->>'id','')::uuid; old jsonb;
BEGIN
 PERFORM _sf_guard(_school,'setup'); SELECT org_id INTO o FROM schools WHERE id=_school;
 IF NOT is_org_owner(o) THEN RAISE EXCEPTION 'تهيئة أنواع الرسوم لمدير النظام فقط' USING errcode='42501'; END IF;
 IF v IS NULL THEN
  INSERT INTO sf_extra_types(org_id,code,name,description,tax_treatment,price_includes_tax,active,created_by)
  VALUES(o,upper(btrim(_p->>'code')),btrim(_p->>'name'),nullif(btrim(_p->>'description'),''),coalesce(_p->>'tax_treatment','standard'),coalesce((_p->>'price_includes_tax')::boolean,false),true,auth.uid())
  RETURNING id INTO v;
 ELSE
  SELECT to_jsonb(t) INTO old FROM sf_extra_types t WHERE id=v AND org_id=o FOR UPDATE;
  IF old IS NULL THEN RAISE EXCEPTION 'غير مصرح' USING errcode='42501'; END IF;
  -- Code identifies the type in mappings and history, so it never changes after creation.
  UPDATE sf_extra_types SET name=btrim(_p->>'name'), description=nullif(btrim(_p->>'description'),''), tax_treatment=coalesce(_p->>'tax_treatment',tax_treatment),
   price_includes_tax=coalesce((_p->>'price_includes_tax')::boolean,price_includes_tax), active=coalesce((_p->>'active')::boolean,active), updated_at=now() WHERE id=v;
 END IF;
 PERFORM _sf_event(_school,null,'setup_extra_type',v,old,_p);
 RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'رمز نوع الرسوم مستخدم مسبقًا';
END $$;

CREATE OR REPLACE FUNCTION public.sf_extra_fee_save(_school uuid, _p jsonb) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o uuid; v uuid := nullif(_p->>'id','')::uuid; old sf_extra_fees; y uuid := (_p->>'year_id')::uuid; t sf_extra_types; used integer;
BEGIN
 PERFORM _sf_guard(_school,'setup'); SELECT org_id INTO o FROM schools WHERE id=_school;
 IF NOT is_org_owner(o) THEN RAISE EXCEPTION 'تهيئة الرسوم الإضافية لمدير النظام فقط' USING errcode='42501'; END IF;
 IF v IS NOT NULL THEN SELECT * INTO old FROM sf_extra_fees WHERE id=v AND school_id=_school FOR UPDATE;
  IF old.id IS NULL THEN RAISE EXCEPTION 'غير مصرح' USING errcode='42501'; END IF; y := old.year_id; END IF;
 IF NOT EXISTS(SELECT 1 FROM academic_years WHERE id=y AND school_id=_school) THEN RAISE EXCEPTION 'العام الدراسي لا يتبع هذه المدرسة'; END IF;
 IF _sf_year_closed(y) THEN RAISE EXCEPTION 'العام مغلق — لا يمكن تعديل الرسوم الإضافية' USING errcode='42501'; END IF;
 SELECT * INTO t FROM sf_extra_types WHERE id=coalesce((_p->>'type_id')::uuid, old.type_id) AND org_id=o;
 IF t.id IS NULL THEN RAISE EXCEPTION 'نوع الرسوم غير موجود'; END IF;
 IF old.id IS NULL AND NOT t.active THEN RAISE EXCEPTION 'نوع الرسوم معطل'; END IF;
 IF v IS NULL THEN
  INSERT INTO sf_extra_fees(type_id,school_id,year_id,name,description,amount,mandatory,recurrence,term,due_date,available_from,available_to,target_scope,target_ids,status,notes,created_by)
  VALUES(t.id,_school,y,btrim(_p->>'name'),nullif(btrim(_p->>'description'),''),(_p->>'amount')::numeric,coalesce((_p->>'mandatory')::boolean,true),coalesce(_p->>'recurrence','once'),
   nullif(_p->>'term','')::integer,nullif(_p->>'due_date','')::date,nullif(_p->>'available_from','')::date,nullif(_p->>'available_to','')::date,coalesce(_p->>'target_scope','school'),
   coalesce(array(SELECT jsonb_array_elements_text(coalesce(_p->'target_ids','[]'))::uuid),'{}'),coalesce(_p->>'status','draft'),nullif(_p->>'notes',''),auth.uid()) RETURNING id INTO v;
 ELSE
  SELECT count(*) INTO used FROM sf_obligations WHERE kind='extra:'||v;
  -- Once dues exist, money/term/target are frozen (prior obligations keep their snapshot); only text, dates and status change.
  IF used>0 AND ((_p ? 'amount' AND (_p->>'amount')::numeric<>old.amount) OR (_p ? 'recurrence' AND _p->>'recurrence'<>old.recurrence) OR (_p ? 'term' AND nullif(_p->>'term','')::integer IS DISTINCT FROM old.term) OR (_p ? 'type_id' AND (_p->>'type_id')::uuid<>old.type_id)) THEN
   RAISE EXCEPTION 'لا يمكن تغيير القيمة أو الفصل أو النوع بعد إنشاء مستحقات؛ أنشئ رسومًا جديدة بالقيمة الجديدة'; END IF;
  UPDATE sf_extra_fees SET name=coalesce(btrim(_p->>'name'),name), description=CASE WHEN _p ? 'description' THEN nullif(btrim(_p->>'description'),'') ELSE description END,
   amount=coalesce((_p->>'amount')::numeric,amount), mandatory=coalesce((_p->>'mandatory')::boolean,mandatory), recurrence=coalesce(_p->>'recurrence',recurrence),
   term=CASE WHEN _p ? 'term' THEN nullif(_p->>'term','')::integer ELSE term END, due_date=CASE WHEN _p ? 'due_date' THEN nullif(_p->>'due_date','')::date ELSE due_date END,
   available_from=CASE WHEN _p ? 'available_from' THEN nullif(_p->>'available_from','')::date ELSE available_from END,
   available_to=CASE WHEN _p ? 'available_to' THEN nullif(_p->>'available_to','')::date ELSE available_to END,
   target_scope=coalesce(_p->>'target_scope',target_scope),
   target_ids=CASE WHEN _p ? 'target_ids' THEN coalesce(array(SELECT jsonb_array_elements_text(_p->'target_ids')::uuid),'{}') ELSE target_ids END,
   status=coalesce(_p->>'status',status), notes=CASE WHEN _p ? 'notes' THEN nullif(_p->>'notes','') ELSE notes END, updated_at=now() WHERE id=v;
 END IF;
 PERFORM _sf_event(_school,null,'setup_extra_fee',v,to_jsonb(old),_p);
 RETURN v;
END $$;

-- Target students of a fee (active enrollment in the fee's school + year), with existing extra dues.
CREATE OR REPLACE FUNCTION public._sf_extra_targets(_fee uuid, _students uuid[]) RETURNS TABLE(student_id uuid, name text, grade text, section text, existing integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT st.id, st.full_name, gr.name, se.name, (SELECT count(*)::integer FROM sf_obligations b WHERE b.student_id=st.id AND b.kind='extra:'||f.id)
 FROM sf_extra_fees f JOIN enrollments en ON en.school_id=f.school_id AND en.year_id=f.year_id AND en.status='active'
 JOIN students st ON st.id=en.student_id AND st.status='active' JOIN sections se ON se.id=en.section_id JOIN grades gr ON gr.id=se.grade_id
 WHERE f.id=_fee AND (
   f.target_scope='school' OR (f.target_scope='stage' AND gr.stage_id=ANY(f.target_ids)) OR (f.target_scope='grade' AND gr.id=ANY(f.target_ids))
   OR (f.target_scope='section' AND se.id=ANY(f.target_ids)) OR (f.target_scope='students' AND st.id=ANY(f.target_ids)))
   AND (_students IS NULL OR st.id=ANY(_students))
 ORDER BY gr.name, se.name, st.full_name $$;

CREATE OR REPLACE FUNCTION public.sf_extra_preview(_fee uuid, _students uuid[] DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE f sf_extra_fees; terms integer;
BEGIN
 SELECT * INTO f FROM sf_extra_fees WHERE id=_fee; IF f.id IS NULL THEN RAISE EXCEPTION 'غير موجود'; END IF;
 PERFORM _sf_guard(f.school_id,'setup');
 terms := CASE WHEN f.recurrence='per_term' THEN 2 ELSE 1 END;
 RETURN jsonb_build_object('fee', to_jsonb(f), 'terms', terms,
  'rows', coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM _sf_extra_targets(_fee,_students) r),'[]'),
  'new_students', (SELECT count(*) FROM _sf_extra_targets(_fee,_students) r WHERE existing=0),
  'existing_students', (SELECT count(*) FROM _sf_extra_targets(_fee,_students) r WHERE existing>0),
  'total', (SELECT count(*) FROM _sf_extra_targets(_fee,_students) r WHERE existing=0) * terms * f.amount);
END $$;

CREATE OR REPLACE FUNCTION public.sf_extra_apply(_fee uuid, _students uuid[] DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE f sf_extra_fees; t sf_extra_types; r record; tt integer; bid uuid; created integer := 0; studs integer := 0; n integer; snap jsonb;
BEGIN
 SELECT * INTO f FROM sf_extra_fees WHERE id=_fee FOR UPDATE; IF f.id IS NULL THEN RAISE EXCEPTION 'غير موجود'; END IF;
 PERFORM _sf_guard(f.school_id,'setup');
 IF NOT is_org_owner((SELECT org_id FROM schools WHERE id=f.school_id)) THEN RAISE EXCEPTION 'تطبيق الرسوم الإضافية لمدير النظام فقط' USING errcode='42501'; END IF;
 IF f.status<>'approved' THEN RAISE EXCEPTION 'اعتمد الرسوم قبل تطبيقها'; END IF;
 IF _sf_year_closed(f.year_id) THEN RAISE EXCEPTION 'العام مغلق' USING errcode='42501'; END IF;
 -- Optional fees are applied only to explicitly chosen students.
 IF NOT f.mandatory AND _students IS NULL THEN RAISE EXCEPTION 'الرسوم الاختيارية تُطبق على الطلاب المختارين فقط'; END IF;
 SELECT * INTO t FROM sf_extra_types WHERE id=f.type_id;
 snap := to_jsonb(f) || jsonb_build_object('type', jsonb_build_object('id',t.id,'code',t.code,'name',t.name,'tax_treatment',t.tax_treatment,'price_includes_tax',t.price_includes_tax));
 FOR r IN SELECT * FROM _sf_extra_targets(_fee,_students) LOOP
  n := 0;
  FOR tt IN SELECT x FROM unnest(CASE WHEN f.recurrence='per_term' THEN ARRAY[1,2] ELSE ARRAY[f.term] END) x LOOP
   bid := NULL;
   INSERT INTO sf_obligations(student_id,school_id,year_id,term,kind,price_id,price_snapshot,original,amount,due_date)
   VALUES(r.student_id,f.school_id,f.year_id,tt,'extra:'||f.id,NULL,snap,f.amount,f.amount,f.due_date) ON CONFLICT DO NOTHING RETURNING id INTO bid;
   IF bid IS NOT NULL THEN n := n+1; PERFORM _sf_event(f.school_id,r.student_id,'obligation_create',bid,NULL,jsonb_build_object('term',tt,'kind','extra:'||f.id,'amount',f.amount,'source','extra_apply')); END IF;
  END LOOP;
  IF n>0 THEN created := created+n; studs := studs+1; PERFORM _sf_refresh(r.student_id); END IF;
 END LOOP;
 PERFORM _sf_event(f.school_id,NULL,'extra_apply',f.id,NULL,jsonb_build_object('students',studs,'obligations',created));
 RETURN jsonb_build_object('students',studs,'obligations',created);
END $$;

REVOKE ALL ON FUNCTION public._sf_extra_targets(uuid,uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sf_extra_targets(uuid,uuid[]) TO service_role;
REVOKE ALL ON FUNCTION public.sf_extra_setup(uuid,uuid), public.sf_extra_type_save(uuid,jsonb), public.sf_extra_fee_save(uuid,jsonb), public.sf_extra_preview(uuid,uuid[]), public.sf_extra_apply(uuid,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sf_extra_setup(uuid,uuid), public.sf_extra_type_save(uuid,jsonb), public.sf_extra_fee_save(uuid,jsonb), public.sf_extra_preview(uuid,uuid[]), public.sf_extra_apply(uuid,uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._sf_extra_fee_id(text), public._sf_year_closed(uuid) TO authenticated, service_role;